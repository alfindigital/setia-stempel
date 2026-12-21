import type { Context } from "hono";
import { getCookie, setCookie } from "hono/cookie";
import { createMiddleware } from "hono/factory";
import { hashPin, safeEqual } from "../lib/crypto";
import { LOCK_MS, MAX_PIN_FAIL, PIN_REMEMBER_MS } from "../lib/rules";
import type { AppEnv } from "./env";
import { fail } from "./http";
import {
  bumpDeviceFail,
  getDeviceByToken,
  getDeviceLockedUntil,
  getMerchant,
  listStaff,
  lockDevice,
  unlockDeviceIfNotLocked,
} from "./repo/team";
import type { DeviceRow, Role, StaffRow } from "./types";

export const COOKIE = "__Host-setia_dev";

export function setDeviceCookie(c: Context, token: string) {
  setCookie(c, COOKIE, token, { httpOnly: true, secure: true, sameSite: "Lax", path: "/", maxAge: 400 * 86_400 });
}

export function requireDevice(...roles: Role[]) {
  return createMiddleware<AppEnv>(async (c, next) => {
    const token = getCookie(c, COOKIE);
    const device = token ? await getDeviceByToken(c.env.DB, token) : null;
    if (!device) return fail(c, 401, "belum_masuk", "Perangkat ini belum terdaftar. Minta link dari pemilik usaha.");
    if (roles.length > 0 && !roles.includes(device.role)) {
      return fail(c, 403, "tidak_boleh", "Perangkat ini tidak punya akses ke halaman ini");
    }
    const merchant = await getMerchant(c.env.DB, device.merchant_id);
    if (!merchant) return fail(c, 401, "belum_masuk", "Usaha tidak ditemukan");
    c.set("device", device);
    c.set("merchant", merchant);
    await next();
  });
}

export const requireUnlocked = createMiddleware<AppEnv>(async (c, next) => {
  const d = c.get("device");
  if (!d.unlocked_staff_id || !d.unlocked_until || d.unlocked_until <= Date.now()) {
    return fail(c, 401, "perlu_pin", "Masukkan PIN dulu");
  }
  const staff = await c.env.DB.prepare("SELECT id FROM staff WHERE id = ?1 AND merchant_id = ?2 AND aktif = 1")
    .bind(d.unlocked_staff_id, d.merchant_id)
    .first();
  if (!staff) return fail(c, 401, "perlu_pin", "Masukkan PIN dulu");
  c.set("staffId", d.unlocked_staff_id);
  await next();
});

export type UnlockResult =
  | { ok: true; staff: StaffRow }
  | { ok: false; kode: "terkunci"; retryAfterMs: number }
  | { ok: false; kode: "pin_salah"; sisa: number };

export async function unlockWithPin(
  db: D1Database,
  pepper: string,
  device: DeviceRow,
  pin: string,
  at = Date.now(),
): Promise<UnlockResult> {
  if (device.locked_until && device.locked_until > at) {
    return { ok: false, kode: "terkunci", retryAfterMs: device.locked_until - at };
  }
  for (const s of await listStaff(db, device.merchant_id, true)) {
    if (s.role !== device.role) continue;
    if (safeEqual(await hashPin(pepper, s.pin_salt, pin), s.pin_hash)) {
      if (!(await unlockDeviceIfNotLocked(db, device.id, s.id, at + PIN_REMEMBER_MS, at))) {
        const lu = await getDeviceLockedUntil(db, device.id);
        return { ok: false, kode: "terkunci", retryAfterMs: Math.max(0, (lu ?? at + LOCK_MS) - at) };
      }
      return { ok: true, staff: s };
    }
  }
  const fails = await bumpDeviceFail(db, device.id);
  if (fails >= MAX_PIN_FAIL) {
    await lockDevice(db, device.id, at + LOCK_MS);
    return { ok: false, kode: "terkunci", retryAfterMs: LOCK_MS };
  }
  return { ok: false, kode: "pin_salah", sisa: MAX_PIN_FAIL - fails };
}
