export type Role = "pemilik" | "kasir";
export type JenisUsaha = "kopi" | "cukur" | "laundry" | "umum";

export type MerchantRow = {
  id: string;
  nama: string;
  slug: string;
  jenis_usaha: JenisUsaha;
  logo_url: string | null;
  warna: string;
  wa_usaha: string | null;
  maps_url: string | null;
  target_stempel: number;
  hadiah: string;
  jeda_menit: number;
  created_at: number;
};

export type StaffRow = {
  id: string;
  merchant_id: string;
  nama: string;
  role: Role;
  pin_salt: string;
  pin_hash: string;
  aktif: number;
  created_at: number;
};

export type DeviceRow = {
  id: string;
  merchant_id: string;
  role: Role;
  label: string;
  token_hash: string;
  unlocked_staff_id: string | null;
  unlocked_until: number | null;
  fail_count: number;
  locked_until: number | null;
  created_at: number;
  revoked_at: number | null;
};

export type CustomerRow = {
  id: string;
  merchant_id: string;
  phone_e164: string;
  nama: string | null;
  card_code: string;
  opt_out: number;
  status: "aktif" | "menunggu";
  created_at: number;
};

export type CustomerView = {
  id: string;
  nama: string | null;
  phone_masked: string;
  card_code: string;
  card_url: string;
  status: "aktif" | "menunggu";
  opt_out: boolean;
  count: number;
  target: number;
  sisa: number;
  rewardReady: boolean;
  lastStampAt: number | null;
};
