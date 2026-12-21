CREATE TABLE merchants (
  id TEXT PRIMARY KEY,
  nama TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  jenis_usaha TEXT NOT NULL DEFAULT 'umum' CHECK (jenis_usaha IN ('kopi','cukur','laundry','umum')),
  logo_url TEXT,
  warna TEXT NOT NULL DEFAULT '#0F766E',
  wa_usaha TEXT,
  maps_url TEXT,
  target_stempel INTEGER NOT NULL DEFAULT 10 CHECK (target_stempel BETWEEN 3 AND 30),
  hadiah TEXT NOT NULL,
  jeda_menit INTEGER NOT NULL DEFAULT 60 CHECK (jeda_menit BETWEEN 0 AND 1440),
  created_at INTEGER NOT NULL
);

CREATE TABLE staff (
  id TEXT PRIMARY KEY,
  merchant_id TEXT NOT NULL REFERENCES merchants(id),
  nama TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('pemilik','kasir')),
  pin_salt TEXT NOT NULL,
  pin_hash TEXT NOT NULL,
  aktif INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL
);
CREATE INDEX staff_merchant ON staff(merchant_id);

CREATE TABLE devices (
  id TEXT PRIMARY KEY,
  merchant_id TEXT NOT NULL REFERENCES merchants(id),
  role TEXT NOT NULL CHECK (role IN ('pemilik','kasir')),
  label TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  unlocked_staff_id TEXT,
  unlocked_until INTEGER,
  fail_count INTEGER NOT NULL DEFAULT 0,
  locked_until INTEGER,
  created_at INTEGER NOT NULL,
  revoked_at INTEGER
);

CREATE TABLE login_links (
  token_hash TEXT PRIMARY KEY,
  merchant_id TEXT NOT NULL REFERENCES merchants(id),
  kind TEXT NOT NULL CHECK (kind IN ('pemilik','kasir')),
  staff_id TEXT,
  expires_at INTEGER NOT NULL,
  used_at INTEGER,
  fail_count INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);

CREATE TABLE customers (
  id TEXT PRIMARY KEY,
  merchant_id TEXT NOT NULL REFERENCES merchants(id),
  phone_e164 TEXT NOT NULL,
  nama TEXT,
  card_code TEXT NOT NULL UNIQUE,
  opt_out INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'aktif' CHECK (status IN ('aktif','menunggu')),
  created_at INTEGER NOT NULL,
  UNIQUE (merchant_id, phone_e164)
);

CREATE TABLE stamps (
  id TEXT PRIMARY KEY,
  merchant_id TEXT NOT NULL REFERENCES merchants(id),
  customer_id TEXT NOT NULL REFERENCES customers(id),
  staff_id TEXT NOT NULL,
  device_id TEXT NOT NULL,
  cycle_no INTEGER NOT NULL,
  idem_key TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  UNIQUE (merchant_id, idem_key)
);
CREATE INDEX stamps_customer ON stamps(customer_id, cycle_no);
CREATE INDEX stamps_merchant_time ON stamps(merchant_id, created_at);

CREATE TABLE redemptions (
  id TEXT PRIMARY KEY,
  merchant_id TEXT NOT NULL REFERENCES merchants(id),
  customer_id TEXT NOT NULL REFERENCES customers(id),
  staff_id TEXT NOT NULL,
  cycle_no INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  UNIQUE (customer_id, cycle_no)
);

CREATE TABLE wa_nudges (
  id TEXT PRIMARY KEY,
  merchant_id TEXT NOT NULL REFERENCES merchants(id),
  customer_id TEXT NOT NULL REFERENCES customers(id),
  staff_id TEXT NOT NULL,
  jenis TEXT NOT NULL CHECK (jenis IN ('kartu_baru','hampir_penuh','ajakan_balik','hadiah_siap')),
  created_at INTEGER NOT NULL
);
CREATE INDEX wa_nudges_customer ON wa_nudges(customer_id, jenis, created_at);

CREATE TABLE templates (
  merchant_id TEXT NOT NULL REFERENCES merchants(id),
  jenis TEXT NOT NULL CHECK (jenis IN ('kartu_baru','hampir_penuh','ajakan_balik','hadiah_siap')),
  teks TEXT NOT NULL,
  PRIMARY KEY (merchant_id, jenis)
);
