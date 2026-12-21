import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { call, cookieOf, kasirSession, ownerSession, seedMerchant } from "./helpers";

describe("admin", () => {
  it("menolak token salah", async () => {
    const res = await call("/api/admin/merchants", { headers: { authorization: "Bearer salah" }, body: {} });
    expect(res.status).toBe(401);
  });
  it("validasi slug", async () => {
    const res = await call("/api/admin/merchants", {
      headers: { authorization: "Bearer test-admin-token" },
      body: { nama: "X", slug: "Ada Spasi", hadiah: "kopi", pemilik: { nama: "A", pin: "123456" } },
    });
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ kode: "input_tidak_valid" });
  });
  it("slug dobel → 409", async () => {
    const m = await seedMerchant();
    const res = await call("/api/admin/merchants", {
      headers: { authorization: "Bearer test-admin-token" },
      body: { nama: "Y", slug: m.slug, hadiah: "kopi", pemilik: { nama: "A", pin: "123456" } },
    });
    expect(res.status).toBe(409);
  });
});

describe("login pemilik", () => {
  it("berhasil, perangkat langsung terbuka", async () => {
    const o = await ownerSession();
    const me = (await (await call("/api/auth/me", { cookie: o.cookie })).json()) as Record<string, any>;
    expect(me.role).toBe("pemilik");
    expect(me.unlocked).toBe(true);
    expect(me.merchant.nama).toBe("Kopi Senja");
    expect(me.staff.nama).toBe("Bu Rina");
  });
  it("link sekali pakai", async () => {
    const m = await seedMerchant();
    await call("/api/auth/pemilik", { body: { token: m.loginToken, pin: "123456" } });
    const again = await call("/api/auth/pemilik", { body: { token: m.loginToken, pin: "123456" } });
    expect(again.status).toBe(401);
    expect(await again.json()).toMatchObject({ kode: "link_tidak_valid" });
  });
  it("5 kali PIN salah mematikan link", async () => {
    const m = await seedMerchant();
    for (let i = 0; i < 5; i++) {
      const r = await call("/api/auth/pemilik", { body: { token: m.loginToken, pin: "000000" } });
      expect(r.status).toBe(401);
    }
    const ok = await call("/api/auth/pemilik", { body: { token: m.loginToken, pin: "123456" } });
    expect(await ok.json()).toMatchObject({ kode: "link_tidak_valid" });
  });
});

describe("perangkat kasir", () => {
  it("perlu PIN, salah PIN menghitung sisa, 5x salah mengunci", async () => {
    const o = await ownerSession();
    await call("/api/owner/kasir", { cookie: o.cookie, body: { nama: "Dimas", pin: "4321" } });
    const link = (await (await call("/api/owner/link-kasir", { cookie: o.cookie, body: {} })).json()) as { url: string };
    const kc = cookieOf(await call("/api/auth/kasir", { body: { token: link.url.split("/pasang/")[1] } }));
    const me = (await (await call("/api/auth/me", { cookie: kc })).json()) as Record<string, any>;
    expect(me.role).toBe("kasir");
    expect(me.unlocked).toBe(false);

    const wrong = await call("/api/auth/unlock", { cookie: kc, body: { pin: "0000" } });
    expect(wrong.status).toBe(401);
    expect(await wrong.json()).toMatchObject({ kode: "pin_salah", sisa: 4 });
    for (let i = 0; i < 4; i++) await call("/api/auth/unlock", { cookie: kc, body: { pin: "0000" } });
    const locked = await call("/api/auth/unlock", { cookie: kc, body: { pin: "4321" } });
    expect(locked.status).toBe(423);
    expect(await locked.json()).toMatchObject({ kode: "terkunci" });
  });

  it("perangkat kasir tidak boleh ke rute pemilik", async () => {
    const k = await kasirSession();
    const res = await call("/api/owner/kasir", { cookie: k.kasirCookie });
    expect(res.status).toBe(403);
  });

  it("PIN kasir tidak boleh dobel", async () => {
    const o = await ownerSession();
    await call("/api/owner/kasir", { cookie: o.cookie, body: { nama: "A", pin: "1111" } });
    const dup = await call("/api/owner/kasir", { cookie: o.cookie, body: { nama: "B", pin: "1111" } });
    expect(dup.status).toBe(409);
  });

  it("perangkat yang dicabut ditolak", async () => {
    const k = await kasirSession();
    const list = (await (await call("/api/owner/perangkat", { cookie: k.cookie })).json()) as {
      perangkat: { id: string; role: string }[];
    };
    const kasirDev = list.perangkat.find((d) => d.role === "kasir")!;
    const cabut = await call(`/api/owner/perangkat/${kasirDev.id}/cabut`, { cookie: k.cookie, body: {} });
    expect(cabut.status).toBe(200);
    expect((await call("/api/auth/me", { cookie: k.kasirCookie })).status).toBe(401);
  });

  it("token tidak pernah disimpan polos", async () => {
    const k = await kasirSession();
    const token = k.kasirCookie.split("=")[1];
    const row = await env.DB.prepare("SELECT COUNT(*) AS n FROM devices WHERE token_hash = ?1").bind(token).first<{ n: number }>();
    expect(row?.n).toBe(0);
  });

  it("PIN kasir di perangkat pemilik dan PIN pemilik di perangkat kasir ditolak", async () => {
    const o = await ownerSession();
    await call("/api/owner/kasir", { cookie: o.cookie, body: { nama: "Dimas", pin: "4321" } });
    await call("/api/auth/unlock", { cookie: o.cookie, body: { pin: "999999" } });
    const r1 = await call("/api/auth/unlock", { cookie: o.cookie, body: { pin: "4321" } });
    expect(r1.status).toBe(401);
    expect(await r1.json()).toMatchObject({ kode: "pin_salah" });
    expect((await call("/api/owner/kasir", { cookie: o.cookie, body: { nama: "Z", pin: "5555" } })).status).toBe(401);

    expect((await call("/api/auth/unlock", { cookie: o.cookie, body: { pin: "123456" } })).status).toBe(200);
    const link = (await (await call("/api/owner/link-kasir", { cookie: o.cookie, body: {} })).json()) as { url: string };
    const kc = cookieOf(await call("/api/auth/kasir", { body: { token: link.url.split("/pasang/")[1] } }));
    const r2 = await call("/api/auth/unlock", { cookie: kc, body: { pin: "123456" } });
    expect(r2.status).toBe(401);
    expect(await r2.json()).toMatchObject({ kode: "pin_salah" });
  });

  it("link pasang yang sama tidak bisa dipakai dua perangkat paralel", async () => {
    const o = await ownerSession();
    const link = (await (await call("/api/owner/link-kasir", { cookie: o.cookie, body: {} })).json()) as { url: string };
    const token = link.url.split("/pasang/")[1];
    const rs = await Promise.all([1, 2].map(() => call("/api/auth/kasir", { body: { token } })));
    expect(rs.map((r) => r.status).sort()).toEqual([200, 401]);
  });

  it("PIN salah paralel tetap menghitung dan mengunci", async () => {
    const o = await ownerSession();
    await call("/api/owner/kasir", { cookie: o.cookie, body: { nama: "Dimas", pin: "4321" } });
    const link = (await (await call("/api/owner/link-kasir", { cookie: o.cookie, body: {} })).json()) as { url: string };
    const kc = cookieOf(await call("/api/auth/kasir", { body: { token: link.url.split("/pasang/")[1] } }));
    await Promise.all(Array.from({ length: 6 }, () => call("/api/auth/unlock", { cookie: kc, body: { pin: "0000" } })));
    const res = await call("/api/auth/unlock", { cookie: kc, body: { pin: "4321" } });
    expect(res.status).toBe(423);
    expect(await res.json()).toMatchObject({ kode: "terkunci" });
  });
});
