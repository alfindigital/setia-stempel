import { Hono } from "hono";
import { safeEqual } from "../../lib/crypto";
import type { AppEnv } from "../env";
import { fail, readJson } from "../http";
import { createLoginLink, createMerchantWithOwner, getMerchant, getMerchantBySlug } from "../repo/team";
import { parseNewMerchant } from "../validate";

const OWNER_LINK_TTL = 7 * 86_400_000;

export const admin = new Hono<AppEnv>();

admin.use("*", async (c, next) => {
  const h = c.req.header("authorization") ?? "";
  if (!c.env.ADMIN_TOKEN || !safeEqual(h, `Bearer ${c.env.ADMIN_TOKEN}`)) {
    return fail(c, 401, "bukan_admin", "Token admin salah");
  }
  await next();
});

admin.post("/merchants", async (c) => {
  const parsed = parseNewMerchant(await readJson(c));
  if (!parsed.ok) return fail(c, 400, "input_tidak_valid", parsed.pesan);
  try {
    const { merchant, owner } = await createMerchantWithOwner(c.env.DB, c.env.PIN_PEPPER, parsed.value);
    const token = await createLoginLink(c.env.DB, merchant.id, "pemilik", owner.id, OWNER_LINK_TTL);
    return c.json({ merchant_id: merchant.id, slug: merchant.slug, login_url: `${c.env.PUBLIC_ORIGIN}/masuk/${token}` }, 201);
  } catch (e) {
    if (String(e).includes("UNIQUE")) return fail(c, 409, "slug_dipakai", "Slug sudah dipakai usaha lain");
    throw e;
  }
});

admin.post("/login-links", async (c) => {
  const b = await readJson(c);
  const merchant =
    typeof b.slug === "string" && b.slug
      ? await getMerchantBySlug(c.env.DB, b.slug)
      : await getMerchant(c.env.DB, typeof b.merchant_id === "string" ? b.merchant_id : "");
  if (!merchant) return fail(c, 404, "tidak_ditemukan", "Usaha tidak ditemukan");
  const owner = await c.env.DB.prepare(
    "SELECT id FROM staff WHERE merchant_id = ?1 AND role = 'pemilik' AND aktif = 1 ORDER BY created_at LIMIT 1",
  )
    .bind(merchant.id)
    .first<{ id: string }>();
  if (!owner) return fail(c, 404, "tidak_ditemukan", "Pemilik aktif tidak ditemukan");
  const token = await createLoginLink(c.env.DB, merchant.id, "pemilik", owner.id, OWNER_LINK_TTL);
  return c.json({ login_url: `${c.env.PUBLIC_ORIGIN}/masuk/${token}` }, 201);
});
