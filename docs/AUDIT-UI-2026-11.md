# Audit UI SETIA, 5 Nov 2026

Metode: audit manual otomatis (skrip Playwright sementara, tidak di-commit) di 360x800 pada 14 layar/keadaan:
masuk pemilik, dasbor (Ringkasan, Pelanggan, Atur), pasang HP kasir, kasir (awal, daftar, kartu), standee,
daftar mandiri (form + selesai). Skill `impeccable` tidak tersedia, jadi kriteria diukur langsung:
kontras dihitung per teks (alfa dan latar berlapis), ukuran elemen interaktif lewat `getBoundingClientRect`,
scroll lewat `scrollWidth`, fokus lewat Tab dan `getComputedStyle`. Tangkapan layar: `docs/screenshots/{kartu,kasir,dasbor}-360.png`.

| Kriteria | Temuan | Perbaikan |
|---|---|---|
| Kontras >= 4.5:1 | Semua teks lolos, termasuk putih di atas `#0F766E` (5,47:1). Dua pembacaan rendah (2,49 dan 4,34) berasal dari tombol berstatus `disabled` (opacity 50%) atau sedang transisi; keadaan nonaktif dikecualikan WCAG. | Tidak perlu |
| Target sentuh >= 44 px (utama >= 48 px) | 0 elemen di bawah 44 px di semua layar; tombol utama `min-h-12` (48 px), tombol PIN `min-h-16`. | Tidak perlu |
| Tanpa scroll horizontal di 360 px | `scrollWidth` = 360 di semua layar. | Tidak perlu |
| Tanpa teks Inggris | "Dashboard" (label dasbor), "Member" (statistik), "Scan kartu pelanggan" (tombol kasir), "Scan pakai kamera HP" (standee). | "Dasbor", "Anggota", "Pindai kartu pelanggan", "Pindai pakai kamera HP". "Link" dibiarkan (kata serapan lazim, dipakai label yang diandalkan e2e: "Buat link HP kasir"). Nama merek (SETIA, WhatsApp, Google Maps) dikecualikan. |
| Fokus keyboard terlihat | Hanya cincin bawaan browser (`outline: auto` 1 px), tidak ada gaya fokus eksplisit; tipis dan bergantung browser. | Aturan global `:focus-visible` (garis 3 px `#1c1917` + cincin putih 5 px) di `src/web/index.css` dan CSS halaman server `src/worker/views/html.ts`. Terukur: 3 px solid di semua tombol dan input. |
| Lapisan PIN pemilik (Dasbor) | Berada di dalam kontainer `space-y-3`, sehingga ada margin 12 px di atasnya yang tidak tertutup. | `!mt-0 !mb-0` pada lapisan. |

Catatan: warna usaha (`warna`) bebas dipilih pemilik; kontras teks putih di atas warna selain bawaan tidak dijaga
aplikasi. Di luar cakupan MVP, layak jadi tugas lanjutan (pilih teks hitam/putih otomatis dari luminans).
