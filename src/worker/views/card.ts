import qrcode from "qrcode-generator";
import type { CustomerView, JenisUsaha, MerchantRow } from "../types";
import { DEFAULT_COLOR, esc, page } from "./html";

const ICON: Record<JenisUsaha, string> = { kopi: "☕", cukur: "✂️", laundry: "👕", umum: "⭐" };

function qrSvg(text: string): string {
  const qr = qrcode(0, "M");
  qr.addData(text);
  qr.make();
  return qr.createSvgTag({ cellSize: 6, margin: 2, scalable: true });
}

export function renderCard(o: { merchant: MerchantRow; view: CustomerView; flash?: "stop" }): string {
  const m = o.merchant;
  const v = o.view;
  const icon = ICON[m.jenis_usaha];
  const slots = Array.from(
    { length: v.target },
    (_, i) => `<div class="slot${i < v.count ? " on" : ""}" aria-hidden="true">${i < v.count ? icon : ""}</div>`,
  ).join("");
  const headline =
    v.status === "menunggu"
      ? "Tunjukkan layar ini ke kasir untuk mengaktifkan kartu"
      : v.rewardReady
        ? `Hadiah siap! Tunjukkan ke kasir untuk ambil ${esc(m.hadiah)}`
        : `${v.sisa} lagi, dapat ${esc(m.hadiah)}`;
  const sapaan = v.nama ? `Halo, ${esc(v.nama)}` : "Halo";
  const logo = m.logo_url ? `<img src="${esc(m.logo_url)}" alt="">` : "";
  const waBtn = m.wa_usaha ? `<a class="btn alt" href="https://wa.me/${esc(m.wa_usaha.slice(1))}">Chat ${esc(m.nama)}</a>` : "";
  const mapsBtn = m.maps_url ? `<a class="btn alt" href="${esc(m.maps_url)}">Lihat lokasi</a>` : "";
  const optOut =
    v.opt_out || o.flash === "stop"
      ? `<p class="muted">Oke, kamu tidak akan dikabari lewat WA lagi. Kartu tetap bisa dipakai.</p>`
      : `<form method="post" action="/k/${esc(v.card_code)}/stop"><button class="linkbtn" type="submit">Jangan kabari aku lagi lewat WA</button></form>`;

  const body = `<header class="top"><div class="in">${logo}<div><h1>${esc(m.nama)}</h1><p>${sapaan}</p></div></div></header>
<main class="wrap">
<section class="card" aria-label="Kartu stempel">
<p class="big">${headline}</p>
<p class="muted">${v.count} dari ${v.target} stempel</p>
<div class="grid">${slots}</div>
</section>
<section class="card"><p class="muted" style="text-align:center;margin-top:0">Tunjukkan QR ini ke kasir</p><div class="qr">${qrSvg(v.card_url)}</div></section>
<section class="card">
<details><summary>Simpan kartu ke layar HP</summary><p class="muted">Android (Chrome): ketuk ⋮ lalu "Tambahkan ke layar utama".<br>iPhone (Safari): ketuk tombol Bagikan lalu "Tambah ke Layar Utama".</p></details>
${waBtn}${mapsBtn}
</section>
<p class="muted">Nomor HP kamu (${esc(v.phone_masked)}) hanya dipakai oleh ${esc(m.nama)} untuk program stempel ini.</p>
${optOut}
</main>`;
  return page({
    title: `Kartu ${m.nama}`,
    color: m.warna || DEFAULT_COLOR,
    body,
    head: `<link rel="manifest" href="/k/${esc(v.card_code)}/manifest.webmanifest">`,
  });
}

export function renderNotFound(): string {
  return page({
    title: "Kartu tidak ditemukan",
    color: DEFAULT_COLOR,
    body: `<main class="wrap"><section class="card"><p class="big">Kartu tidak ditemukan</p><p class="muted">Link-nya mungkin terpotong. Minta kasir kirim ulang kartumu lewat WA.</p></section></main>`,
  });
}
