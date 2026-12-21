import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { call, cookieOf, kasirSession } from "./helpers";

type View = { id: string; count: number; target: number; sisa: number; rewardReady: boolean; card_url: string; card_code: string; status: string };

async function daftar(cookie: string, hp = "081234567890", nama = "Rina", idem = crypto.randomUUID()) {
  return call("/api/kasir/daftar", { cookie, body: { hp, nama, idem_key: idem } });
}
async function stempel(cookie: string, id: string, idem = crypto.randomUUID()) {
  return call("/api/kasir/stempel", { cookie, body: { customer_id: id, idem_key: idem } });
}

describe("daftar", () => {
  it("membuat pelanggan dengan stempel pertama", async () => {
    const k = await kasirSession();
    const res = await daftar(k.kasirCookie);
    expect(res.status).toBe(201);
    const { customer } = (await res.json()) as { customer: View };
    expect(customer).toMatchObject({ count: 1, target: 10, sisa: 9, rewardReady: false, status: "aktif" });
    expect(customer.card_url).toBe(`https://setia.test/k/${customer.card_code}`);
    expect(customer.card_code.length).toBeGreaterThanOrEqual(22);
  });

  it("nomor yang sama dalam format lain → 409 sudah_terdaftar", async () => {
    const k = await kasirSession();
    await daftar(k.kasirCookie, "081234567890");
    const res = await daftar(k.kasirCookie, "+62 812-3456-7890");
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ kode: "sudah_terdaftar", customer: { count: 1 } });
  });

  it("kirim ulang dengan idem_key sama tidak membuat stempel kedua", async () => {
    const k = await kasirSession();
    const idem = crypto.randomUUID();
    const a = await daftar(k.kasirCookie, "081234567890", "Rina", idem);
    const b = await daftar(k.kasirCookie, "081234567890", "Rina", idem);
    expect(a.status).toBe(201);
    expect(b.status).toBe(201);
    expect(((await b.json()) as { customer: View }).customer.count).toBe(1);
  });

  it("tanpa PIN → 401 perlu_pin", async () => {
    const k = await kasirSession();
    const link = (await (await call("/api/owner/link-kasir", { cookie: k.cookie, body: {} })).json()) as { url: string };
    const fresh = cookieOf(await call("/api/auth/kasir", { body: { token: link.url.split("/pasang/")[1] } }));
    const res = await daftar(fresh);
    expect(res.status).toBe(401);
    expect(await res.json()).toMatchObject({ kode: "perlu_pin" });
  });
});

describe("cari", () => {
  it("nomor tidak valid → 400", async () => {
    const k = await kasirSession();
    const res = await call("/api/kasir/cari?hp=12345", { cookie: k.kasirCookie });
    expect(res.status).toBe(400);
  });
  it("menemukan lintas format", async () => {
    const k = await kasirSession();
    await daftar(k.kasirCookie, "081234567890");
    const res = await call(`/api/kasir/cari?hp=${encodeURIComponent("62 812 3456 7890")}`, { cookie: k.kasirCookie });
    expect(((await res.json()) as { customer: View | null }).customer?.count).toBe(1);
  });
});

describe("stempel", () => {
  it("menambah satu, tap dobel tidak menggandakan", async () => {
    const k = await kasirSession();
    const { customer } = (await (await daftar(k.kasirCookie)).json()) as { customer: View };
    const idem = crypto.randomUUID();
    const a = (await (await stempel(k.kasirCookie, customer.id, idem)).json()) as { customer: View; duplikat: boolean };
    const b = (await (await stempel(k.kasirCookie, customer.id, idem)).json()) as { customer: View; duplikat: boolean };
    expect(a.customer.count).toBe(2);
    expect(a.duplikat).toBe(false);
    expect(b.customer.count).toBe(2);
    expect(b.duplikat).toBe(true);
  });

  it("jeda menolak stempel terlalu cepat", async () => {
    const k = await kasirSession({ jeda_menit: 60 });
    const { customer } = (await (await daftar(k.kasirCookie)).json()) as { customer: View };
    const res = await stempel(k.kasirCookie, customer.id);
    expect(res.status).toBe(409);
    const j = (await res.json()) as { kode: string; retryAfterMs: number };
    expect(j.kode).toBe("jeda");
    expect(j.retryAfterMs).toBeGreaterThan(0);
  });

  it("penuh → tolak stempel, tukar → siklus baru", async () => {
    const k = await kasirSession({ target_stempel: 3 });
    const { customer } = (await (await daftar(k.kasirCookie)).json()) as { customer: View };
    await stempel(k.kasirCookie, customer.id);
    const full = (await (await stempel(k.kasirCookie, customer.id)).json()) as { customer: View };
    expect(full.customer).toMatchObject({ count: 3, rewardReady: true });
    const blocked = await stempel(k.kasirCookie, customer.id);
    expect(blocked.status).toBe(409);
    expect(await blocked.json()).toMatchObject({ kode: "hadiah_siap" });

    const tukar = (await (await call("/api/kasir/tukar", { cookie: k.kasirCookie, body: { customer_id: customer.id } })).json()) as {
      customer: View;
    };
    expect(tukar.customer).toMatchObject({ count: 0, rewardReady: false, sisa: 3 });
    const again = await call("/api/kasir/tukar", { cookie: k.kasirCookie, body: { customer_id: customer.id } });
    expect(again.status).toBe(409);
    const next = (await (await stempel(k.kasirCookie, customer.id)).json()) as { customer: View };
    expect(next.customer.count).toBe(1);
  });

  it("tukar sebelum penuh → 409 belum_penuh", async () => {
    const k = await kasirSession();
    const { customer } = (await (await daftar(k.kasirCookie)).json()) as { customer: View };
    const res = await call("/api/kasir/tukar", { cookie: k.kasirCookie, body: { customer_id: customer.id } });
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ kode: "belum_penuh" });
  });
});

describe("isolasi antar usaha", () => {
  it("kasir usaha A tidak bisa menyentuh pelanggan usaha B", async () => {
    const a = await kasirSession();
    const b = await kasirSession();
    const { customer } = (await (await daftar(b.kasirCookie)).json()) as { customer: View };
    expect((await stempel(a.kasirCookie, customer.id)).status).toBe(404);
    expect((await call(`/api/kasir/kartu/${customer.card_code}`, { cookie: a.kasirCookie })).status).toBe(404);
    expect((await call(`/api/kasir/kartu/${customer.card_code}`, { cookie: b.kasirCookie })).status).toBe(200);
  });
});

describe("kabari", () => {
  it("kartu baru → link wa.me berisi teks ter-encode dan tercatat", async () => {
    const k = await kasirSession();
    const { customer } = (await (await daftar(k.kasirCookie, "081234567890", "Rina & Co")).json()) as { customer: View };
    const res = await call("/api/kasir/kabari", { cookie: k.kasirCookie, body: { customer_id: customer.id, jenis: "kartu_baru" } });
    const { url } = (await res.json()) as { url: string };
    expect(url.startsWith("https://wa.me/6281234567890?text=")).toBe(true);
    expect(decodeURIComponent(url.split("text=")[1])).toContain("Halo Rina & Co!");
    expect(decodeURIComponent(url.split("text=")[1])).toContain(customer.card_url);
    const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM wa_nudges WHERE customer_id = ?1").bind(customer.id).first<{ n: number }>();
    expect(n?.n).toBe(1);
  });

  it("ajakan balik maksimal sekali per 14 hari", async () => {
    const k = await kasirSession();
    const { customer } = (await (await daftar(k.kasirCookie)).json()) as { customer: View };
    const body = { customer_id: customer.id, jenis: "ajakan_balik" };
    expect((await call("/api/kasir/kabari", { cookie: k.kasirCookie, body })).status).toBe(200);
    const again = await call("/api/kasir/kabari", { cookie: k.kasirCookie, body });
    expect(again.status).toBe(409);
    expect(await again.json()).toMatchObject({ kode: "terlalu_sering" });
  });

  it("pelanggan opt-out tidak boleh diajak", async () => {
    const k = await kasirSession();
    const { customer } = (await (await daftar(k.kasirCookie)).json()) as { customer: View };
    await env.DB.prepare("UPDATE customers SET opt_out = 1 WHERE id = ?1").bind(customer.id).run();
    const res = await call("/api/kasir/kabari", { cookie: k.kasirCookie, body: { customer_id: customer.id, jenis: "ajakan_balik" } });
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ kode: "opt_out" });
  });

  it("jenis tak dikenal → 400", async () => {
    const k = await kasirSession();
    const { customer } = (await (await daftar(k.kasirCookie)).json()) as { customer: View };
    const res = await call("/api/kasir/kabari", { cookie: k.kasirCookie, body: { customer_id: customer.id, jenis: "spam" } });
    expect(res.status).toBe(400);
  });
});

async function insertPending(merchantId: string, phone: string, createdAt = Date.now()): Promise<string> {
  const id = crypto.randomUUID();
  await env.DB.prepare(
    "INSERT INTO customers (id, merchant_id, phone_e164, nama, card_code, opt_out, status, created_at) VALUES (?1, ?2, ?3, 'Tamu', ?4, 0, 'menunggu', ?5)",
  )
    .bind(id, merchantId, phone, crypto.randomUUID().replace(/-/g, ""), createdAt)
    .run();
  return id;
}

describe("setujui", () => {
  it("menyetujui kartu menunggu dengan stempel pertama, retry aman, persetujuan kedua ditolak", async () => {
    const k = await kasirSession();
    const id = await insertPending(k.merchant_id, "+6281200000001");
    const idem = crypto.randomUUID();
    const a = await call("/api/kasir/setujui", { cookie: k.kasirCookie, body: { customer_id: id, idem_key: idem } });
    expect(a.status).toBe(200);
    expect(((await a.json()) as { customer: View }).customer).toMatchObject({ status: "aktif", count: 1 });
    const b = await call("/api/kasir/setujui", { cookie: k.kasirCookie, body: { customer_id: id, idem_key: idem } });
    expect(b.status).toBe(200);
    expect(((await b.json()) as { customer: View }).customer).toMatchObject({ id, count: 1 });
    const c = await call("/api/kasir/setujui", { cookie: k.kasirCookie, body: { customer_id: id, idem_key: crypto.randomUUID() } });
    expect(c.status).toBe(409);
    expect(await c.json()).toMatchObject({ kode: "sudah_aktif" });
  });

  it("customer_id usaha lain → 404", async () => {
    const a = await kasirSession();
    const b = await kasirSession();
    const id = await insertPending(b.merchant_id, "+6281200000002");
    const res = await call("/api/kasir/setujui", { cookie: a.kasirCookie, body: { customer_id: id, idem_key: crypto.randomUUID() } });
    expect(res.status).toBe(404);
  });

  it("idem_key milik pelanggan lain → 409 idem_dipakai dan kartu tetap menunggu", async () => {
    const k = await kasirSession();
    const idem = crypto.randomUUID();
    await daftar(k.kasirCookie, "081234567890", "Rina", idem);
    const id = await insertPending(k.merchant_id, "+6281200000003");
    const res = await call("/api/kasir/setujui", { cookie: k.kasirCookie, body: { customer_id: id, idem_key: idem } });
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ kode: "idem_dipakai" });
    const row = await env.DB.prepare("SELECT status FROM customers WHERE id = ?1").bind(id).first<{ status: string }>();
    expect(row?.status).toBe("menunggu");
  });
});

describe("menunggu", () => {
  it("hanya usaha ini dan 24 jam terakhir", async () => {
    const a = await kasirSession();
    const b = await kasirSession();
    const mine = await insertPending(a.merchant_id, "+6281200000011");
    await insertPending(a.merchant_id, "+6281200000012", Date.now() - 25 * 3_600_000);
    await insertPending(b.merchant_id, "+6281200000013");
    const res = await call("/api/kasir/menunggu", { cookie: a.kasirCookie });
    const { customers } = (await res.json()) as { customers: View[] };
    expect(customers.map((x) => x.id)).toEqual([mine]);
    expect(customers[0]).toMatchObject({ count: 0, sisa: 10, rewardReady: false, status: "menunggu" });
  });
});

describe("idempotensi", () => {
  it("idem_key sama di dua usaha berbeda → keduanya 201 dengan 1 stempel", async () => {
    const a = await kasirSession();
    const b = await kasirSession();
    const idem = crypto.randomUUID();
    const ra = await daftar(a.kasirCookie, "081234567890", "A", idem);
    const rb = await daftar(b.kasirCookie, "081234567890", "B", idem);
    expect(ra.status).toBe(201);
    expect(rb.status).toBe(201);
    expect(((await rb.json()) as { customer: View }).customer.count).toBe(1);
  });

  it("stempel dengan idem_key yang sama tapi pelanggan lain → 409 idem_dipakai", async () => {
    const k = await kasirSession();
    const one = ((await (await daftar(k.kasirCookie, "081234567890")).json()) as { customer: View }).customer;
    const two = ((await (await daftar(k.kasirCookie, "081234567891")).json()) as { customer: View }).customer;
    const idem = crypto.randomUUID();
    expect((await stempel(k.kasirCookie, one.id, idem)).status).toBe(200);
    const res = await stempel(k.kasirCookie, two.id, idem);
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ kode: "idem_dipakai" });
  });

  it("daftar dengan idem_key lama tapi nomor lain → 409 idem_dipakai", async () => {
    const k = await kasirSession();
    const idem = crypto.randomUUID();
    await daftar(k.kasirCookie, "081234567890", "Rina", idem);
    const res = await daftar(k.kasirCookie, "081234567899", "Lain", idem);
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ kode: "idem_dipakai" });
  });

  it("dua daftar paralel untuk nomor sama → satu 201 dan satu 409, tanpa 500", async () => {
    const k = await kasirSession();
    const [x, y] = await Promise.all([daftar(k.kasirCookie, "081234567890"), daftar(k.kasirCookie, "081234567890")]);
    expect([x.status, y.status].sort()).toEqual([201, 409]);
    const loser = x.status === 409 ? x : y;
    expect(await loser.json()).toMatchObject({ kode: "sudah_terdaftar", customer: { count: 1 } });
  });
});
