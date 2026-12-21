import { env } from "cloudflare:test";
import { app } from "../src/worker/index";

type CallInit = { method?: string; body?: unknown; cookie?: string; headers?: Record<string, string> };

export async function call(path: string, init: CallInit = {}): Promise<Response> {
  const headers: Record<string, string> = { ...(init.headers ?? {}) };
  if (init.body !== undefined) headers["content-type"] = "application/json";
  if (init.cookie) headers.cookie = init.cookie;
  return app.request(
    path,
    {
      method: init.method ?? (init.body !== undefined ? "POST" : "GET"),
      headers,
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    },
    env,
  );
}

export function cookieOf(res: Response): string {
  const sc = res.headers.get("set-cookie");
  if (!sc) throw new Error(`tidak ada cookie (status ${res.status})`);
  return sc.split(";")[0];
}

let seq = 0;
export async function seedMerchant(over: { jeda_menit?: number; target_stempel?: number } = {}) {
  seq++;
  const slug = `toko-${Date.now()}-${seq}`;
  const res = await call("/api/admin/merchants", {
    headers: { authorization: "Bearer test-admin-token" },
    body: {
      nama: "Kopi Senja",
      slug,
      jenis_usaha: "kopi",
      hadiah: "kopi gratis",
      target_stempel: over.target_stempel ?? 10,
      jeda_menit: over.jeda_menit ?? 0,
      pemilik: { nama: "Bu Rina", pin: "123456" },
    },
  });
  if (res.status !== 201) throw new Error(`seed gagal ${res.status} ${await res.text()}`);
  const j = (await res.json()) as { merchant_id: string; slug: string; login_url: string };
  return { ...j, loginToken: j.login_url.split("/masuk/")[1] };
}

export async function ownerSession(over: { jeda_menit?: number; target_stempel?: number } = {}) {
  const m = await seedMerchant(over);
  const res = await call("/api/auth/pemilik", { body: { token: m.loginToken, pin: "123456", label: "HP Bu Rina" } });
  return { ...m, cookie: cookieOf(res) };
}

export async function kasirSession(over: { jeda_menit?: number; target_stempel?: number } = {}) {
  const o = await ownerSession(over);
  const add = await call("/api/owner/kasir", { cookie: o.cookie, body: { nama: "Dimas", pin: "4321" } });
  if (add.status !== 201) throw new Error(`tambah kasir gagal ${add.status}`);
  const link = (await (await call("/api/owner/link-kasir", { cookie: o.cookie, body: {} })).json()) as { url: string };
  const res = await call("/api/auth/kasir", { body: { token: link.url.split("/pasang/")[1], label: "HP kasir" } });
  const kasirCookie = cookieOf(res);
  const un = await call("/api/auth/unlock", { cookie: kasirCookie, body: { pin: "4321" } });
  if (un.status !== 200) throw new Error(`unlock gagal ${un.status}`);
  return { ...o, kasirCookie };
}

export async function insertCustomer(merchantId: string, phone: string, nama: string | null = null): Promise<string> {
  const id = crypto.randomUUID();
  await env.DB.prepare(
    "INSERT INTO customers (id, merchant_id, phone_e164, nama, card_code, opt_out, status, created_at) VALUES (?1, ?2, ?3, ?4, ?5, 0, 'aktif', ?6)",
  )
    .bind(id, merchantId, phone, nama, crypto.randomUUID().replace(/-/g, ""), Date.now())
    .run();
  return id;
}

export async function insertStampAt(merchantId: string, customerId: string, at: number, cycle = 1): Promise<void> {
  await env.DB.prepare(
    "INSERT INTO stamps (id, merchant_id, customer_id, staff_id, device_id, cycle_no, idem_key, created_at) VALUES (?1, ?2, ?3, 'seed', 'seed', ?4, ?5, ?6)",
  )
    .bind(crypto.randomUUID(), merchantId, customerId, cycle, crypto.randomUUID(), at)
    .run();
}
