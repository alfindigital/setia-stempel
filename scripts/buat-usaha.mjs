import { randomInt } from "node:crypto";
import { readFileSync } from "node:fs";

const [file] = process.argv.slice(2);
const token = process.env.ADMIN_TOKEN;
const origin = process.env.PUBLIC_ORIGIN ?? "http://localhost:8787";
if (!file || !token) {
  console.error("Pakai: ADMIN_TOKEN=... [PUBLIC_ORIGIN=...] node scripts/buat-usaha.mjs <file.json>");
  process.exit(1);
}

let data;
try {
  data = JSON.parse(readFileSync(file, "utf8"));
} catch (e) {
  console.error(`Gagal membaca ${file}: ${e.message}`);
  process.exit(1);
}
if (!data.pemilik || typeof data.pemilik !== "object") {
  console.error('File harus punya bagian "pemilik" dengan "nama".');
  process.exit(1);
}
if (data.pemilik.pin === "123456") {
  console.error('PIN "123456" terlalu mudah ditebak. Hapus field "pin" supaya dibuatkan PIN acak, atau pilih PIN lain.');
  process.exit(1);
}
let generatedPin = null;
if (!data.pemilik.pin) {
  generatedPin = String(randomInt(0, 1_000_000)).padStart(6, "0");
  data.pemilik.pin = generatedPin;
}

let res;
try {
  res = await fetch(`${origin}/api/admin/merchants`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify(data),
  });
} catch (e) {
  console.error(`Tidak bisa menghubungi ${origin}: ${e.message}. Cek internet dan PUBLIC_ORIGIN.`);
  process.exit(1);
}
const text = await res.text();
let body;
try {
  body = JSON.parse(text);
} catch {
  console.error(`Server membalas bukan JSON (status ${res.status}). Cek alamat ${origin} dan coba lagi.`);
  process.exit(1);
}
if (res.status !== 201) {
  console.error(`Gagal (${res.status}):`, body.pesan ?? body);
  process.exit(1);
}
console.log(`Usaha dibuat: ${body.slug}`);
console.log(`merchant_id: ${body.merchant_id}`);
console.log(`Link masuk pemilik (sekali pakai, 7 hari): ${body.login_url}`);
console.log(`Link standee pendaftaran: ${origin}/daftar/${body.slug}`);
if (generatedPin) console.log(`PIN pemilik: ${generatedPin} (berikan langsung ke pemilik, jangan lewat chat grup)`);
