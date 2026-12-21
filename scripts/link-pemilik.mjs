const [slug] = process.argv.slice(2);
const token = process.env.ADMIN_TOKEN;
const origin = process.env.PUBLIC_ORIGIN ?? "http://localhost:8787";
if (!slug || !token) {
  console.error("Pakai: ADMIN_TOKEN=... [PUBLIC_ORIGIN=...] node scripts/link-pemilik.mjs <slug-usaha>");
  process.exit(1);
}

let res;
try {
  res = await fetch(`${origin}/api/admin/login-links`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify({ slug }),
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
console.log(`Link masuk pemilik baru untuk ${slug} (sekali pakai, 7 hari): ${body.login_url}`);
console.log("Pemilik tetap memakai PIN 6 angka yang sama seperti sebelumnya.");
