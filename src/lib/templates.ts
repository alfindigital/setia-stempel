export type Jenis = "kartu_baru" | "hampir_penuh" | "ajakan_balik" | "hadiah_siap";
export const JENIS: Jenis[] = ["kartu_baru", "hampir_penuh", "ajakan_balik", "hadiah_siap"];

export const DEFAULT_TEMPLATES: Record<Jenis, string> = {
  kartu_baru:
    "Halo {nama}! Makasih udah mampir ke {usaha} 🙏 Ini kartu stempel kamu: {link} ({n}/{target}). Kumpulin {target}, dapat {hadiah}.",
  hampir_penuh: "Halo {nama}, stempel kamu di {usaha} tinggal {sisa} lagi buat {hadiah} 🎉 Ditunggu ya!",
  ajakan_balik: "Halo {nama}, udah lama nggak mampir ke {usaha}, kangen nih 😊 Stempel kamu masih {n}/{target}: {link}",
  hadiah_siap: "Stempel kamu di {usaha} penuh! Tunjukkan kartu ini di kasir buat ambil {hadiah}: {link}",
};

export type TemplateVars = {
  nama: string | null;
  usaha: string;
  link: string;
  n: number;
  target: number;
  sisa: number;
  hadiah: string;
};

export function renderTemplate(teks: string, v: TemplateVars): string {
  const map: Record<string, string> = {
    nama: v.nama && v.nama.trim() ? v.nama.trim() : "kak",
    usaha: v.usaha,
    link: v.link,
    n: String(v.n),
    target: String(v.target),
    sisa: String(v.sisa),
    hadiah: v.hadiah,
  };
  return teks.replace(/\{(nama|usaha|link|n|target|sisa|hadiah)\}/g, (_m, k: string) => map[k]);
}

export function waUrl(e164: string, text: string): string {
  return `https://wa.me/${e164.replace(/^\+/, "")}?text=${encodeURIComponent(text)}`;
}
