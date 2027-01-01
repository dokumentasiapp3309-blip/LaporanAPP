// Pakai di folder proyek:  node paket.mjs A   (A sampai G) -> paket-A.zip
import fs from "node:fs";
import path from "node:path";
import { zipSync } from "fflate";

const S = "src/", AP = S + "app/", PS = AP + "(persediaan)", API = AP + "api/persediaan/", LP = S + "lib/persediaan";
const UI = ["PANDUAN_DESAIN.md", S + "components/ui.tsx", S + "components/umpan-balik.tsx"];
const PAKET = {
  A: ["03_permintaan.sql", LP, API + "barang/route.ts", S + "lib/audit.ts", S + "lib/audit-aksi.ts", S + "lib/supabase-util.ts"],
  B: [...UI, PS, LP, API + "pengaturan", S + "components/PilihCari.tsx"],
  C: [S + "proxy.ts", S + "lib/tampilan.ts", LP, AP + "(main)/layout.tsx", AP + "(main)/AppShell.tsx", AP + "(mobile)/layout.tsx",
      AP + "(mobile)/MobileShell.tsx", AP + "(mobile)/tampilan", AP + "(auth)/login/page.tsx", AP + "api/auth/login/route.ts", PS + "/persediaan/layout.tsx"],
  D: ["03_permintaan.sql", S + "proxy.ts", LP, API + "barang/route.ts", S + "lib/audit.ts", S + "lib/audit-aksi.ts", S + "lib/supabase-util.ts"],
  E: [...UI, PS + "/persediaan/layout.tsx", PS + "/persediaan/page.tsx", PS + "/persediaan/KatalogClient.tsx", API + "permintaan"],
  F: [...UI, PS, API + "permintaan"],
  G: [PS + "/persediaan/layout.tsx", API + "permintaan", LP, S + "lib/format-tanggal.ts", S + "lib/tanggal.ts"],
};

const kode = String(process.argv[2] || "").toUpperCase();
if (!PAKET[kode]) { console.error("Tulis sesi: node paket.mjs A (A sampai G)"); process.exit(1); }
const isi = {};
function tambah(p) {
  if (!fs.existsSync(p)) return console.warn("  BELUM ADA:", p);
  if (fs.statSync(p).isDirectory()) return fs.readdirSync(p).forEach((n) => tambah(path.posix.join(p, n)));
  isi[p] = fs.readFileSync(p);
}
["RENCANA_P2.md", "CATATAN_P2.md", ...PAKET[kode]].forEach(tambah);
fs.writeFileSync(`paket-${kode}.zip`, zipSync(isi));
const kb = Object.values(isi).reduce((a, b) => a + b.length, 0) / 1024;
console.log(`paket-${kode}.zip: ${Object.keys(isi).length} berkas, ${kb.toFixed(0)} KB teks`);
