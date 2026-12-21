import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { app } from "../src/worker/index";
import { call, kasirSession } from "./helpers";

async function form(path: string, data: Record<string, string>) {
  return app.request(
    path,
    { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(data).toString() },
    env,
  );
}

async function newCard(nama = "Rina") {
  const k = await kasirSession();
  const r = (await (await call("/api/kasir/daftar", { cookie: k.kasirCookie, body: { hp: "081234567890", nama, idem_key: crypto.randomUUID() } })).json()) as {
    customer: { card_code: string; id: string };
  };
  return { ...k, code: r.customer.card_code, customerId: r.customer.id };
}

describe("kartu", () => {
  it("menampilkan usaha, progres, nomor tersamar", async () => {
    const k = await newCard();
    const res = await call(`/k/${k.code}`);
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain("Kopi Senja");
    expect(html).toContain("9 lagi, dapat kopi gratis");
    expect(html).toContain("0812•••7890");
    expect(html).not.toContain("+6281234567890");
    expect(html).toContain(`/k/${k.code}/manifest.webmanifest`);
    expect(html).toContain("<svg");
  });

  it("nama berbahaya di-escape", async () => {
    const k = await newCard(`<script>alert(1)</script> & Co`);
    const html = await (await call(`/k/${k.code}`)).text();
    expect(html).not.toContain("<script>alert(1)</script>");
    expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt; &amp; Co");
  });

  it("kode tak dikenal → 404 HTML", async () => {
    const res = await call("/k/tidakadakodeseperti1ni");
    expect(res.status).toBe(404);
    expect(await res.text()).toContain("Kartu tidak ditemukan");
  });

  it("opt-out lewat tombol", async () => {
    const k = await newCard();
    const res = await form(`/k/${k.code}/stop`, {});
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe(`/k/${k.code}?stop=1`);
    const row = await env.DB.prepare("SELECT opt_out FROM customers WHERE id = ?1").bind(k.customerId).first<{ opt_out: number }>();
    expect(row?.opt_out).toBe(1);
    expect(await (await call(`/k/${k.code}?stop=1`)).text()).toContain("tidak akan dikabari");
  });

  it("manifest membuka kartu itu sendiri", async () => {
    const k = await newCard();
    const j = (await (await call(`/k/${k.code}/manifest.webmanifest`)).json()) as Record<string, string>;
    expect(j.start_url).toBe(`/k/${k.code}`);
  });
});

describe("daftar mandiri", () => {
  it("form tampil", async () => {
    const k = await kasirSession();
    const res = await call(`/daftar/${k.slug}`);
    expect(res.status).toBe(200);
    expect(await res.text()).toContain('name="hp"');
  });

  it("nomor salah → 400 dengan pesan", async () => {
    const k = await kasirSession();
    const res = await form(`/daftar/${k.slug}`, { nama: "A", hp: "123" });
    expect(res.status).toBe(400);
    expect(await res.text()).toContain("Nomor HP tidak valid");
  });

  it("pendaftar baru → kartu menunggu persetujuan", async () => {
    const k = await kasirSession();
    const res = await form(`/daftar/${k.slug}`, { nama: "Budi", hp: "0813 1111 2222" });
    expect(res.status).toBe(303);
    const loc = res.headers.get("location")!;
    expect(loc).toMatch(/^\/k\/[A-Za-z0-9_-]{22}$/);
    expect(await (await call(loc)).text()).toContain("Tunjukkan layar ini ke kasir");
    const pend = (await (await call("/api/kasir/menunggu", { cookie: k.kasirCookie })).json()) as { customers: { nama: string }[] };
    expect(pend.customers.map((c) => c.nama)).toContain("Budi");
  });

  it("nomor sudah terdaftar → tidak membocorkan link kartu", async () => {
    const k = await newCard();
    const res = await form(`/daftar/${k.slug}`, { nama: "Penyusup", hp: "0812-3456-7890" });
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain("sudah terdaftar");
    expect(html).not.toContain(k.code);
  });

  it("slug tak dikenal → 404", async () => {
    expect((await call("/daftar/tidak-ada-usaha")).status).toBe(404);
  });

  it("batas laju habis → 429, tidak ada pelanggan dibuat, kunci per IP", async () => {
    const k = await kasirSession();
    const keys: string[] = [];
    const limited = { ...env, DAFTAR_LIMIT: { limit: async (o: { key: string }) => (keys.push(o.key), { success: false }) } };
    const res = await app.request(
      `/daftar/${k.slug}`,
      {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded", "cf-connecting-ip": "203.0.113.7" },
        body: new URLSearchParams({ nama: "Spam", hp: "0813 9999 0000" }).toString(),
      },
      limited,
    );
    expect(res.status).toBe(429);
    expect(await res.text()).toContain("Terlalu banyak percobaan");
    expect(keys).toEqual(["daftar:203.0.113.7"]);
    const row = await env.DB.prepare("SELECT COUNT(*) AS n FROM customers WHERE phone_e164 = ?1").bind("+6281399990000").first<{ n: number }>();
    expect(row?.n).toBe(0);
  });

  it("20 pendaftar menunggu dalam 10 menit → pendaftar ke-21 ditolak 429, pendaftar lama tidak dihitung", async () => {
    const k = await kasirSession();
    const m = await env.DB.prepare("SELECT id FROM merchants WHERE slug = ?1").bind(k.slug).first<{ id: string }>();
    const now = Date.now();
    const stmts = [];
    for (let i = 0; i < 20; i++) {
      stmts.push(
        env.DB.prepare(
          "INSERT INTO customers (id, merchant_id, phone_e164, nama, card_code, status, created_at) VALUES (?1, ?2, ?3, NULL, ?4, 'menunggu', ?5)",
        ).bind(`spam-${i}`, m!.id, `+62813000000${String(i).padStart(2, "0")}`, `kodespam${String(i).padStart(12, "0")}`, now - 1000),
      );
    }
    await env.DB.batch(stmts);
    const ditolak = await form(`/daftar/${k.slug}`, { nama: "Asli", hp: "0813 5555 0000" });
    expect(ditolak.status).toBe(429);
    expect(await ditolak.text()).toContain("Pendaftaran sedang ramai");

    await env.DB.prepare("UPDATE customers SET created_at = ?1 WHERE id LIKE 'spam-%'").bind(now - 11 * 60_000).run();
    const lolos = await form(`/daftar/${k.slug}`, { nama: "Asli", hp: "0813 5555 0000" });
    expect(lolos.status).toBe(303);
  });

  it("batas laju belum habis → pendaftaran tetap jalan", async () => {
    const k = await kasirSession();
    const ok = { ...env, DAFTAR_LIMIT: { limit: async () => ({ success: true }) } };
    const res = await app.request(
      `/daftar/${k.slug}`,
      {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ nama: "Sari", hp: "0813 7777 0000" }).toString(),
      },
      ok,
    );
    expect(res.status).toBe(303);
  });
});
