import { describe, expect, it } from "vitest";
import { call, insertCustomer, insertStampAt, kasirSession, ownerSession } from "./helpers";

const DAY = 86_400_000;

describe("ringkasan", () => {
  it("menghitung member, stempel hari ini, repeat", async () => {
    const o = await ownerSession();
    const now = Date.now();
    const a = await insertCustomer(o.merchant_id, "+6281111111111");
    const b = await insertCustomer(o.merchant_id, "+6282222222222");
    await insertStampAt(o.merchant_id, a, now - 3 * DAY);
    await insertStampAt(o.merchant_id, a, now - 1 * DAY);
    await insertStampAt(o.merchant_id, b, now - 1000);
    const s = (await (await call("/api/owner/ringkasan", { cookie: o.cookie })).json()) as Record<string, any>;
    expect(s.members).toBe(2);
    expect(s.stampsToday).toBe(1);
    expect(s.repeat).toEqual({ rate: 0.5, repeaters: 1, active: 2 });
    expect(s.weekly).toHaveLength(8);
  });

  it("perangkat kasir ditolak", async () => {
    const k = await kasirSession();
    expect((await call("/api/owner/ringkasan", { cookie: k.kasirCookie })).status).toBe(403);
  });
});

describe("daftar menghilang", () => {
  it("menampilkan pelanggan lama dengan nomor tersamar, tombol hilang setelah diajak", async () => {
    const o = await ownerSession();
    const lost = await insertCustomer(o.merchant_id, "+6281234567890", "Rina");
    await insertStampAt(o.merchant_id, lost, Date.now() - 20 * DAY);
    const d1 = (await (await call("/api/owner/daftar", { cookie: o.cookie })).json()) as Record<string, any>;
    expect(d1.menghilang).toHaveLength(1);
    expect(d1.menghilang[0]).toMatchObject({ id: lost, nama: "Rina", phone_masked: "0812•••7890", nudgeOk: true });
    expect(JSON.stringify(d1)).not.toContain("+6281234567890");

    const k = await call("/api/kasir/kabari", { cookie: o.cookie, body: { customer_id: lost, jenis: "ajakan_balik" } });
    expect(k.status).toBe(200);
    const d2 = (await (await call("/api/owner/daftar", { cookie: o.cookie })).json()) as Record<string, any>;
    expect(d2.menghilang[0].nudgeOk).toBe(false);
  });
});

describe("pengaturan usaha", () => {
  it("mengubah target dan menolak warna salah", async () => {
    const o = await ownerSession();
    const ok = await call("/api/owner/usaha", { method: "PATCH", cookie: o.cookie, body: { target_stempel: 5, hadiah: "donat gratis" } });
    expect(ok.status).toBe(200);
    expect(((await ok.json()) as Record<string, any>).merchant).toMatchObject({ target_stempel: 5, hadiah: "donat gratis" });
    const bad = await call("/api/owner/usaha", { method: "PATCH", cookie: o.cookie, body: { warna: "red" } });
    expect(bad.status).toBe(400);
    expect(await bad.json()).toMatchObject({ kode: "input_tidak_valid" });
  });
});

describe("template", () => {
  it("simpan, dipakai saat kabari, lalu reset ke bawaan", async () => {
    const o = await ownerSession();
    const cu = await insertCustomer(o.merchant_id, "+6281234567890", "Rina");
    await insertStampAt(o.merchant_id, cu, Date.now() - DAY);
    const put = await call("/api/owner/template", {
      method: "PUT",
      cookie: o.cookie,
      body: { jenis: "hampir_penuh", teks: "Hai {nama}, sisa {sisa}!" },
    });
    expect(put.status).toBe(200);
    const list = (await (await call("/api/owner/template", { cookie: o.cookie })).json()) as {
      template: { jenis: string; teks: string; bawaan: boolean }[];
    };
    expect(list.template.find((t) => t.jenis === "hampir_penuh")).toMatchObject({ teks: "Hai {nama}, sisa {sisa}!", bawaan: false });

    const k = (await (await call("/api/kasir/kabari", { cookie: o.cookie, body: { customer_id: cu, jenis: "hampir_penuh" } })).json()) as {
      url: string;
    };
    expect(decodeURIComponent(k.url.split("text=")[1])).toBe("Hai Rina, sisa 9!");

    await call("/api/owner/template", { method: "PUT", cookie: o.cookie, body: { jenis: "hampir_penuh", teks: "" } });
    const after = (await (await call("/api/owner/template", { cookie: o.cookie })).json()) as {
      template: { jenis: string; bawaan: boolean }[];
    };
    expect(after.template.find((t) => t.jenis === "hampir_penuh")?.bawaan).toBe(true);
  });

  it("teks terlalu panjang ditolak", async () => {
    const o = await ownerSession();
    const res = await call("/api/owner/template", { method: "PUT", cookie: o.cookie, body: { jenis: "kartu_baru", teks: "x".repeat(1001) } });
    expect(res.status).toBe(400);
  });
});

describe("log aktivitas", () => {
  it("memuat stempel dan tukar usaha ini dengan nama kasir, tidak membocorkan usaha lain", async () => {
    const k = await kasirSession({ target_stempel: 3 });
    const other = await kasirSession();
    const reg = (await (
      await call("/api/kasir/daftar", { cookie: k.kasirCookie, body: { hp: "081234567890", nama: "Rina", idem_key: crypto.randomUUID() } })
    ).json()) as { customer: { id: string } };
    await call("/api/kasir/stempel", { cookie: k.kasirCookie, body: { customer_id: reg.customer.id, idem_key: crypto.randomUUID() } });
    await call("/api/kasir/stempel", { cookie: k.kasirCookie, body: { customer_id: reg.customer.id, idem_key: crypto.randomUUID() } });
    await call("/api/kasir/tukar", { cookie: k.kasirCookie, body: { customer_id: reg.customer.id, idem_key: crypto.randomUUID() } });
    await call("/api/kasir/daftar", { cookie: other.kasirCookie, body: { hp: "089999999999", nama: "Orang Lain", idem_key: crypto.randomUUID() } });

    const res = await call("/api/owner/log", { cookie: k.cookie });
    expect(res.status).toBe(200);
    const { log } = (await res.json()) as { log: { jenis: string; waktu: number; kasir: string; pelanggan: string }[] };
    expect(log.map((l) => l.jenis).sort()).toEqual(["stempel", "stempel", "stempel", "tukar"]);
    expect(log.every((l) => l.kasir === "Dimas" && l.pelanggan === "Rina")).toBe(true);
    expect(log[0].waktu).toBeGreaterThanOrEqual(log[log.length - 1].waktu);
    expect(JSON.stringify(log)).not.toContain("Orang Lain");
    expect(JSON.stringify(log)).not.toContain("+62");

    const o2 = (await (await call("/api/owner/log", { cookie: other.cookie })).json()) as { log: { pelanggan: string }[] };
    expect(o2.log).toHaveLength(1);
    expect(o2.log[0].pelanggan).toBe("Orang Lain");
  });

  it("nama kosong → nomor tersamar; perangkat kasir ditolak", async () => {
    const k = await kasirSession();
    await call("/api/kasir/daftar", { cookie: k.kasirCookie, body: { hp: "081234567890", nama: "", idem_key: crypto.randomUUID() } });
    const { log } = (await (await call("/api/owner/log", { cookie: k.cookie })).json()) as { log: { pelanggan: string }[] };
    expect(log[0].pelanggan).toBe("0812•••7890");
    expect((await call("/api/owner/log", { cookie: k.kasirCookie })).status).toBe(403);
  });
});

describe("perangkat sendiri", () => {
  it("ditandai ini dan tidak bisa dicabut sendiri", async () => {
    const o = await ownerSession();
    const list = (await (await call("/api/owner/perangkat", { cookie: o.cookie })).json()) as { perangkat: { id: string; ini: boolean }[] };
    expect(list.perangkat).toHaveLength(1);
    expect(list.perangkat[0].ini).toBe(true);
    const res = await call(`/api/owner/perangkat/${list.perangkat[0].id}/cabut`, { cookie: o.cookie, body: {} });
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ kode: "perangkat_sendiri", pesan: "Tidak bisa mencabut HP yang sedang dipakai" });
    expect((await call("/api/auth/me", { cookie: o.cookie })).status).toBe(200);
  });
});
