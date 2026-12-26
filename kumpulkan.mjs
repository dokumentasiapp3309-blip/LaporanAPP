// Pakai: node kumpulkan.mjs <nomor tahap>   (jalankan di root proyek)
import fs from "node:fs";
const n = process.argv[2];
const md = fs.readFileSync("RENCANA_REVIEW_UX.md", "utf8").replace(/\r/g, "");
const blok = md.split(/^### Tahap /m).find((b) => b.startsWith(n + ":"))?.match(/```files\n([\s\S]*?)```/)?.[1];
if (!blok) { console.error("Nomor tahap tidak ditemukan"); process.exit(1); }
const isi = blok.trim().split("\n").map((f) =>
  `\n===== FILE: ${f} =====\n` + (fs.existsSync(f) ? fs.readFileSync(f, "utf8") : "(TIDAK DITEMUKAN)"));
fs.mkdirSync("review", { recursive: true });
fs.writeFileSync(`review/tahap-${n}.txt`, isi.join("\n"));
console.log(`review/tahap-${n}.txt (${isi.length} file)`);
