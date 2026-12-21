import { Hono } from "hono";
import { deleteCookie } from "hono/cookie";
import { hashPin, isValidPin, safeEqual } from "../../lib/crypto";
import { PIN_REMEMBER_MS } from "../../lib/rules";
import { COOKIE, requireDevice, setDeviceCookie, unlockWithPin } from "../auth";
import type { AppEnv } from "../env";
import { fail, readJson } from "../http";
import { bumpLinkFail, claimLink, createDevice, findUsableLink, setDeviceUnlock } from "../repo/team";
import type { StaffRow } from "../types";

export const auth = new Hono<AppEnv>();

const label = (v: unknown, fallback: string) =>
  typeof v === "string" && v.trim() ? v.trim().slice(0, 60) : fallback;

auth.post("/pemilik", async (c) => {
  const b = await readJson(c);
  const token = typeof b.token === "string" ? b.token : "";
  const pin = typeof b.pin === "string" ? b.pin : "";
  const link = await findUsableLink(c.env.DB, token, "pemilik");
  if (!link || !link.staff_id) {
    return fail(c, 401, "link_tidak_valid", "Link masuk sudah dipakai, kedaluwarsa, atau salah. Minta link baru.");
  }
  const staff = await c.env.DB.prepare("SELECT * FROM staff WHERE id = ?1 AND aktif = 1")
    .bind(link.staff_id)
    .first<StaffRow>();
  const pinOk =
    staff !== null && isValidPin(pin, 6) && safeEqual(await hashPin(c.env.PIN_PEPPER, staff.pin_salt, pin), staff.pin_hash);
  if (!staff || !pinOk) {
    const fails = await bumpLinkFail(c.env.DB, link.token_hash);
    return fail(c, 401, "pin_salah", "PIN salah", { sisa: Math.max(0, 5 - fails) });
  }
  if (!(await claimLink(c.env.DB, link.token_hash))) {
    return fail(c, 401, "link_tidak_valid", "Link masuk sudah dipakai, kedaluwarsa, atau salah. Minta link baru.");
  }
  const { device, token: devToken } = await createDevice(c.env.DB, link.merchant_id, "pemilik", label(b.label, "HP pemilik"));
  await setDeviceUnlock(c.env.DB, device.id, staff.id, Date.now() + PIN_REMEMBER_MS, 0, null);
  setDeviceCookie(c, devToken);
  return c.json({ ok: true });
});

auth.post("/kasir", async (c) => {
  const b = await readJson(c);
  const link = await findUsableLink(c.env.DB, typeof b.token === "string" ? b.token : "", "kasir");
  if (!link) return fail(c, 401, "link_tidak_valid", "Link pasang sudah dipakai, kedaluwarsa, atau salah. Minta link baru ke pemilik.");
  if (!(await claimLink(c.env.DB, link.token_hash))) {
    return fail(c, 401, "link_tidak_valid", "Link pasang sudah dipakai, kedaluwarsa, atau salah. Minta link baru ke pemilik.");
  }
  const { token } = await createDevice(c.env.DB, link.merchant_id, "kasir", label(b.label, "HP kasir"));
  setDeviceCookie(c, token);
  return c.json({ ok: true });
});

auth.post("/unlock", requireDevice(), async (c) => {
  const b = await readJson(c);
  const pin = typeof b.pin === "string" ? b.pin : "";
  const r = await unlockWithPin(c.env.DB, c.env.PIN_PEPPER, c.get("device"), pin);
  if (r.ok) return c.json({ ok: true, staff: { id: r.staff.id, nama: r.staff.nama, role: r.staff.role } });
  if (r.kode === "terkunci") {
    return fail(c, 423, "terkunci", `Terlalu banyak PIN salah. Coba lagi ${Math.ceil(r.retryAfterMs / 60_000)} menit lagi.`, {
      retryAfterMs: r.retryAfterMs,
    });
  }
  return fail(c, 401, "pin_salah", `PIN salah. Sisa ${r.sisa} percobaan.`, { sisa: r.sisa });
});

auth.get("/me", requireDevice(), async (c) => {
  const d = c.get("device");
  const unlocked = !!d.unlocked_staff_id && !!d.unlocked_until && d.unlocked_until > Date.now();
  const staff = unlocked
    ? await c.env.DB.prepare("SELECT id, nama, role FROM staff WHERE id = ?1 AND aktif = 1")
        .bind(d.unlocked_staff_id)
        .first<{ id: string; nama: string; role: string }>()
    : null;
  return c.json({ role: d.role, merchant: c.get("merchant"), unlocked: unlocked && staff !== null, staff });
});

auth.post("/logout", requireDevice(), async (c) => {
  await c.env.DB.prepare("UPDATE devices SET revoked_at = ?2 WHERE id = ?1").bind(c.get("device").id, Date.now()).run();
  deleteCookie(c, COOKIE, { path: "/" });
  return c.json({ ok: true });
});
