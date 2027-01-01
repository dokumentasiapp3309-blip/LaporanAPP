// Pakai di folder proyek:  node paket-p4.mjs A   (A sampai F) -> paket-P4-A.zip
import fs from "node:fs";
import path from "node:path";
import { zipSync } from "fflate";

const S = "src/", AP = S + "app/", PS = AP + "(persediaan)/persediaan", API = AP + "api/persediaan/", LP = S + "lib/persediaan";
const UI = ["PANDUAN_DESAIN.md", S + "components/ui.tsx", S + "components/umpan-balik.tsx"];
const BANTU = [S + "lib/audit.ts", S + "lib/audit-aksi.ts", S + "lib/supabase-util.ts"];
const SQL = ["02_persediaan.sql", "03_permintaan.sql", "04_serah.sql"];

// Berkas di src/ yang memuat kata tertentu (untuk layar dan API Pengaturan penanda tangan).
function cari(kata, dir = "src") {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.posix.join(dir, e.name);
    if (e.isDirectory()) return cari(kata, p);
    return /\.tsx?$/.test(e.name) && fs.readFileSync(p, "utf8").includes(kata) ? [p] : [];
  });
}

const PAKET = {
  A: [...SQL],
  B: ["05_opname.sql", LP, API + "serah", API + "stok", ...BANTU, S + "proxy.ts"],
  C: [...UI, PS + "/layout.tsx", PS + "/antrean", API + "opname", LP, ...cari("pengelola_ttd_id")],
  D: ["BA_stok_opname_11122026.xlsx", S + "lib/excel.ts", S + "lib/format-tanggal.ts", API + "opname", PS + "/opname", LP],
  E: [...SQL, "05_opname.sql", ...UI, PS + "/layout.tsx", PS + "/stok", LP],
  F: ["05_opname.sql", ...UI, PS + "/stok", API + "stok", LP, ...BANTU],
};

const kode = String(process.argv[2] || "").toUpperCase();
if (!PAKET[kode]) { console.error("Tulis sesi: node paket-p4.mjs A (A sampai F)"); process.exit(1); }
const isi = {};
function tambah(p) {
  if (!fs.existsSync(p)) return console.warn("  BELUM ADA:", p);
  if (fs.statSync(p).isDirectory()) return fs.readdirSync(p).forEach((n) => tambah(path.posix.join(p, n)));
  isi[p] = fs.readFileSync(p);
}
["RENCANA_P4.md", "CATATAN_P4.md", ...PAKET[kode]].forEach(tambah);
fs.writeFileSync(`paket-P4-${kode}.zip`, zipSync(isi));
const kb = Object.values(isi).reduce((a, b) => a + b.length, 0) / 1024;
console.log(`paket-P4-${kode}.zip: ${Object.keys(isi).length} berkas, ${kb.toFixed(0)} KB`);
