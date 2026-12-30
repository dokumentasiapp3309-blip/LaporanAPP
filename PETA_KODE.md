# PETA_KODE: file mana yang dibaca (semua path di bawah src/)

## Cara kerja untuk Claude
1. src.zip diekstrak ke folder kerja. JANGAN membaca semua file.
2. Review Sxx: baca hanya file di baris Sxx. Path berakhiran "/" = seluruh isi folder.
3. Perbaikan temuan: mulai dari kolom File:baris di REVIEW_AKTIF. Cari dengan grep, baca hanya bagian yang perlu.
4. File di luar daftar hanya dibuka bila diimpor dan memang memengaruhi tugas; sebutkan alasannya.
5. Edit di tempat (jangan mengetik ulang seluruh file). Kirim zip berisi file UTUH yang berubah saja, dengan struktur folder src/.

## Peta sesi
- S01 Fondasi: login, sesi, hak akses: lib/auth.ts, proxy.ts, lib/supabase.ts, lib/supabase-util.ts, app/api/auth/, app/(auth)/, app/layout.tsx, app/page.tsx, lib/audit.ts, lib/audit-aksi.ts, lib/audit-akses.ts, app/api/berkas/, lib/berkas.ts
- S02 Kerangka tampilan & komponen bersama: app/(main)/AppShell.tsx, app/(main)/layout.tsx, app/(main)/Bintang.tsx, app/(mobile)/MobileShell.tsx, app/(mobile)/layout.tsx, app/(mobile)/tampilan/, app/(mobile)/profil/, app/(mobile)/useDesktop.ts, app/(mobile)/usePerluAlih.ts, app/(mobile)/useRevisiSaya.ts, app/(mobile)/usePulsa.ts, components/, app/globals.css, lib/tampilan.ts, lib/refresh-otomatis.ts, lib/draf.ts, lib/uploadXhr.ts, lib/foto-client.ts, lib/foto-respons.ts, lib/tanggal.ts, lib/format-tanggal.ts, lib/nama.ts, lib/wilayah.ts, lib/domisili.ts, lib/unduh-drive.ts
- S03 Validasi & Excel (dipakai lintas fitur): lib/validators.ts, lib/excel.ts
- S04 Dashboard: app/(main)/dashboard/
- S05 Daftar kegiatan & progres: app/(main)/kegiatan/KegiatanProgresClient.tsx, app/(main)/kegiatan/ProgresKomponen.tsx, app/(main)/kegiatan/page.tsx, app/(main)/monitoring/, app/api/kegiatan/route.ts, app/api/kegiatan/progres/, app/api/kegiatan/opsi/, app/api/kegiatan/nilai/, lib/progres.ts, lib/progres-data.ts, lib/kegiatan-baru.ts
- S06 Detail kegiatan & duplikasi: app/(main)/kegiatan/[id]/page.tsx, app/(main)/kegiatan/[id]/KegiatanDetailClient.tsx, app/(main)/kegiatan/[id]/isian-tugas.tsx, app/(main)/kegiatan/[id]/MonitoringPilihan.tsx, app/(main)/kegiatan/[id]/monitoring/, app/api/kegiatan/[id]/route.ts, app/api/kegiatan/[id]/duplikasi/, lib/kegiatan-duplikasi.ts
- S07 Penugasan & alokasi: app/api/kegiatan/[id]/penugasan/, app/(main)/kegiatan/[id]/PenugasanPanel.tsx, app/(main)/kegiatan/[id]/AlokasiForm.tsx, app/(main)/kegiatan/[id]/BagiSlsMassal.tsx, app/(main)/kegiatan/[id]/PilihOrang.tsx, app/(main)/kegiatan/[id]/BintangPilih.tsx, lib/data-kolom-petugas.ts, lib/kolom-petugas.ts
- S08 Surat tugas: app/api/kegiatan/[id]/surat-tugas/, app/(main)/kegiatan/[id]/SuratTugasPanel.tsx, app/(main)/kegiatan/[id]/CetakPanel.tsx, app/api/petugas/surat-tugas/, app/(mobile)/SuratTugasSaya.tsx
- S09 Perjadin: server: app/api/kegiatan/[id]/perjadin/, lib/perjadin.ts, lib/perjadin-akses.ts
- S10 SPD, verifikasi & SPJ: app/(main)/kegiatan/[id]/SpdPanel.tsx, app/(main)/kegiatan/[id]/VerifikasiPanel.tsx, app/api/kegiatan/[id]/spj/, lib/spj.ts
- S11 Laporan petugas (mobile): app/(mobile)/petugas/laporan/
- S12 Dokumen, template & Google Drive: lib/docgen.ts, lib/drive.ts, lib/field-dokumen.ts, lib/field-katalog.ts, lib/data-field-dokumen.ts, lib/periksa-template.ts, lib/dokumentasi-umum.ts, app/api/kegiatan/[id]/dokumen/, app/api/kegiatan/[id]/dokumentasi-umum/
- S13 Daftar hadir, sesi, jenis pertemuan: app/api/kegiatan/[id]/daftar-hadir/, app/api/kegiatan/[id]/sesi/, app/(main)/kegiatan/[id]/DaftarHadir.tsx, app/(main)/kegiatan/[id]/SesiPanel.tsx, app/(main)/admin/jenis-pertemuan/, app/api/admin/jenis-pertemuan/
- S14 Sampel: server & aturan: app/api/kegiatan/[id]/sampel/route.ts, app/api/kegiatan/[id]/sampel/alokasi/, lib/sampel-status.ts, lib/sampel-alih.ts
- S15 Sampel: layar desktop: app/(main)/kegiatan/[id]/SampelTugasPanel.tsx, app/(main)/kegiatan/[id]/AlokasiSampelModal.tsx, app/(main)/kegiatan/[id]/AntreanPengalihanPanel.tsx, app/(main)/kegiatan/[id]/SampelPanel.tsx
- S16 Sampel: impor & foto: app/api/kegiatan/[id]/sampel/import/, app/api/kegiatan/[id]/sampel/template/, app/api/kegiatan/[id]/sampel/foto/, lib/sampel-import.ts, lib/sampel-foto.ts, lib/sampel-mobile.ts, app/(main)/kegiatan/[id]/SampelFotoPanel.tsx, app/(main)/kegiatan/[id]/FotoThumb.tsx
- S17 Layar petugas (mobile): app/(mobile)/petugas/page.tsx, app/(mobile)/petugas/[id]/, app/api/petugas/kegiatan/, app/api/petugas/ringkasan/, app/api/petugas/tampilan/
- S18 Layar pengawas (mobile): app/(mobile)/pengawas/, app/api/pengawas/, lib/ringkasan-pengawas.ts
- S19 Monitoring & grafik: app/(main)/kegiatan/[id]/MonitoringKegiatanClient.tsx, app/(main)/kegiatan/MonitoringChart.tsx, app/(main)/kegiatan/MonitoringTab.tsx, lib/monitoring.ts, app/api/kegiatan/monitoring/
- S20 Updating SLS: app/(main)/kegiatan/[id]/UpdatingPanel.tsx, app/(main)/kegiatan/[id]/MonitoringUpdatingClient.tsx, app/api/kegiatan/[id]/updating/, lib/updating.ts, lib/updating-akses.ts, lib/updating-excel.ts
- S21 Penilaian & galeri: app/(main)/kegiatan/[id]/PenilaianPanel.tsx, app/(main)/kegiatan/[id]/NilaiSemua.tsx, app/(main)/kegiatan/[id]/RingkasanPenilaian.tsx, app/(main)/kegiatan/[id]/galeri/, app/api/kegiatan/[id]/penilaian/, app/api/kegiatan/[id]/galeri/, lib/penilaian.ts, lib/rekap-nilai.ts
- S22 Translok & pulsa: app/(main)/kegiatan/[id]/RekapTranslokPanel.tsx, app/(main)/kegiatan/[id]/PulsaPanel.tsx, app/api/kegiatan/[id]/rekap-translok/, app/api/kegiatan/[id]/pulsa/, app/api/petugas/pulsa/, app/(mobile)/petugas/pulsa/, app/(mobile)/PulsaBeranda.tsx, app/(mobile)/PulsaKartu.tsx, lib/rekap-translok.ts, lib/pulsa.ts
- S23 Admin: pengguna: app/(main)/admin/users/, app/api/admin/users/, lib/tugas-aktif.ts, app/(main)/admin/keamanan/, app/api/admin/keamanan/
- S24 Mitra & impor mitra: app/(main)/mitra/, app/api/mitra/, lib/mitra.ts, lib/mitra-data.ts, lib/mitra-impor.ts, lib/mitra-impor-data.ts
- S25 Admin: template & instansi: app/(main)/admin/template/, app/(main)/admin/instansi/, app/api/admin/template/, app/api/admin/instansi/, app/api/admin/jenis-upload/, app/api/admin/kategori-dokumentasi/
- S26 Admin: anggaran, indikator, tarif: app/(main)/admin/anggaran/, app/(main)/admin/indikator/, app/api/admin/anggaran/, app/api/admin/indikator/, app/api/admin/tarif/
- S27 Admin: sub-SLS, audit, arsip: app/(main)/admin/sub-sls/, app/(main)/admin/audit/, app/api/admin/sub-sls/, app/api/admin/audit/, app/api/admin/arsip-tahun/
