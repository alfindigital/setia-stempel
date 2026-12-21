import { Hono } from "hono";
import { normalizePhone } from "../../lib/phone";
import { canNudge, checkStamp } from "../../lib/rules";
import { JENIS, renderTemplate, waUrl, type Jenis } from "../../lib/templates";
import { requireDevice, requireUnlocked } from "../auth";
import type { AppEnv } from "../env";
import { fail, readJson } from "../http";
import {
  findStampByIdem,
  getCustomer,
  getCustomerByCode,
  getCustomerByPhone,
  getTemplate,
  insertNudge,
  insertRedemption,
  insertStampIfAllowed,
  isUnique,
  lastNudgeAt,
  newCustomerRow,
  pendingView,
  prepareApprovalStamp,
  prepareApprove,
  prepareCustomerInsert,
  prepareFirstStamp,
  stampStats,
  toView,
} from "../repo/customers";
import type { CustomerRow } from "../types";

export const kasir = new Hono<AppEnv>();
kasir.use("*", requireDevice("kasir", "pemilik"));

const HP_SALAH = "Nomor HP tidak valid. Contoh: 0812 3456 7890";
const PENDING_WINDOW_MS = 86_400_000;
const IDEM_DIPAKAI = "Permintaan ini sudah dipakai untuk pelanggan lain. Coba lagi.";

function idemOf(b: Record<string, unknown>): string | null {
  return typeof b.idem_key === "string" && b.idem_key.length >= 8 && b.idem_key.length <= 80 ? b.idem_key : null;
}

kasir.get("/cari", async (c) => {
  const hp = normalizePhone(c.req.query("hp") ?? "");
  if (!hp) return fail(c, 400, "hp_tidak_valid", HP_SALAH);
  const m = c.get("merchant");
  const cu = await getCustomerByPhone(c.env.DB, m.id, hp);
  return c.json({ customer: cu ? await toView(c.env.DB, c.env.PUBLIC_ORIGIN, m, cu) : null });
});

kasir.get("/kartu/:code", async (c) => {
  const m = c.get("merchant");
  const cu = await getCustomerByCode(c.env.DB, c.req.param("code"));
  if (!cu || cu.merchant_id !== m.id) return fail(c, 404, "kartu_tidak_ditemukan", "Kartu ini bukan milik usaha ini");
  return c.json({ customer: await toView(c.env.DB, c.env.PUBLIC_ORIGIN, m, cu) });
});

kasir.get("/menunggu", async (c) => {
  const m = c.get("merchant");
  const rows = await c.env.DB.prepare(
    "SELECT * FROM customers WHERE merchant_id = ?1 AND status = 'menunggu' AND created_at > ?2 ORDER BY created_at DESC LIMIT 50",
  )
    .bind(m.id, Date.now() - PENDING_WINDOW_MS)
    .all<CustomerRow>();
  const customers = rows.results.map((cu) => pendingView(c.env.PUBLIC_ORIGIN, m, cu));
  return c.json({ customers });
});

kasir.post("/daftar", requireUnlocked, async (c) => {
  const b = await readJson(c);
  const m = c.get("merchant");
  const idem = idemOf(b);
  if (!idem) return fail(c, 400, "input_tidak_valid", "idem_key wajib");
  const hp = normalizePhone(typeof b.hp === "string" ? b.hp : "");
  if (!hp) return fail(c, 400, "hp_tidak_valid", HP_SALAH);

  // Replay idem_key hanya sah bila cocok dengan permintaan (nomor yang sama).
  const replay = async () => {
    const dup = await findStampByIdem(c.env.DB, m.id, idem);
    if (!dup) return null;
    const cu = await getCustomer(c.env.DB, m.id, dup.customer_id);
    if (cu && cu.phone_e164 === hp) return c.json({ customer: await toView(c.env.DB, c.env.PUBLIC_ORIGIN, m, cu) }, 201);
    return fail(c, 409, "idem_dipakai", IDEM_DIPAKAI);
  };
  const early = await replay();
  if (early) return early;

  const sudahTerdaftar = async (cu: CustomerRow) =>
    fail(c, 409, "sudah_terdaftar", "Nomor ini sudah terdaftar", {
      customer: await toView(c.env.DB, c.env.PUBLIC_ORIGIN, m, cu),
    });

  const existing = await getCustomerByPhone(c.env.DB, m.id, hp);
  if (existing) return sudahTerdaftar(existing);

  const nama = typeof b.nama === "string" && b.nama.trim() ? b.nama.trim().slice(0, 60) : null;
  const row = newCustomerRow(m.id, hp, nama, "aktif");
  try {
    await c.env.DB.batch([
      prepareCustomerInsert(c.env.DB, row),
      prepareFirstStamp(c.env.DB, {
        merchantId: m.id,
        customerId: row.id,
        staffId: c.get("staffId"),
        deviceId: c.get("device").id,
        cycle: 1,
        idemKey: idem,
        at: Date.now(),
      }),
    ]);
  } catch (e) {
    if (!isUnique(e)) throw e;
    const again = await replay();
    if (again) return again;
    const ex = await getCustomerByPhone(c.env.DB, m.id, hp);
    if (!ex) throw e;
    return sudahTerdaftar(ex);
  }
  return c.json({ customer: await toView(c.env.DB, c.env.PUBLIC_ORIGIN, m, row) }, 201);
});

kasir.post("/setujui", requireUnlocked, async (c) => {
  const b = await readJson(c);
  const m = c.get("merchant");
  const idem = idemOf(b);
  if (!idem) return fail(c, 400, "input_tidak_valid", "idem_key wajib");
  const cu = await getCustomer(c.env.DB, m.id, typeof b.customer_id === "string" ? b.customer_id : "");
  if (!cu) return fail(c, 404, "tidak_ditemukan", "Pelanggan tidak ditemukan");

  const replay = async () => {
    const dup = await findStampByIdem(c.env.DB, m.id, idem);
    if (!dup) return null;
    if (dup.customer_id !== cu.id) return fail(c, 409, "idem_dipakai", IDEM_DIPAKAI);
    const fresh = (await getCustomer(c.env.DB, m.id, cu.id)) ?? cu;
    return c.json({ customer: await toView(c.env.DB, c.env.PUBLIC_ORIGIN, m, fresh) });
  };
  const early = await replay();
  if (early) return early;
  if (cu.status === "aktif") return fail(c, 409, "sudah_aktif", "Kartu ini sudah aktif");

  try {
    const res = await c.env.DB.batch([
      prepareApprove(c.env.DB, m.id, cu.id),
      prepareApprovalStamp(c.env.DB, {
        merchantId: m.id,
        customerId: cu.id,
        staffId: c.get("staffId"),
        deviceId: c.get("device").id,
        cycle: 1,
        idemKey: idem,
        at: Date.now(),
      }),
    ]);
    if (res[0].meta.changes === 0) return fail(c, 409, "sudah_aktif", "Kartu ini sudah aktif");
  } catch (e) {
    if (!isUnique(e)) throw e;
    const again = await replay();
    if (again) return again;
    throw e;
  }
  const fresh = (await getCustomer(c.env.DB, m.id, cu.id)) ?? cu;
  return c.json({ customer: await toView(c.env.DB, c.env.PUBLIC_ORIGIN, m, fresh) });
});

kasir.post("/stempel", requireUnlocked, async (c) => {
  const b = await readJson(c);
  const m = c.get("merchant");
  const idem = idemOf(b);
  if (!idem) return fail(c, 400, "input_tidak_valid", "idem_key wajib");
  const customerId = typeof b.customer_id === "string" ? b.customer_id : "";

  const replay = async () => {
    const dup = await findStampByIdem(c.env.DB, m.id, idem);
    if (!dup) return null;
    if (dup.customer_id !== customerId) return fail(c, 409, "idem_dipakai", IDEM_DIPAKAI);
    const cu = await getCustomer(c.env.DB, m.id, dup.customer_id);
    if (!cu) return fail(c, 404, "tidak_ditemukan", "Pelanggan tidak ditemukan");
    return c.json({ customer: await toView(c.env.DB, c.env.PUBLIC_ORIGIN, m, cu), duplikat: true });
  };
  const early = await replay();
  if (early) return early;

  const cu = await getCustomer(c.env.DB, m.id, customerId);
  if (!cu) return fail(c, 404, "tidak_ditemukan", "Pelanggan tidak ditemukan");

  const evaluate = async (status: CustomerRow["status"], now: number) => {
    const s = await stampStats(c.env.DB, cu.id);
    const check = checkStamp({
      now,
      lastStampAt: s.lastStampAt,
      jedaMenit: m.jeda_menit,
      count: s.count,
      target: m.target_stempel,
      status,
    });
    return { s, check };
  };
  const reject = async (): Promise<Response> => {
    const fresh = (await getCustomer(c.env.DB, m.id, cu.id)) ?? cu;
    const { check } = await evaluate(fresh.status, Date.now());
    if (!check.ok) {
      if (check.reason === "jeda") {
        const menit = Math.ceil((check.retryAfterMs ?? 0) / 60_000);
        return fail(c, 409, "jeda", `Pelanggan ini baru dapat stempel. Coba lagi ${menit} menit lagi.`, {
          retryAfterMs: check.retryAfterMs,
        });
      }
      if (check.reason === "hadiah_siap") return fail(c, 409, "hadiah_siap", "Stempel sudah penuh. Tukar hadiah dulu.");
      return fail(c, 409, "menunggu", "Kartu belum disetujui. Tekan Setujui dulu.");
    }
    return fail(c, 409, "jeda", "Pelanggan ini baru dapat stempel. Coba lagi sebentar lagi.", { retryAfterMs: 1000 });
  };

  const now = Date.now();
  const { s, check } = await evaluate(cu.status, now);
  if (!check.ok) return reject();

  const r = await insertStampIfAllowed(c.env.DB, {
    merchantId: m.id,
    customerId: cu.id,
    staffId: c.get("staffId"),
    deviceId: c.get("device").id,
    cycle: s.cycle,
    idemKey: idem,
    at: now,
    target: m.target_stempel,
    jedaMenit: m.jeda_menit,
  });
  if (r === "duplikat") return (await replay()) ?? fail(c, 409, "idem_dipakai", IDEM_DIPAKAI);
  if (r === "ditolak") return reject();
  return c.json({ customer: await toView(c.env.DB, c.env.PUBLIC_ORIGIN, m, cu), duplikat: false });
});

kasir.post("/tukar", requireUnlocked, async (c) => {
  const b = await readJson(c);
  const m = c.get("merchant");
  const cu = await getCustomer(c.env.DB, m.id, typeof b.customer_id === "string" ? b.customer_id : "");
  if (!cu) return fail(c, 404, "tidak_ditemukan", "Pelanggan tidak ditemukan");
  const s = await stampStats(c.env.DB, cu.id);
  if (s.count < m.target_stempel) return fail(c, 409, "belum_penuh", "Stempel belum penuh");
  await insertRedemption(c.env.DB, {
    merchantId: m.id,
    customerId: cu.id,
    staffId: c.get("staffId"),
    cycle: s.cycle,
    at: Date.now(),
  });
  return c.json({ customer: await toView(c.env.DB, c.env.PUBLIC_ORIGIN, m, cu) });
});

kasir.post("/kabari", requireUnlocked, async (c) => {
  const b = await readJson(c);
  const m = c.get("merchant");
  const jenis = b.jenis as Jenis;
  if (!JENIS.includes(jenis)) return fail(c, 400, "input_tidak_valid", "Jenis pesan tidak dikenal");
  const cu = await getCustomer(c.env.DB, m.id, typeof b.customer_id === "string" ? b.customer_id : "");
  if (!cu) return fail(c, 404, "tidak_ditemukan", "Pelanggan tidak ditemukan");
  if (cu.opt_out === 1 && (jenis === "ajakan_balik" || jenis === "hampir_penuh")) {
    return fail(c, 409, "opt_out", "Pelanggan ini minta tidak dikabari");
  }
  const now = Date.now();
  if (!canNudge(jenis, await lastNudgeAt(c.env.DB, cu.id, jenis), now)) {
    return fail(c, 409, "terlalu_sering", "Ajakan balik maksimal sekali per 14 hari untuk tiap pelanggan");
  }
  const v = await toView(c.env.DB, c.env.PUBLIC_ORIGIN, m, cu);
  const teks = renderTemplate(await getTemplate(c.env.DB, m.id, jenis), {
    nama: cu.nama,
    usaha: m.nama,
    link: v.card_url,
    n: v.count,
    target: v.target,
    sisa: v.sisa,
    hadiah: m.hadiah,
  });
  await insertNudge(c.env.DB, { merchantId: m.id, customerId: cu.id, staffId: c.get("staffId"), jenis, at: now });
  return c.json({ url: waUrl(cu.phone_e164, teks) });
});
