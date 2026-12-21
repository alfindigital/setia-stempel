export type Role = "pemilik" | "kasir";
export type Merchant = {
  id: string;
  nama: string;
  slug: string;
  jenis_usaha: "kopi" | "cukur" | "laundry" | "umum";
  logo_url: string | null;
  warna: string;
  wa_usaha: string | null;
  maps_url: string | null;
  target_stempel: number;
  hadiah: string;
  jeda_menit: number;
};
export type Me = { role: Role; merchant: Merchant; unlocked: boolean; staff: { id: string; nama: string; role: Role } | null };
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
export type Jenis = "kartu_baru" | "hampir_penuh" | "ajakan_balik" | "hadiah_siap";
export type Ringkasan = {
  repeat: { rate: number; repeaters: number; active: number };
  members: number;
  stampsToday: number;
  redemptions: number;
  weekly: { startDay: number; baru: number; balik: number }[];
};
export type OwnerListItem = {
  id: string;
  nama: string | null;
  phone_masked: string;
  count: number;
  target: number;
  sisa: number;
  daysSince: number;
  nudgeOk?: boolean;
};
export type LogItem = { jenis: "stempel" | "tukar"; waktu: number; kasir: string; pelanggan: string };
