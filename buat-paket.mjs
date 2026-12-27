// Jalankan dari folder proyek:  node buat-paket.mjs S05   (atau: node buat-paket.mjs semua)
// Hasil: review-paket/S05.txt, berisi kode terbaru untuk dilampirkan ke chat.
import fs from "node:fs";
import path from "node:path";

const K = "app/(main)/kegiatan/[id]/", A = "app/api/kegiatan/[id]/", M = "app/(mobile)/", D = "app/(main)/admin/";
// Akhiran "/" = seluruh isi folder.
const SESI = {
  S01: ["Fondasi: login, sesi, hak akses", ["lib/auth.ts","middleware.ts","lib/supabase.ts","lib/supabase-util.ts","app/api/auth/","app/(auth)/","app/layout.tsx","app/page.tsx","lib/audit.ts","lib/audit-aksi.ts","lib/audit-akses.ts","app/api/berkas/","lib/berkas.ts"]],
  S02: ["Kerangka tampilan & komponen bersama", ["app/(main)/AppShell.tsx","app/(main)/layout.tsx","app/(main)/Bintang.tsx",M+"MobileShell.tsx",M+"layout.tsx",M+"tampilan/",M+"profil/",M+"useDesktop.ts",M+"usePerluAlih.ts",M+"useRevisiSaya.ts",M+"usePulsa.ts","components/","app/globals.css","lib/tampilan.ts","lib/refresh-otomatis.ts","lib/draf.ts","lib/uploadXhr.ts","lib/foto-client.ts","lib/foto-respons.ts","lib/tanggal.ts","lib/format-tanggal.ts","lib/nama.ts","lib/wilayah.ts","lib/domisili.ts","lib/unduh-drive.ts"]],
  S03: ["Validasi & Excel (dipakai lintas fitur)", ["lib/validators.ts","lib/excel.ts"]],
  S04: ["Dashboard", ["app/(main)/dashboard/"]],
  S05: ["Daftar kegiatan & progres", ["app/(main)/kegiatan/KegiatanProgresClient.tsx","app/(main)/kegiatan/ProgresKomponen.tsx","app/(main)/kegiatan/page.tsx","app/(main)/monitoring/","app/api/kegiatan/route.ts","app/api/kegiatan/progres/","app/api/kegiatan/opsi/","app/api/kegiatan/nilai/","lib/progres.ts","lib/progres-data.ts","lib/kegiatan-baru.ts"]],
  S06: ["Detail kegiatan & duplikasi", [K+"page.tsx",K+"KegiatanDetailClient.tsx",K+"isian-tugas.tsx",K+"MonitoringPilihan.tsx",K+"monitoring/",A+"route.ts",A+"duplikasi/","lib/kegiatan-duplikasi.ts"]],
  S07: ["Penugasan & alokasi", [A+"penugasan/",K+"PenugasanPanel.tsx",K+"AlokasiForm.tsx",K+"BagiSlsMassal.tsx",K+"PilihOrang.tsx",K+"BintangPilih.tsx","lib/data-kolom-petugas.ts","lib/kolom-petugas.ts"]],
  S08: ["Surat tugas", [A+"surat-tugas/",K+"SuratTugasPanel.tsx",K+"CetakPanel.tsx","app/api/petugas/surat-tugas/",M+"SuratTugasSaya.tsx"]],
  S09: ["Perjadin: server", [A+"perjadin/","lib/perjadin.ts","lib/perjadin-akses.ts"]],
  S10: ["SPD, verifikasi & SPJ", [K+"SpdPanel.tsx",K+"VerifikasiPanel.tsx",A+"spj/","lib/spj.ts"]],
  S11: ["Laporan petugas (mobile)", [M+"petugas/laporan/"]],
  S12: ["Dokumen, template & Google Drive", ["lib/docgen.ts","lib/drive.ts","lib/field-dokumen.ts","lib/field-katalog.ts","lib/data-field-dokumen.ts","lib/periksa-template.ts","lib/dokumentasi-umum.ts",A+"dokumen/",A+"dokumentasi-umum/"]],
  S13: ["Daftar hadir, sesi, jenis pertemuan", [A+"daftar-hadir/",A+"sesi/",K+"DaftarHadir.tsx",K+"SesiPanel.tsx",D+"jenis-pertemuan/","app/api/admin/jenis-pertemuan/"]],
  S14: ["Sampel: server & aturan", [A+"sampel/route.ts",A+"sampel/alokasi/","lib/sampel-status.ts","lib/sampel-alih.ts"]],
  S15: ["Sampel: layar desktop", [K+"SampelTugasPanel.tsx",K+"AlokasiSampelModal.tsx",K+"AntreanPengalihanPanel.tsx",K+"SampelPanel.tsx"]],
  S16: ["Sampel: impor & foto", [A+"sampel/import/",A+"sampel/template/",A+"sampel/foto/","lib/sampel-import.ts","lib/sampel-foto.ts","lib/sampel-mobile.ts",K+"SampelFotoPanel.tsx",K+"FotoThumb.tsx"]],
  S17: ["Layar petugas (mobile)", [M+"petugas/page.tsx",M+"petugas/[id]/","app/api/petugas/kegiatan/","app/api/petugas/ringkasan/","app/api/petugas/tampilan/"]],
  S18: ["Layar pengawas (mobile)", [M+"pengawas/","app/api/pengawas/","lib/ringkasan-pengawas.ts"]],
  S19: ["Monitoring & grafik", [K+"MonitoringKegiatanClient.tsx","app/(main)/kegiatan/MonitoringChart.tsx","app/(main)/kegiatan/MonitoringTab.tsx","lib/monitoring.ts","app/api/kegiatan/monitoring/"]],
  S20: ["Updating SLS", [K+"UpdatingPanel.tsx",K+"MonitoringUpdatingClient.tsx",A+"updating/","lib/updating.ts","lib/updating-akses.ts","lib/updating-excel.ts"]],
  S21: ["Penilaian & galeri", [K+"PenilaianPanel.tsx",K+"NilaiSemua.tsx",K+"RingkasanPenilaian.tsx",K+"galeri/",A+"penilaian/",A+"galeri/","lib/penilaian.ts","lib/rekap-nilai.ts"]],
  S22: ["Translok & pulsa", [K+"RekapTranslokPanel.tsx",K+"PulsaPanel.tsx",A+"rekap-translok/",A+"pulsa/","app/api/petugas/pulsa/",M+"petugas/pulsa/",M+"PulsaBeranda.tsx",M+"PulsaKartu.tsx","lib/rekap-translok.ts","lib/pulsa.ts"]],
  S23: ["Admin: pengguna", [D+"users/","app/api/admin/users/"]],
  S24: ["Mitra & impor mitra", ["app/(main)/mitra/","app/api/mitra/","lib/mitra.ts","lib/mitra-data.ts","lib/mitra-impor.ts","lib/mitra-impor-data.ts"]],
  S25: ["Admin: template & instansi", [D+"template/",D+"instansi/","app/api/admin/template/","app/api/admin/instansi/","app/api/admin/jenis-upload/","app/api/admin/kategori-dokumentasi/"]],
  S26: ["Admin: anggaran, indikator, tarif", [D+"anggaran/",D+"indikator/","app/api/admin/anggaran/","app/api/admin/indikator/","app/api/admin/tarif/"]],
  S27: ["Admin: sub-SLS, audit, arsip", [D+"sub-sls/",D+"audit/","app/api/admin/sub-sls/","app/api/admin/audit/","app/api/admin/arsip-tahun/"]],
};

const semuaFile = fs.readdirSync("src", { recursive: true }).map(String).map((f) => f.replaceAll("\\", "/"))
  .filter((f) => /\.(ts|tsx|css)$/.test(f)).sort();
const cocok = (pola) => semuaFile.filter((f) => (pola.endsWith("/") ? f.startsWith(pola) : f === pola));
const terpakai = new Set(Object.values(SESI).flatMap(([, p]) => p.flatMap(cocok)));
const sisa = semuaFile.filter((f) => !terpakai.has(f));
if (sisa.length) console.log("File baru, belum masuk sesi mana pun:\n  " + sisa.join("\n  "));

const arg = process.argv[2];
const pilih = arg === "semua" ? Object.keys(SESI) : SESI[arg] ? [arg] : [];
if (!pilih.length) { console.log("Pakai: node buat-paket.mjs S01 | ... | S27 | semua"); process.exit(1); }
fs.mkdirSync("review-paket", { recursive: true });
for (const id of pilih) {
  const [judul, pola] = SESI[id];
  const files = [...new Set(pola.flatMap(cocok))];
  for (const p of pola) if (!cocok(p).length) console.log(`${id}: tidak ditemukan ${p}`);
  const isi = `# ${id} ${judul}\n` + files.map((f) => `\n===== src/${f} =====\n` + fs.readFileSync(path.join("src", f), "utf8")).join("");
  fs.writeFileSync(`review-paket/${id}.txt`, isi);
  console.log(`${id}  ${files.length} file  ${Math.round(Buffer.byteLength(isi) / 1024)} KB  ${judul}`);
}
