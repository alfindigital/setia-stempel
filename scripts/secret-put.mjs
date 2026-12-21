// Memasang SATU secret Worker lewat `wrangler secret put`. Nilai dibaca dari stdin, BOM UTF-8 di awal dan CR/LF di akhir
// dibuang, lalu diteruskan ke wrangler lewat pipa Node-ke-Node. Alasannya: pipa PowerShell (code page 65001) menambah BOM
// EF BB BF di awal stdin proses anak, sehingga secret tersimpan salah. Nilai tidak pernah dicetak (hanya panjang byte).
// Pakai (atau jalankan langsung): node scripts/secret-put.mjs <NAMA> < nilai
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const BOM = [0xef, 0xbb, 0xbf];
const ALLOWED = new Set(["ADMIN_TOKEN", "PIN_PEPPER"]);

const [name] = process.argv.slice(2);
if (!ALLOWED.has(name)) {
  console.error("pakai: node scripts/secret-put.mjs <ADMIN_TOKEN|PIN_PEPPER> (nilai lewat stdin)");
  process.exit(2);
}
const raw = readFileSync(0);
let start = 0;
let stripped = 0;
while (raw.length - start >= 3 && BOM.every((b, i) => raw[start + i] === b)) {
  start += 3;
  stripped += 1;
}
let end = raw.length;
while (end > start && (raw[end - 1] === 0x0a || raw[end - 1] === 0x0d)) end -= 1;
const value = raw.subarray(start, end);
if (value.length < 32) {
  console.error(`nilai secret terlalu pendek (${value.length} byte)`);
  process.exit(2);
}
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const wranglerJs = join(root, "node_modules", "wrangler", "bin", "wrangler.js");
const result = spawnSync(process.execPath, [wranglerJs, "secret", "put", name], {
  input: value,
  env: process.env,
  encoding: "utf8",
  cwd: root,
});
console.log(`BOM dibuang: ${stripped}; panjang nilai: ${value.length} byte`);
if (result.stdout) console.log(result.stdout.trim());
if (result.stderr) console.log(result.stderr.trim());
process.exit(result.status ?? 1);
