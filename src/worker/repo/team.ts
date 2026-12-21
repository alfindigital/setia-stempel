import { hashPin, newId, randomToken, sha256Hex } from "../../lib/crypto";
import type { DeviceRow, MerchantRow, Role, StaffRow } from "../types";
import type { NewMerchant } from "../validate";

export type LinkRow = {
  token_hash: string;
  merchant_id: string;
  kind: Role;
  staff_id: string | null;
  expires_at: number;
  used_at: number | null;
  fail_count: number;
  created_at: number;
};

export function getMerchant(db: D1Database, id: string) {
  return db.prepare("SELECT * FROM merchants WHERE id = ?1").bind(id).first<MerchantRow>();
}

export function getMerchantBySlug(db: D1Database, slug: string) {
  return db.prepare("SELECT * FROM merchants WHERE slug = ?1").bind(slug).first<MerchantRow>();
}

async function buildStaff(pepper: string, merchantId: string, nama: string, role: Role, pin: string): Promise<StaffRow> {
  const row: StaffRow = {
    id: newId(),
    merchant_id: merchantId,
    nama,
    role,
    pin_salt: randomToken(16),
    pin_hash: "",
    aktif: 1,
    created_at: Date.now(),
  };
  row.pin_hash = await hashPin(pepper, row.pin_salt, pin);
  return row;
}

function prepareStaffInsert(db: D1Database, row: StaffRow) {
  return db
    .prepare(
      "INSERT INTO staff (id, merchant_id, nama, role, pin_salt, pin_hash, aktif, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, 1, ?7)",
    )
    .bind(row.id, row.merchant_id, row.nama, row.role, row.pin_salt, row.pin_hash, row.created_at);
}

export async function createStaff(
  db: D1Database,
  pepper: string,
  merchantId: string,
  nama: string,
  role: Role,
  pin: string,
): Promise<StaffRow> {
  const row = await buildStaff(pepper, merchantId, nama, role, pin);
  await prepareStaffInsert(db, row).run();
  return row;
}

export async function createMerchantWithOwner(db: D1Database, pepper: string, input: NewMerchant) {
  const id = newId();
  const owner = await buildStaff(pepper, id, input.pemilik.nama, "pemilik", input.pemilik.pin);
  const insertMerchant = db
    .prepare(
      "INSERT INTO merchants (id, nama, slug, jenis_usaha, logo_url, warna, wa_usaha, maps_url, target_stempel, hadiah, jeda_menit, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)",
    )
    .bind(
      id,
      input.nama,
      input.slug,
      input.jenis_usaha,
      input.logo_url,
      input.warna,
      input.wa_usaha,
      input.maps_url,
      input.target_stempel,
      input.hadiah,
      input.jeda_menit,
      Date.now(),
    );
  // satu batch = atomik: gagal di tengah tidak meninggalkan usaha tanpa pemilik
  await db.batch([insertMerchant, prepareStaffInsert(db, owner)]);
  const merchant = (await getMerchant(db, id)) as MerchantRow;
  return { merchant, owner };
}

export async function createLoginLink(
  db: D1Database,
  merchantId: string,
  kind: Role,
  staffId: string | null,
  ttlMs: number,
): Promise<string> {
  const token = randomToken(32);
  const at = Date.now();
  await db
    .prepare(
      "INSERT INTO login_links (token_hash, merchant_id, kind, staff_id, expires_at, used_at, fail_count, created_at) VALUES (?1, ?2, ?3, ?4, ?5, NULL, 0, ?6)",
    )
    .bind(await sha256Hex(token), merchantId, kind, staffId, at + ttlMs, at)
    .run();
  return token;
}

export async function findUsableLink(db: D1Database, token: string, kind: Role): Promise<LinkRow | null> {
  if (!token) return null;
  const row = await db
    .prepare("SELECT * FROM login_links WHERE token_hash = ?1 AND kind = ?2")
    .bind(await sha256Hex(token), kind)
    .first<LinkRow>();
  if (!row || row.used_at !== null || row.expires_at <= Date.now() || row.fail_count >= 5) return null;
  return row;
}

/** Klaim atomik: hanya satu pemanggil yang berhasil untuk satu link. */
export async function claimLink(db: D1Database, tokenHash: string, now = Date.now()): Promise<boolean> {
  const r = await db
    .prepare(
      "UPDATE login_links SET used_at = ?2 WHERE token_hash = ?1 AND used_at IS NULL AND expires_at > ?2 AND fail_count < 5",
    )
    .bind(tokenHash, now)
    .run();
  return r.meta.changes === 1;
}

/** Naikkan hitungan gagal secara atomik; mengembalikan hitungan terbaru. */
export async function bumpLinkFail(db: D1Database, tokenHash: string): Promise<number> {
  const row = await db
    .prepare("UPDATE login_links SET fail_count = fail_count + 1 WHERE token_hash = ?1 RETURNING fail_count")
    .bind(tokenHash)
    .first<{ fail_count: number }>();
  return row?.fail_count ?? 5;
}

export async function createDevice(db: D1Database, merchantId: string, role: Role, label: string) {
  const token = randomToken(32);
  const device: DeviceRow = {
    id: newId(),
    merchant_id: merchantId,
    role,
    label,
    token_hash: await sha256Hex(token),
    unlocked_staff_id: null,
    unlocked_until: null,
    fail_count: 0,
    locked_until: null,
    created_at: Date.now(),
    revoked_at: null,
  };
  await db
    .prepare(
      "INSERT INTO devices (id, merchant_id, role, label, token_hash, fail_count, created_at) VALUES (?1, ?2, ?3, ?4, ?5, 0, ?6)",
    )
    .bind(device.id, merchantId, role, label, device.token_hash, device.created_at)
    .run();
  return { device, token };
}

export async function getDeviceByToken(db: D1Database, token: string) {
  return db
    .prepare("SELECT * FROM devices WHERE token_hash = ?1 AND revoked_at IS NULL")
    .bind(await sha256Hex(token))
    .first<DeviceRow>();
}

export async function setDeviceUnlock(
  db: D1Database,
  deviceId: string,
  staffId: string | null,
  until: number | null,
  failCount: number,
  lockedUntil: number | null,
) {
  await db
    .prepare(
      "UPDATE devices SET unlocked_staff_id = ?2, unlocked_until = ?3, fail_count = ?4, locked_until = ?5 WHERE id = ?1",
    )
    .bind(deviceId, staffId, until, failCount, lockedUntil)
    .run();
}

export async function listStaff(db: D1Database, merchantId: string, onlyActive: boolean): Promise<StaffRow[]> {
  const sql = onlyActive
    ? "SELECT * FROM staff WHERE merchant_id = ?1 AND aktif = 1 ORDER BY created_at"
    : "SELECT * FROM staff WHERE merchant_id = ?1 ORDER BY created_at";
  return (await db.prepare(sql).bind(merchantId).all<StaffRow>()).results;
}

/** PIN benar: buka kunci hanya bila perangkat tidak sedang terkunci. */
export async function unlockDeviceIfNotLocked(db: D1Database, deviceId: string, staffId: string, until: number, at: number) {
  const r = await db
    .prepare(
      "UPDATE devices SET unlocked_staff_id = ?2, unlocked_until = ?3, fail_count = 0, locked_until = NULL WHERE id = ?1 AND (locked_until IS NULL OR locked_until <= ?4)",
    )
    .bind(deviceId, staffId, until, at)
    .run();
  return r.meta.changes === 1;
}

export async function getDeviceLockedUntil(db: D1Database, deviceId: string): Promise<number | null> {
  const row = await db.prepare("SELECT locked_until FROM devices WHERE id = ?1").bind(deviceId).first<{ locked_until: number | null }>();
  return row?.locked_until ?? null;
}

/** PIN salah: naikkan hitungan secara atomik dan cabut buka kunci. */
export async function bumpDeviceFail(db: D1Database, deviceId: string): Promise<number> {
  const row = await db
    .prepare(
      "UPDATE devices SET fail_count = fail_count + 1, unlocked_staff_id = NULL, unlocked_until = NULL WHERE id = ?1 RETURNING fail_count",
    )
    .bind(deviceId)
    .first<{ fail_count: number }>();
  return row?.fail_count ?? 0;
}

export async function lockDevice(db: D1Database, deviceId: string, lockedUntil: number) {
  await db
    .prepare("UPDATE devices SET fail_count = 0, locked_until = ?2, unlocked_staff_id = NULL, unlocked_until = NULL WHERE id = ?1")
    .bind(deviceId, lockedUntil)
    .run();
}
