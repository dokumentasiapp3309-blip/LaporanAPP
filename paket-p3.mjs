// Pakai di folder proyek:  node paket-p3.mjs A   (A sampai F) -> paket-P3-A.zip
import fs from "node:fs";
import path from "node:path";
import { zipSync } from "fflate";

const S = "src/", AP = S + "app/", PS = AP + "(persediaan)/persediaan", API = AP + "api/persediaan/", LP = S + "lib/persediaan";
const UI = ["PANDUAN_DESAIN.md", S + "components/ui.tsx", S + "components/umpan-balik.tsx"];
const BANTU = [S + "lib/audit.ts", S + "lib/audit-aksi.ts", S + "lib/supabase-util.ts"];
const PAKET = {
  A: ["02_persediaan.sql", "03_permintaan.sql"],
  B: ["04_serah.sql", LP, API + "permintaan", ...BANTU, S + "proxy.ts"],
  C: [...UI, PS + "/layout.tsx", PS + "/riwayat", API + "serah", LP],
  D: ["02_persediaan.sql", ...UI, S + "components/PilihCari.tsx", PS + "/layout.tsx", API + "barang/route.ts", LP, ...BANTU, S + "proxy.ts"],
  E: ["04_serah.sql", ...UI, PS + "/stok", API + "stok", LP, ...BANTU],
  F: [...UI, PS + "/riwayat", PS + "/cetak", API + "permintaan", S + "lib/format-tanggal.ts", S + "lib/tanggal.ts"],
};

const kode = String(process.argv[2] || "").toUpperCase();
if (!PAKET[kode]) { console.error("Tulis sesi: node paket-p3.mjs A (A sampai F)"); process.exit(1); }
const isi = {};
function tambah(p) {
  if (!fs.existsSync(p)) return console.warn("  BELUM ADA:", p);
  if (fs.statSync(p).isDirectory()) return fs.readdirSync(p).forEach((n) => tambah(path.posix.join(p, n)));
  isi[p] = fs.readFileSync(p);
}
["RENCANA_P3.md", "CATATAN_P3.md", ...PAKET[kode]].forEach(tambah);
fs.writeFileSync(`paket-P3-${kode}.zip`, zipSync(isi));
const kb = Object.values(isi).reduce((a, b) => a + b.length, 0) / 1024;
console.log(`paket-P3-${kode}.zip: ${Object.keys(isi).length} berkas, ${kb.toFixed(0)} KB teks`);
