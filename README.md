# Setia (setia-stempel)

Kartu stempel digital untuk UMKM. Pelanggan tidak perlu mengunduh aplikasi: cukup pindai QR atau buka link di HP.
Kasir menambah stempel dari HP, pemilik melihat angka di dasbor. Berjalan di Cloudflare Workers + D1 (React + Hono).

Lisensi: MIT.

## Demo

https://setia.toolsbisnis.tech (diperiksa 21 Des 2026, menjawab HTTP 200). Ini instalasi milik pembuat; belum tentu ada usaha contoh di dalamnya.

Versi siap pakai yang sudah di-hosting tersedia, silakan hubungi lewat GitHub (profil alfindigital).

## Jalankan di komputer sendiri

Butuh Node.js dan npm.

1. `npm install`
2. Salin pengaturan: `cp .dev.vars.example .dev.vars`, lalu isi `ADMIN_TOKEN` dan `PIN_PEPPER` dengan teks acak panjang.
   `.dev.vars` rahasia dan tidak boleh masuk git.
3. `npm run dev` (build, migrasi database lokal, lalu `wrangler dev`), buka http://localhost:8787

## Tes

- `npm test`: tes logika server (Vitest di runtime Workers)
- `npm run typecheck`: cek tipe
- `npm run build`: build frontend
- `npm run e2e`: uji klik di browser (Playwright, layar 360 px)

## Setup sebelum deploy sendiri

`wrangler.jsonc` berisi nilai placeholder yang harus kamu ganti dengan milikmu:

- `database_id`: buat database dengan `npx wrangler d1 create setia-db`, lalu salin ID-nya ke sini.
- `ratelimits[0].namespace_id`: angka unik di akun Cloudflare kamu (placeholder `1001`).
- `routes[0].pattern` dan `vars.PUBLIC_ORIGIN`: ganti `setia.contoh.example` dengan domain kamu.
- Secret `ADMIN_TOKEN` dan `PIN_PEPPER`: isi lewat `npx wrangler secret put <NAMA>` (disarankan dari Git Bash; PowerShell bisa
  menambah karakter tak terlihat). Skrip bantu: `node scripts/secret-put.mjs <NAMA> < nilai`.
- Terapkan migrasi: `npx wrangler d1 migrations apply setia-db --remote`, lalu `npm run deploy` dan cek `/api/health`.

Jangan ubah `PIN_PEPPER` setelah ada PIN tersimpan, semua PIN langsung tidak valid. Migrasi hanya maju: perubahan skema = berkas
migrasi baru.

## Membuat usaha baru

1. Salin `contoh-usaha.json` jadi file baru, ubah nama, slug (huruf kecil dan strip), hadiah, target stempel, nama pemilik.
2. Jalankan:

   ```
   ADMIN_TOKEN=<token admin> PUBLIC_ORIGIN=http://localhost:8787 node scripts/buat-usaha.mjs usaha-baru.json
   ```

3. Skrip mencetak link masuk pemilik (sekali pakai, berlaku 7 hari), link pendaftaran untuk standee, dan PIN pemilik 6 angka
   acak (jika file tidak berisi `pin`). Berikan PIN dan link lewat jalur terpisah.

Pemilik kehilangan akses (ganti HP): `ADMIN_TOKEN=<token admin> PUBLIC_ORIGIN=<alamat> node scripts/link-pemilik.mjs <slug-usaha>`
membuat link masuk baru; PIN tetap sama.

## Keterbatasan

- Belum ada fitur ganti PIN pemilik; PIN yang terlupa harus ditangani lewat database.
- Belum ada fitur edit atau hapus pelanggan.
- Masuk memakai link sekali pakai + PIN dan cookie per perangkat, bukan akun email/password. Tidak ada login per pengguna.
- Pembuatan usaha dan tautan masuk dilakukan lewat skrip dengan `ADMIN_TOKEN`; belum ada panel admin berantarmuka.
- Pembatas form daftar per IP memakai Workers Rate Limiting yang sifatnya perkiraan; batas pasti hanya per usaha (maksimal 20
  pendaftar "menunggu" dalam 10 menit, dihitung di database).
- Aplikasi hanya jalan lewat HTTPS di produksi (cookie `__Host-`).
- Belum diuji di HP fisik; pengujian dilakukan di browser desktop dengan ukuran layar 360 px.
- Nama "Setia" masih sementara.

## Dokumen

- `docs/AUDIT-UI-2026-11.md`: hasil audit tampilan di layar 360 px
- `docs/screenshots/`: tangkapan layar kartu, kasir, dan dasbor (dibuat ulang oleh `npm run e2e`)
