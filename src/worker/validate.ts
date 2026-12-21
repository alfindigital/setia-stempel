import { normalizePhone } from "../lib/phone";
import type { JenisUsaha } from "./types";

export type MerchantFields = {
  nama: string;
  jenis_usaha: JenisUsaha;
  logo_url: string | null;
  warna: string;
  wa_usaha: string | null;
  maps_url: string | null;
  target_stempel: number;
  hadiah: string;
  jeda_menit: number;
};

export type NewMerchant = MerchantFields & { slug: string; pemilik: { nama: string; pin: string } };

type Result<T> = { ok: true; value: T } | { ok: false; pesan: string };

const JENIS_USAHA: JenisUsaha[] = ["kopi", "cukur", "laundry", "umum"];

function text(v: unknown, min: number, max: number): string | undefined {
  if (typeof v !== "string") return undefined;
  const t = v.trim();
  return t.length >= min && t.length <= max ? t : undefined;
}

function int(v: unknown, min: number, max: number): number | undefined {
  return typeof v === "number" && Number.isInteger(v) && v >= min && v <= max ? v : undefined;
}

function httpsUrl(v: unknown): string | null | undefined {
  if (v === null || v === "") return null;
  if (typeof v !== "string") return undefined;
  try {
    const u = new URL(v);
    return u.protocol === "https:" ? u.toString() : undefined;
  } catch {
    return undefined;
  }
}

const RULES: { [K in keyof MerchantFields]: (v: unknown) => MerchantFields[K] | undefined } = {
  nama: (v) => text(v, 1, 60),
  jenis_usaha: (v) => (JENIS_USAHA.includes(v as JenisUsaha) ? (v as JenisUsaha) : undefined),
  logo_url: (v) => httpsUrl(v),
  warna: (v) => (typeof v === "string" && /^#[0-9a-fA-F]{6}$/.test(v) ? v : undefined),
  wa_usaha: (v) => (v === null || v === "" ? null : typeof v === "string" ? (normalizePhone(v) ?? undefined) : undefined),
  maps_url: (v) => httpsUrl(v),
  target_stempel: (v) => int(v, 3, 30),
  hadiah: (v) => text(v, 1, 60),
  jeda_menit: (v) => int(v, 0, 1440),
};

const LABEL: Record<keyof MerchantFields, string> = {
  nama: "Nama usaha wajib 1-60 huruf",
  jenis_usaha: "Jenis usaha harus kopi, cukur, laundry, atau umum",
  logo_url: "Logo harus link https",
  warna: "Warna harus format #RRGGBB",
  wa_usaha: "Nomor WA usaha tidak valid",
  maps_url: "Link Maps harus https",
  target_stempel: "Target stempel harus 3-30",
  hadiah: "Hadiah wajib 1-60 huruf",
  jeda_menit: "Jeda harus 0-1440 menit",
};

const KEYS = Object.keys(RULES) as (keyof MerchantFields)[];

export function parseMerchantPatch(b: Record<string, unknown>): Result<Partial<MerchantFields>> {
  const out: Record<string, unknown> = {};
  for (const k of KEYS) {
    if (!(k in b)) continue;
    const v = RULES[k](b[k]);
    if (v === undefined) return { ok: false, pesan: LABEL[k] };
    out[k] = v;
  }
  if (Object.keys(out).length === 0) return { ok: false, pesan: "Tidak ada perubahan" };
  return { ok: true, value: out as Partial<MerchantFields> };
}

export function parseNewMerchant(b: Record<string, unknown>): Result<NewMerchant> {
  const merged: Record<string, unknown> = {
    jenis_usaha: "umum",
    warna: "#0F766E",
    logo_url: null,
    wa_usaha: null,
    maps_url: null,
    target_stempel: 10,
    jeda_menit: 60,
    ...b,
  };
  const fields: Record<string, unknown> = {};
  for (const k of KEYS) {
    const v = RULES[k](merged[k]);
    if (v === undefined) return { ok: false, pesan: LABEL[k] };
    fields[k] = v;
  }
  if (typeof b.slug !== "string" || !/^[a-z0-9-]{3,40}$/.test(b.slug)) {
    return { ok: false, pesan: "Slug 3-40 karakter: huruf kecil, angka, atau tanda -" };
  }
  const p = (b.pemilik ?? {}) as Record<string, unknown>;
  const pNama = text(p.nama, 1, 40);
  if (!pNama) return { ok: false, pesan: "Nama pemilik wajib 1-40 huruf" };
  if (typeof p.pin !== "string" || !/^\d{6}$/.test(p.pin)) return { ok: false, pesan: "PIN pemilik harus 6 angka" };
  return {
    ok: true,
    value: { ...(fields as MerchantFields), slug: b.slug, pemilik: { nama: pNama, pin: p.pin } },
  };
}
