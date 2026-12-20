// P6.1 — Patch kecil untuk file lama (jalankan di ROOT proyek: node scripts/p6-1-patch.mjs). Aman diulang; hapus setelah dipakai.
import fs from "node:fs";
const f = "src/lib/progres.ts";
let s = fs.readFileSync(f, "utf8");
const re = /(T4_LAPORAN\s*:\s*)false/g;
const m = s.match(re);
if (!m) {
  console.log(/T4_LAPORAN\s*:\s*true/.test(s) ? "progres.ts: T4_LAPORAN sudah true (tidak ada perubahan)." : "GAGAL: T4_LAPORAN tidak ditemukan di " + f);
} else if (m.length !== 1) {
  console.log("GAGAL: T4_LAPORAN ditemukan lebih dari sekali; ubah manual.");
} else {
  fs.writeFileSync(f, s.replace(re, "$1true"));
  console.log("progres.ts: MODUL_TERSEDIA.T4_LAPORAN = true");
}
