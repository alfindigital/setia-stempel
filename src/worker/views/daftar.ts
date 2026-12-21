import type { MerchantRow } from "../types";
import { esc, page } from "./html";

export function renderDaftar(o: {
  merchant: MerchantRow;
  error?: string;
  sudahTerdaftar?: boolean;
  values?: { nama: string; hp: string };
}): string {
  const m = o.merchant;
  const top = `<header class="top"><div class="in"><div><h1>${esc(m.nama)}</h1><p>Kumpulkan ${m.target_stempel} stempel, dapat ${esc(m.hadiah)}</p></div></div></header>`;
  if (o.sudahTerdaftar) {
    return page({
      title: `Daftar ${m.nama}`,
      color: m.warna,
      body: `${top}<main class="wrap"><section class="card"><p class="big">Nomor ini sudah terdaftar</p><p class="muted">Minta kasir kirim ulang kartumu lewat WA.</p></section></main>`,
    });
  }
  const err = o.error ? `<p class="err" role="alert">${esc(o.error)}</p>` : "";
  return page({
    title: `Daftar ${m.nama}`,
    color: m.warna,
    body: `${top}<main class="wrap"><form class="card" method="post">
<p class="big">Daftar kartu stempel</p>${err}
<label for="nama">Nama (boleh kosong)</label><input id="nama" name="nama" maxlength="60" autocomplete="name" value="${esc(o.values?.nama)}">
<label for="hp">Nomor HP (WhatsApp)</label><input id="hp" name="hp" inputmode="tel" autocomplete="tel" required placeholder="0812 3456 7890" value="${esc(o.values?.hp)}">
<button class="btn" type="submit">Daftar</button>
<p class="muted">Setelah daftar, tunjukkan kartumu ke kasir untuk diaktifkan.</p>
</form></main>`,
  });
}
