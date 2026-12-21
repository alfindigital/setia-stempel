import { Hono } from "hono";
import { hashPin, isValidPin } from "../../lib/crypto";
import { buildLists, summarize, type ListCustomer, type ListItem, type StampRow } from "../../lib/metrics";
import { maskPhone } from "../../lib/phone";
import { canNudge } from "../../lib/rules";
import { DEFAULT_TEMPLATES, JENIS, type Jenis } from "../../lib/templates";
import { requireDevice, requireUnlocked } from "../auth";
import type { AppEnv } from "../env";
import { fail, readJson } from "../http";
import { createLoginLink, createStaff, getMerchant, listStaff } from "../repo/team";
import { parseMerchantPatch } from "../validate";

const KASIR_LINK_TTL = 86_400_000;

export const owner = new Hono<AppEnv>();
owner.use("*", requireDevice("pemilik"));

owner.get("/kasir", async (c) => {
  const rows = await listStaff(c.env.DB, c.get("merchant").id, false);
  return c.json({ kasir: rows.map((s) => ({ id: s.id, nama: s.nama, role: s.role, aktif: s.aktif === 1 })) });
});

owner.post("/kasir", requireUnlocked, async (c) => {
  const b = await readJson(c);
  const nama = typeof b.nama === "string" ? b.nama.trim() : "";
  const pin = typeof b.pin === "string" ? b.pin : "";
  if (nama.length < 1 || nama.length > 40) return fail(c, 400, "input_tidak_valid", "Nama kasir wajib 1-40 huruf");
  if (!isValidPin(pin, 4)) return fail(c, 400, "input_tidak_valid", "PIN kasir harus 4 angka");
  const m = c.get("merchant");
  for (const s of await listStaff(c.env.DB, m.id, true)) {
    if ((await hashPin(c.env.PIN_PEPPER, s.pin_salt, pin)) === s.pin_hash) {
      return fail(c, 409, "pin_dipakai", "PIN ini sudah dipakai orang lain, pilih PIN lain");
    }
  }
  const s = await createStaff(c.env.DB, c.env.PIN_PEPPER, m.id, nama, "kasir", pin);
  return c.json({ id: s.id }, 201);
});

owner.post("/kasir/:id/nonaktif", requireUnlocked, async (c) => {
  const r = await c.env.DB.prepare("UPDATE staff SET aktif = 0 WHERE id = ?1 AND merchant_id = ?2 AND role = 'kasir'")
    .bind(c.req.param("id"), c.get("merchant").id)
    .run();
  if (r.meta.changes === 0) return fail(c, 404, "tidak_ditemukan", "Kasir tidak ditemukan");
  return c.json({ ok: true });
});

owner.post("/link-kasir", requireUnlocked, async (c) => {
  const token = await createLoginLink(c.env.DB, c.get("merchant").id, "kasir", null, KASIR_LINK_TTL);
  return c.json({ url: `${c.env.PUBLIC_ORIGIN}/pasang/${token}`, berlakuSampai: Date.now() + KASIR_LINK_TTL });
});

owner.get("/perangkat", async (c) => {
  const rows = await c.env.DB.prepare(
    "SELECT id, role, label, created_at, revoked_at FROM devices WHERE merchant_id = ?1 ORDER BY created_at DESC",
  )
    .bind(c.get("merchant").id)
    .all<{ id: string }>();
  const mine = c.get("device").id;
  return c.json({ perangkat: rows.results.map((r) => ({ ...r, ini: r.id === mine })) });
});

owner.post("/perangkat/:id/cabut", requireUnlocked, async (c) => {
  if (c.req.param("id") === c.get("device").id) {
    return fail(c, 409, "perangkat_sendiri", "Tidak bisa mencabut HP yang sedang dipakai");
  }
  const r = await c.env.DB.prepare(
    "UPDATE devices SET revoked_at = ?3 WHERE id = ?1 AND merchant_id = ?2 AND revoked_at IS NULL",
  )
    .bind(c.req.param("id"), c.get("merchant").id, Date.now())
    .run();
  if (r.meta.changes === 0) return fail(c, 404, "tidak_ditemukan", "Perangkat tidak ditemukan");
  return c.json({ ok: true });
});

owner.get("/ringkasan", async (c) => {
  const m = c.get("merchant");
  const db = c.env.DB;
  const stamps = (await db.prepare("SELECT customer_id, created_at FROM stamps WHERE merchant_id = ?1").bind(m.id).all<StampRow>())
    .results;
  const members =
    (await db.prepare("SELECT COUNT(*) AS n FROM customers WHERE merchant_id = ?1 AND status = 'aktif'").bind(m.id).first<{ n: number }>())
      ?.n ?? 0;
  const reds =
    (await db.prepare("SELECT COUNT(*) AS n FROM redemptions WHERE merchant_id = ?1").bind(m.id).first<{ n: number }>())?.n ?? 0;
  return c.json(summarize(stamps, members, reds, Date.now()));
});

owner.get("/log", async (c) => {
  const rows = await c.env.DB.prepare(
    `SELECT jenis, waktu, kasir, nama, phone_e164 FROM (
       SELECT 'stempel' AS jenis, s.created_at AS waktu, st.nama AS kasir, cu.nama AS nama, cu.phone_e164 AS phone_e164
       FROM stamps s
       LEFT JOIN staff st ON st.id = s.staff_id AND st.merchant_id = s.merchant_id
       LEFT JOIN customers cu ON cu.id = s.customer_id AND cu.merchant_id = s.merchant_id
       WHERE s.merchant_id = ?1
       UNION ALL
       SELECT 'tukar' AS jenis, r.created_at AS waktu, st.nama AS kasir, cu.nama AS nama, cu.phone_e164 AS phone_e164
       FROM redemptions r
       LEFT JOIN staff st ON st.id = r.staff_id AND st.merchant_id = r.merchant_id
       LEFT JOIN customers cu ON cu.id = r.customer_id AND cu.merchant_id = r.merchant_id
       WHERE r.merchant_id = ?1
     ) ORDER BY waktu DESC LIMIT 50`,
  )
    .bind(c.get("merchant").id)
    .all<{ jenis: "stempel" | "tukar"; waktu: number; kasir: string | null; nama: string | null; phone_e164: string | null }>();
  return c.json({
    log: rows.results.map((r) => ({
      jenis: r.jenis,
      waktu: r.waktu,
      kasir: r.kasir ?? "—",
      pelanggan: r.nama || (r.phone_e164 ? maskPhone(r.phone_e164) : "—"),
    })),
  });
});

owner.get("/daftar", async (c) => {
  const m = c.get("merchant");
  const db = c.env.DB;
  const now = Date.now();
  const customers = (
    await db
      .prepare("SELECT id, nama, phone_e164, opt_out FROM customers WHERE merchant_id = ?1 AND status = 'aktif'")
      .bind(m.id)
      .all<{ id: string; nama: string | null; phone_e164: string; opt_out: number }>()
  ).results;
  const stamps = (
    await db
      .prepare("SELECT customer_id, created_at, cycle_no FROM stamps WHERE merchant_id = ?1")
      .bind(m.id)
      .all<{ customer_id: string; created_at: number; cycle_no: number }>()
  ).results;
  const reds = (
    await db
      .prepare("SELECT customer_id, COUNT(*) AS n FROM redemptions WHERE merchant_id = ?1 GROUP BY customer_id")
      .bind(m.id)
      .all<{ customer_id: string; n: number }>()
  ).results;
  const nudges = (
    await db
      .prepare(
        "SELECT customer_id, MAX(created_at) AS t FROM wa_nudges WHERE merchant_id = ?1 AND jenis = 'ajakan_balik' GROUP BY customer_id",
      )
      .bind(m.id)
      .all<{ customer_id: string; t: number }>()
  ).results;

  const redMap = new Map(reds.map((r) => [r.customer_id, r.n]));
  const nudgeMap = new Map(nudges.map((r) => [r.customer_id, r.t]));
  const byCustomer = new Map<string, { customer_id: string; created_at: number; cycle_no: number }[]>();
  for (const s of stamps) {
    const arr = byCustomer.get(s.customer_id) ?? [];
    arr.push(s);
    byCustomer.set(s.customer_id, arr);
  }
  const list: ListCustomer[] = customers.map((cu) => {
    const mine = byCustomer.get(cu.id) ?? [];
    const cycle = (redMap.get(cu.id) ?? 0) + 1;
    return {
      ...cu,
      count: mine.filter((s) => s.cycle_no === cycle).length,
      target: m.target_stempel,
      stampTimes: mine.map((s) => s.created_at),
    };
  });
  const lists = buildLists(list, now);
  const out = (it: ListItem) => ({
    id: it.id,
    nama: it.nama,
    phone_masked: maskPhone(it.phone_e164),
    count: it.count,
    target: it.target,
    sisa: it.sisa,
    daysSince: it.daysSince,
  });
  return c.json({
    menghilang: lists.menghilang.map((it) => ({ ...out(it), nudgeOk: canNudge("ajakan_balik", nudgeMap.get(it.id) ?? null, now) })),
    hampirPenuh: lists.hampirPenuh.map(out),
  });
});

owner.patch("/usaha", requireUnlocked, async (c) => {
  const parsed = parseMerchantPatch(await readJson(c));
  if (!parsed.ok) return fail(c, 400, "input_tidak_valid", parsed.pesan);
  const m = c.get("merchant");
  const keys = Object.keys(parsed.value) as (keyof typeof parsed.value)[];
  const sets = keys.map((k, i) => `${k} = ?${i + 2}`).join(", ");
  await c.env.DB.prepare(`UPDATE merchants SET ${sets} WHERE id = ?1`)
    .bind(m.id, ...keys.map((k) => parsed.value[k] ?? null))
    .run();
  return c.json({ merchant: await getMerchant(c.env.DB, m.id) });
});

owner.get("/template", async (c) => {
  const rows = (
    await c.env.DB.prepare("SELECT jenis, teks FROM templates WHERE merchant_id = ?1")
      .bind(c.get("merchant").id)
      .all<{ jenis: Jenis; teks: string }>()
  ).results;
  const map = new Map(rows.map((r) => [r.jenis, r.teks]));
  return c.json({
    template: JENIS.map((j) => ({ jenis: j, teks: map.get(j) ?? DEFAULT_TEMPLATES[j], bawaan: !map.has(j) })),
  });
});

owner.put("/template", requireUnlocked, async (c) => {
  const b = await readJson(c);
  const jenis = b.jenis as Jenis;
  if (!JENIS.includes(jenis)) return fail(c, 400, "input_tidak_valid", "Jenis pesan tidak dikenal");
  const teks = typeof b.teks === "string" ? b.teks.trim() : null;
  if (teks === null || teks.length > 1000) return fail(c, 400, "input_tidak_valid", "Teks maksimal 1000 huruf");
  const id = c.get("merchant").id;
  if (teks === "") {
    await c.env.DB.prepare("DELETE FROM templates WHERE merchant_id = ?1 AND jenis = ?2").bind(id, jenis).run();
  } else {
    await c.env.DB.prepare(
      "INSERT INTO templates (merchant_id, jenis, teks) VALUES (?1, ?2, ?3) ON CONFLICT (merchant_id, jenis) DO UPDATE SET teks = excluded.teks",
    )
      .bind(id, jenis, teks)
      .run();
  }
  return c.json({ ok: true });
});
