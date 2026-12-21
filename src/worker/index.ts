import { Hono } from "hono";
import { csrf } from "hono/csrf";
import { HTTPException } from "hono/http-exception";
import type { AppEnv } from "./env";
import { admin } from "./routes/admin";
import { auth } from "./routes/auth";
import { kasir } from "./routes/kasir";
import { owner } from "./routes/owner";
import { pub } from "./routes/public";

export const app = new Hono<AppEnv>();

// Hanya /api/*: form publik (/daftar, /k) sengaja lintas-situs dan tidak memakai cookie perangkat.
app.use("/api/*", csrf({ origin: (origin, c) => origin === c.env.PUBLIC_ORIGIN }));

// Header keamanan (audit 6 Nov 2026: setia tanpa pelindung iframe dan HSTS, padahal ada akses pemilik dengan PIN).
// Berlaku untuk semua jawaban Worker; aset statis memakai public/_headers (isinya WAJIB sama, dijaga test/hardening.test.ts).
// Tidak menimpa header yang sudah diisi route (mis. Referrer-Policy halaman publik).
export const SECURITY_HEADERS: Record<string, string> = {
  "strict-transport-security": "max-age=31536000; includeSubDomains",
  "x-content-type-options": "nosniff",
  "x-frame-options": "DENY",
  "content-security-policy": "frame-ancestors 'none'",
};
app.use("*", async (c, next) => {
  await next();
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
    if (!c.res.headers.has(name)) c.res.headers.set(name, value);
  }
});

app.get("/api/health", (c) => c.json({ ok: true }));

app.route("/api/admin", admin);
app.route("/api/auth", auth);
app.route("/api/kasir", kasir);
app.route("/api/owner", owner);
app.route("/", pub);

app.notFound((c) => c.json({ kode: "tidak_ditemukan", pesan: "Alamat tidak ditemukan" }, 404));
app.onError((err, c) => {
  if (err instanceof HTTPException && err.status === 403) {
    return c.json({ kode: "ditolak", pesan: "Permintaan ditolak karena berasal dari situs lain" }, 403);
  }
  console.error(err);
  return c.json({ kode: "galat", pesan: "Terjadi kesalahan di server, coba lagi" }, 500);
});

export default app;
