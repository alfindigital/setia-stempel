import { newId, randomToken } from "../../lib/crypto";
import { maskPhone } from "../../lib/phone";
import { cardState } from "../../lib/rules";
import { DEFAULT_TEMPLATES, type Jenis } from "../../lib/templates";
import type { CustomerRow, CustomerView, MerchantRow } from "../types";

export function getCustomer(db: D1Database, merchantId: string, id: string) {
  return db.prepare("SELECT * FROM customers WHERE id = ?1 AND merchant_id = ?2").bind(id, merchantId).first<CustomerRow>();
}

export function getCustomerByPhone(db: D1Database, merchantId: string, e164: string) {
  return db
    .prepare("SELECT * FROM customers WHERE merchant_id = ?1 AND phone_e164 = ?2")
    .bind(merchantId, e164)
    .first<CustomerRow>();
}

/** Publik: kartu dicari lewat kodenya saja. Pemanggil di rute kasir WAJIB cek merchant_id. */
export function getCustomerByCode(db: D1Database, code: string) {
  return db.prepare("SELECT * FROM customers WHERE card_code = ?1").bind(code).first<CustomerRow>();
}

export function newCustomerRow(merchantId: string, e164: string, nama: string | null, status: "aktif" | "menunggu"): CustomerRow {
  return {
    id: newId(),
    merchant_id: merchantId,
    phone_e164: e164,
    nama,
    card_code: randomToken(16),
    opt_out: 0,
    status,
    created_at: Date.now(),
  };
}

export function prepareCustomerInsert(db: D1Database, row: CustomerRow): D1PreparedStatement {
  return db
    .prepare(
      "INSERT INTO customers (id, merchant_id, phone_e164, nama, card_code, opt_out, status, created_at) VALUES (?1, ?2, ?3, ?4, ?5, 0, ?6, ?7)",
    )
    .bind(row.id, row.merchant_id, row.phone_e164, row.nama, row.card_code, row.status, row.created_at);
}

export async function setCustomerStatus(db: D1Database, id: string, status: "aktif" | "menunggu") {
  await db.prepare("UPDATE customers SET status = ?2 WHERE id = ?1").bind(id, status).run();
}

export async function setOptOut(db: D1Database, id: string) {
  await db.prepare("UPDATE customers SET opt_out = 1 WHERE id = ?1").bind(id).run();
}

export type StampStats = { cycle: number; count: number; lastStampAt: number | null };

export async function stampStats(db: D1Database, customerId: string): Promise<StampStats> {
  const head = await db
    .prepare(
      "SELECT (SELECT COUNT(*) FROM redemptions WHERE customer_id = ?1) AS reds, (SELECT MAX(created_at) FROM stamps WHERE customer_id = ?1) AS last",
    )
    .bind(customerId)
    .first<{ reds: number; last: number | null }>();
  const cycle = (head?.reds ?? 0) + 1;
  const cnt = await db
    .prepare("SELECT COUNT(*) AS n FROM stamps WHERE customer_id = ?1 AND cycle_no = ?2")
    .bind(customerId, cycle)
    .first<{ n: number }>();
  return { cycle, count: cnt?.n ?? 0, lastStampAt: head?.last ?? null };
}

export function findStampByIdem(db: D1Database, merchantId: string, idemKey: string) {
  return db
    .prepare("SELECT merchant_id, customer_id FROM stamps WHERE merchant_id = ?1 AND idem_key = ?2")
    .bind(merchantId, idemKey)
    .first<{ merchant_id: string; customer_id: string }>();
}

export type StampInsert = {
  merchantId: string;
  customerId: string;
  staffId: string;
  deviceId: string;
  cycle: number;
  idemKey: string;
  at: number;
};

/** Stempel pertama: tanpa syarat kuota/jeda (kartu baru). */
export function prepareFirstStamp(db: D1Database, r: StampInsert): D1PreparedStatement {
  return db
    .prepare(
      "INSERT INTO stamps (id, merchant_id, customer_id, staff_id, device_id, cycle_no, idem_key, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
    )
    .bind(newId(), r.merchantId, r.customerId, r.staffId, r.deviceId, r.cycle, r.idemKey, r.at);
}

/** Stempel pertama saat persetujuan: hanya bila kartu aktif dan belum punya stempel sama sekali. */
export function prepareApprovalStamp(db: D1Database, r: StampInsert): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO stamps (id, merchant_id, customer_id, staff_id, device_id, cycle_no, idem_key, created_at)
       SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8
       WHERE EXISTS (SELECT 1 FROM customers WHERE id = ?3 AND status = 'aktif')
         AND NOT EXISTS (SELECT 1 FROM stamps WHERE customer_id = ?3)`,
    )
    .bind(newId(), r.merchantId, r.customerId, r.staffId, r.deviceId, r.cycle, r.idemKey, r.at);
}

export function prepareApprove(db: D1Database, merchantId: string, id: string): D1PreparedStatement {
  return db
    .prepare("UPDATE customers SET status = 'aktif' WHERE id = ?1 AND merchant_id = ?2 AND status = 'menunggu'")
    .bind(id, merchantId);
}

export function isUnique(e: unknown): boolean {
  return String(e).includes("UNIQUE");
}

/**
 * Stempel atomik: satu statement, hanya menyisip bila kuota siklus belum penuh, jeda terpenuhi, dan kartu aktif.
 * Mengembalikan "ok", "ditolak" (syarat gagal, 0 baris), atau "duplikat" (idem_key sudah ada).
 */
export async function insertStampIfAllowed(
  db: D1Database,
  r: StampInsert & { target: number; jedaMenit: number },
): Promise<"ok" | "ditolak" | "duplikat"> {
  const cutoff = r.jedaMenit > 0 ? r.at - r.jedaMenit * 60_000 : r.at;
  try {
    const res = await db
      .prepare(
        `INSERT INTO stamps (id, merchant_id, customer_id, staff_id, device_id, cycle_no, idem_key, created_at)
         SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8
         WHERE (SELECT status FROM customers WHERE id = ?3) = 'aktif'
           AND (SELECT COUNT(*) FROM stamps WHERE customer_id = ?3 AND cycle_no = ?6) < ?9
           AND NOT EXISTS (SELECT 1 FROM stamps WHERE customer_id = ?3 AND created_at > ?10)`,
      )
      .bind(newId(), r.merchantId, r.customerId, r.staffId, r.deviceId, r.cycle, r.idemKey, r.at, r.target, cutoff)
      .run();
    return res.meta.changes > 0 ? "ok" : "ditolak";
  } catch (e) {
    if (isUnique(e)) return "duplikat";
    throw e;
  }
}

export async function insertRedemption(
  db: D1Database,
  r: { merchantId: string; customerId: string; staffId: string; cycle: number; at: number },
): Promise<"ok" | "duplikat"> {
  try {
    await db
      .prepare(
        "INSERT INTO redemptions (id, merchant_id, customer_id, staff_id, cycle_no, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
      )
      .bind(newId(), r.merchantId, r.customerId, r.staffId, r.cycle, r.at)
      .run();
    return "ok";
  } catch (e) {
    if (String(e).includes("UNIQUE")) return "duplikat";
    throw e;
  }
}

export async function lastNudgeAt(db: D1Database, customerId: string, jenis: Jenis): Promise<number | null> {
  const r = await db
    .prepare("SELECT MAX(created_at) AS t FROM wa_nudges WHERE customer_id = ?1 AND jenis = ?2")
    .bind(customerId, jenis)
    .first<{ t: number | null }>();
  return r?.t ?? null;
}

export async function insertNudge(
  db: D1Database,
  r: { merchantId: string; customerId: string; staffId: string; jenis: Jenis; at: number },
) {
  await db
    .prepare("INSERT INTO wa_nudges (id, merchant_id, customer_id, staff_id, jenis, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)")
    .bind(newId(), r.merchantId, r.customerId, r.staffId, r.jenis, r.at)
    .run();
}

export async function getTemplate(db: D1Database, merchantId: string, jenis: Jenis): Promise<string> {
  const r = await db
    .prepare("SELECT teks FROM templates WHERE merchant_id = ?1 AND jenis = ?2")
    .bind(merchantId, jenis)
    .first<{ teks: string }>();
  return r?.teks ?? DEFAULT_TEMPLATES[jenis];
}

export function cardUrl(origin: string, code: string): string {
  return `${origin}/k/${code}`;
}

export async function toView(db: D1Database, origin: string, m: MerchantRow, cu: CustomerRow): Promise<CustomerView> {
  const s = await stampStats(db, cu.id);
  const st = cardState(s.count, m.target_stempel);
  return {
    id: cu.id,
    nama: cu.nama,
    phone_masked: maskPhone(cu.phone_e164),
    card_code: cu.card_code,
    card_url: cardUrl(origin, cu.card_code),
    status: cu.status,
    opt_out: cu.opt_out === 1,
    count: st.count,
    target: st.target,
    sisa: st.sisa,
    rewardReady: st.rewardReady,
    lastStampAt: s.lastStampAt,
  };
}

/** Pelanggan menunggu belum punya stempel: tanpa query statistik per baris. */
export function pendingView(origin: string, m: MerchantRow, cu: CustomerRow): CustomerView {
  return {
    id: cu.id,
    nama: cu.nama,
    phone_masked: maskPhone(cu.phone_e164),
    card_code: cu.card_code,
    card_url: cardUrl(origin, cu.card_code),
    status: cu.status,
    opt_out: cu.opt_out === 1,
    count: 0,
    target: m.target_stempel,
    sisa: m.target_stempel,
    rewardReady: false,
    lastStampAt: null,
  };
}
