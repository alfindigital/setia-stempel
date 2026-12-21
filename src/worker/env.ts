import type { DeviceRow, MerchantRow } from "./types";

export type Env = {
  DB: D1Database;
  ASSETS: Fetcher;
  ADMIN_TOKEN: string;
  PIN_PEPPER: string;
  PUBLIC_ORIGIN: string;
  /** Batas laju form daftar mandiri per IP (Workers Rate Limiting). Opsional supaya Worker tetap jalan tanpa binding. */
  DAFTAR_LIMIT?: RateLimit;
};

export type AppVars = {
  device: DeviceRow;
  merchant: MerchantRow;
  staffId: string;
};

export type AppEnv = { Bindings: Env; Variables: AppVars };
