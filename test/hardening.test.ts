import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import headersFile from "../public/_headers?raw";
import { app, SECURITY_HEADERS } from "../src/worker/index";
import { call, kasirSession, ownerSession, seedMerchant } from "./helpers";

const ADMIN = { authorization: "Bearer test-admin-token" };

describe("CSRF /api", () => {
  it("POST text/plain lintas-situs ditolak 403", async () => {
    const o = await ownerSession();
    const res = await app.request(
      "/api/owner/kasir",
      { method: "POST", headers: { "content-type": "text/plain", origin: "https://evil.example", cookie: o.cookie }, body: '{"nama":"X","pin":"1111"}' },
      env,
    );
    expect(res.status).toBe(403);
  });

  it("JSON dari origin sendiri tetap jalan", async () => {
    const res = await app.request(
      "/api/health",
      { method: "POST", headers: { "content-type": "text/plain", origin: "https://setia.test" } },
      env,
    );
    expect(res.status).not.toBe(403);
  });
});

describe("halaman publik", () => {
  it("kartu dan form daftar tidak boleh diindeks/di-cache/bocor referrer", async () => {
    const k = await kasirSession();
    for (const path of [`/daftar/${k.slug}`, "/k/tidakada1234567890"]) {
      const res = await call(path);
      expect(res.headers.get("x-robots-tag")).toBe("noindex");
      expect(res.headers.get("referrer-policy")).toBe("no-referrer");
      expect(res.headers.get("cache-control")).toBe("private, no-store");
    }
  });
});

describe("cookie perangkat", () => {
  it("memakai awalan __Host- dan Secure tanpa Domain", async () => {
    const m = await seedMerchant();
    const res = await call("/api/auth/pemilik", { body: { token: m.loginToken, pin: "123456" } });
    const sc = res.headers.get("set-cookie") ?? "";
    expect(sc.startsWith("__Host-setia_dev=")).toBe(true);
    expect(sc).toMatch(/Secure/i);
    expect(sc).toMatch(/Path=\//);
    expect(sc).not.toMatch(/Domain=/i);
  });
});

describe("admin login-links", () => {
  it("menerima slug sebagai pengganti merchant_id", async () => {
    const m = await seedMerchant();
    const res = await call("/api/admin/login-links", { headers: ADMIN, body: { slug: m.slug } });
    expect(res.status).toBe(201);
    const { login_url } = (await res.json()) as { login_url: string };
    expect(login_url).toContain("/masuk/");
    const bad = await call("/api/admin/login-links", { headers: ADMIN, body: { slug: "tidak-ada-slug" } });
    expect(bad.status).toBe(404);
  });
});

describe("buat usaha atomik", () => {
  it("slug ganda tidak meninggalkan usaha yatim", async () => {
    const m = await seedMerchant();
    const before = await env.DB.prepare("SELECT COUNT(*) AS n FROM merchants").first<{ n: number }>();
    const res = await call("/api/admin/merchants", {
      headers: ADMIN,
      body: { nama: "Dobel", slug: m.slug, jenis_usaha: "kopi", hadiah: "x", target_stempel: 5, jeda_menit: 0, pemilik: { nama: "P", pin: "654321" } },
    });
    expect(res.status).toBe(409);
    const after = await env.DB.prepare("SELECT COUNT(*) AS n FROM merchants").first<{ n: number }>();
    expect(after?.n).toBe(before?.n);
    const orphan = await env.DB.prepare("SELECT COUNT(*) AS n FROM staff WHERE nama = 'P' AND merchant_id NOT IN (SELECT id FROM merchants)").first<{ n: number }>();
    expect(orphan?.n).toBe(0);
  });
});

describe("header keamanan", () => {
  it("jawaban Worker (API, halaman publik, 404) membawa pelindung iframe, nosniff, dan HSTS", async () => {
    const k = await kasirSession();
    for (const path of ["/api/health", `/daftar/${k.slug}`, "/k/tidakada1234567890", "/api/tidak-ada"]) {
      const res = await call(path);
      expect(res.headers.get("x-frame-options"), path).toBe("DENY");
      expect(res.headers.get("content-security-policy"), path).toContain("frame-ancestors 'none'");
      expect(res.headers.get("x-content-type-options"), path).toBe("nosniff");
      expect(res.headers.get("strict-transport-security"), path).toMatch(/max-age=\d{7,}/);
    }
  });

  it("tidak menimpa header yang sudah diisi route (Referrer-Policy halaman publik tetap no-referrer)", async () => {
    const k = await kasirSession();
    const res = await call(`/daftar/${k.slug}`);
    expect(res.headers.get("referrer-policy")).toBe("no-referrer");
  });

  it("public/_headers memuat persis SECURITY_HEADERS (aset statis dan Worker sama)", () => {
    const block = headersFile
      .split(/\r?\n/)
      .filter((l) => /^\s+\S/.test(l))
      .map((l) => l.trim());
    const expected = Object.entries(SECURITY_HEADERS).map(([k, v]) => `${k}: ${v}`.toLowerCase());
    expect(block.map((l) => l.toLowerCase()).sort()).toEqual(expected.sort());
    expect(headersFile).toMatch(/^\/\*\s*$/m);
  });
});
