import { Hono } from "hono";
import { createMiddleware } from "hono/factory";
import { normalizePhone } from "../../lib/phone";
import type { AppEnv } from "../env";
import {
  getCustomerByCode,
  getCustomerByPhone,
  isUnique,
  newCustomerRow,
  prepareCustomerInsert,
  setOptOut,
  toView,
} from "../repo/customers";
import { getMerchant, getMerchantBySlug } from "../repo/team";
import { renderCard, renderNotFound } from "../views/card";
import { renderDaftar } from "../views/daftar";
import { DEFAULT_COLOR, page } from "../views/html";

export const pub = new Hono<AppEnv>();

/** Batas pasti daftar mandiri per usaha: paling banyak 20 pendaftar "menunggu" dalam 10 menit. */
export const DAFTAR_MAX_PER_WINDOW = 20;
export const DAFTAR_WINDOW_MS = 10 * 60_000;

const privateHeaders = createMiddleware<AppEnv>(async (c, next) => {
  await next();
  c.header("X-Robots-Tag", "noindex");
  c.header("Referrer-Policy", "no-referrer");
  c.header("Cache-Control", "private, no-store");
});
pub.use("/k/*", privateHeaders);
pub.use("/daftar/*", privateHeaders);

pub.get("/k/:code", async (c) => {
  const cu = await getCustomerByCode(c.env.DB, c.req.param("code"));
  const m = cu ? await getMerchant(c.env.DB, cu.merchant_id) : null;
  if (!cu || !m) return c.html(renderNotFound(), 404);
  const view = await toView(c.env.DB, c.env.PUBLIC_ORIGIN, m, cu);
  return c.html(renderCard({ merchant: m, view, flash: c.req.query("stop") ? "stop" : undefined }));
});

pub.get("/k/:code/manifest.webmanifest", async (c) => {
  const code = c.req.param("code");
  const cu = await getCustomerByCode(c.env.DB, code);
  const m = cu ? await getMerchant(c.env.DB, cu.merchant_id) : null;
  if (!cu || !m) return c.json({ kode: "tidak_ditemukan", pesan: "Kartu tidak ditemukan" }, 404);
  return c.json(
    {
      name: `Kartu ${m.nama}`,
      short_name: m.nama.slice(0, 12),
      start_url: `/k/${code}`,
      scope: `/k/${code}`,
      display: "standalone",
      background_color: "#f5f5f4",
      theme_color: m.warna,
      icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml" }],
    },
    200,
    { "content-type": "application/manifest+json" },
  );
});

pub.post("/k/:code/stop", async (c) => {
  const code = c.req.param("code");
  const cu = await getCustomerByCode(c.env.DB, code);
  if (!cu) return c.html(renderNotFound(), 404);
  await setOptOut(c.env.DB, cu.id);
  return c.redirect(`/k/${code}?stop=1`, 303);
});

pub.get("/daftar/:slug", async (c) => {
  const m = await getMerchantBySlug(c.env.DB, c.req.param("slug"));
  if (!m) return c.html(renderNotFound(), 404);
  return c.html(renderDaftar({ merchant: m }));
});

pub.post("/daftar/:slug", async (c) => {
  if (c.env.DAFTAR_LIMIT) {
    const ip = c.req.header("cf-connecting-ip") ?? "tanpa-ip";
    const { success } = await c.env.DAFTAR_LIMIT.limit({ key: `daftar:${ip}` });
    if (!success) {
      return c.html(
        page({
          title: "Tunggu sebentar",
          color: DEFAULT_COLOR,
          body: `<main class="wrap"><section class="card"><p class="big">Terlalu banyak percobaan</p><p class="muted">Tunggu satu menit, lalu coba daftar lagi.</p></section></main>`,
        }),
        429,
      );
    }
  }
  const m = await getMerchantBySlug(c.env.DB, c.req.param("slug"));
  if (!m) return c.html(renderNotFound(), 404);
  const body = await c.req.parseBody();
  const nama = typeof body.nama === "string" ? body.nama.trim().slice(0, 60) : "";
  const rawHp = typeof body.hp === "string" ? body.hp : "";
  const hp = normalizePhone(rawHp);
  if (!hp) {
    return c.html(
      renderDaftar({ merchant: m, error: "Nomor HP tidak valid. Contoh: 0812 3456 7890", values: { nama, hp: rawHp } }),
      400,
    );
  }
  if (await getCustomerByPhone(c.env.DB, m.id, hp)) return c.html(renderDaftar({ merchant: m, sudahTerdaftar: true }));
  const recent = await c.env.DB.prepare(
    "SELECT COUNT(*) AS n FROM customers WHERE merchant_id = ?1 AND status = 'menunggu' AND created_at > ?2",
  )
    .bind(m.id, Date.now() - DAFTAR_WINDOW_MS)
    .first<{ n: number }>();
  if ((recent?.n ?? 0) >= DAFTAR_MAX_PER_WINDOW) {
    return c.html(
      renderDaftar({
        merchant: m,
        error: "Pendaftaran sedang ramai. Minta kasir mendaftarkan nomormu, atau coba lagi 10 menit lagi.",
        values: { nama, hp: rawHp },
      }),
      429,
    );
  }
  const cu = newCustomerRow(m.id, hp, nama || null, "menunggu");
  try {
    await prepareCustomerInsert(c.env.DB, cu).run();
  } catch (e) {
    if (isUnique(e)) return c.html(renderDaftar({ merchant: m, sudahTerdaftar: true }));
    throw e;
  }
  return c.redirect(`/k/${cu.card_code}`, 303);
});
