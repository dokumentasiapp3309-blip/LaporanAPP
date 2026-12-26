# BACKLOG Redesain UX: Aplikasi Kegiatan Lapangan
Dibuat 26 Desember 2026. Perbarui file ini di akhir setiap tahap.

## Cara pindah chat
Buka chat baru di Project yang sama, lampirkan file ini dan zip folder src TERBARU (beserta package.json), lalu kirim:

> Baca BACKLOG.md. Kerjakan tahap [nomor] saja. Yang membingungkan menurut saya: [isi].
> Usulkan dulu tanpa kode, tunggu saya ACC. Setelah selesai, perbarui BACKLOG.md.

## Aturan wajib
- Jangan ubah kontrak API, skema database (schema.sql, migrasi, data), logika bisnis, hak akses, URL, middleware.
- Next.js 16.5.3 App Router, TypeScript, Tailwind v4; cacheComponents dan partialPrefetching tetap; tanpa export dynamic/revalidate; <Suspense> dan guard dipertahankan.
- Tema terang; tanpa dark/neon/glassmorphism/blur berat. Hijau = Berhasil/Disetujui, amber = Non-respon/Revisi, netral = Belum.
- Target sentuh 44px di HP, tanpa overflow horizontal yang merusak layout.
- Layout dan cara menampilkan menu boleh dirombak bebas. Urutan prioritas: Admin, Ketua tim, Pengawas, Petugas.
- Di globals.css hanya menambah; jangan hapus .ui-kartu.

## Aturan komponen: ringkas tapi informatif
Ikuti kebutuhan tiap halaman menurut fungsinya; angka di bawah adalah patokan, boleh dilampaui bila tugas halaman memerlukannya (sebutkan alasannya saat mengusulkan).

**Semua halaman**
- Satu area kerja, satu tombol utama. Aksi jarang dipakai masuk menu "Lainnya".
- Warna untuk status dan aksi penting saja; badge selalu berteks.
- Penjelasan panjang dilipat; hindari kartu di dalam kartu.
- Selalu terlihat: status, tenggat, alasan revisi, pesan gagal, peringatan aksi permanen.

- Ikon (src/components/ikon.tsx) untuk aksi yang umum dikenali (menu ⋮, filter, cari, tambah), wajib ber-aria-label; aksi berisiko tetap berteks.

**Per jenis halaman**
| Jenis | Tahap | Ditonjolkan | Diringkas |
|---|---|---|---|
| Beranda/dashboard | 2, 14, 16 | yang perlu dikerjakan, tenggat | maks. 4 angka; rekap rinci dilipat |
| Data master (tabel) | 3, 4 | cari, daftar, Tambah | impor/aksi massal di "Lainnya"; form dibuka saat perlu |
| Template/upload | 5 | status template, Upload | katalog field dan hasil periksa dilipat |
| Daftar/monitoring | 6, 12, 13 | progres, yang tertinggal | 1 filter utama, sisanya di "Filter"; 1 grafik utama |
| Alur kerja bertahap | 7-11 | tahap aktif dan langkah berikutnya | tahap lain dan riwayat dilipat |
| Verifikasi/penilaian | 15 | isi yang dinilai, Setujui/Revisi | rekap dan riwayat dilipat |
| Isian lapangan (HP) | 1, 17, 18 | satu langkah, simpan/kirim | bantuan dan data opsional dilipat |

## Pegangan tampilan (berlaku di setiap tahap)
Terapkan saat tahapnya dikerjakan, bukan sekaligus.
- Kartu/baris daftar bisa diklik seluruhnya; hover biru muda + garis biru kiri (`hover:bg-blue-50 hover:shadow-[inset_4px_0_0_var(--color-blue-600)]`).
- Aksi jarang/berisiko masuk menu ⋮; ikon dari src/components/ikon.tsx (ber-aria-label); aksi berisiko tetap berteks.
- confirm() diganti konfirmasi(); cegah klik ganda.
- Pertanyaan Ya/Tidak yang penting: wajib dijawab, tanpa jawaban bawaan (TanyaWajib di dashboard/PulsaPengaturan.tsx).
- Dropdown kecamatan/desa: label "(kode) nama", urut kode (src/lib/wilayah.ts: labelWilayah, urutKode).
- Dropdown nama orang: bisa diketik untuk mencari (src/components/PilihCari.tsx; PilihOrang yang sudah ada boleh tetap).
  PilihCari belum punya prop disabled dan aria-label; tambahkan saat pertama dibutuhkan.

- Tabel daftar: kelas `ui-daftar` (kartu di HP, pakai data-label dan data-aksi), `klikBaris()` dan `<MenuAksi>` dari src/components/MenuAksi.tsx. Pakai ulang, jangan buat baru.

### Dropdown yang belum mengikuti pegangan
| Tahap | Lokasi |
|---|---|
| 2 (susulan) | DashboardClient: Ketua Tim |
| 6 | MonitoringTab: Ketua Tim |
| 9 | SuratTugasPanel: pejabat; AlokasiSampelModal: petugas, pencacah (cek urutan wilayah) |
| 11 | RekapTranslokPanel: pembuat |
| 12 | GaleriClient: pengawas, petugas; MonitoringKegiatanClient & MonitoringUpdatingClient: pengawas |
| 13 | MitraClient & ProfilForm: kecamatan/desa (format sudah benar, cek urutan) |
| 18 | LaporanWizard: kecamatan asal, kecamatan & desa tujuan (*) |

(*) API perjadin belum mengirim kode wilayah. Perlu tambahan field kode_kec/kode_desa pada respons: minta ACC dulu, karena menyentuh kontrak API.

## Sudah selesai
- [x] Tema: token CSS, kerangka desktop dan mobile, tombol/badge/tabel, kartu Laporan di HP (label mengikuti urutan kolom).
- [x] Tahap 0 (tahap0.zip), baru lolos cek sintaks:
  - src/components/umpan-balik.tsx: konfirmasi(), peringatan(), toast(), TombolProses, Spinner, Skeleton, ProgressUpload, UmpanBalikHost (terpasang di AppShell dan MobileShell)
  - src/lib/uploadXhr.ts: upload dengan persen
  - kelas tombol: ui-btn + ui-btn-utama / -sekunder / -bahaya / -link
  - Ganti Tampilan, nama menu seragam, tab detail kegiatan dikelompokkan, tahap 4 "Tidak berlaku"

## Belum diverifikasi (kerjakan dulu)
- [x] npx tsc --noEmit dan npm run build (26 Des 2026, lolos; mencakup Tahap 0-2)
- [ ] Tahap 2: klik kartu, menu Lainnya, Detail, form lapangan (HP dan desktop)
- [ ] Uji login tiap peran, Ganti Tampilan, tab detail kegiatan, upload dokumen dengan Slow 4G

## Standar tiap tahap
- Kartu daftar bisa diklik seluruhnya (tautan judul `after:absolute after:inset-0`, kartu `relative`); tombol, menu, dan details di dalamnya `relative z-10`.
- Ganti confirm() dengan `await konfirmasi({ judul, pesan, bahaya })`; bila batal, jangan panggil API.
- Semua proses simpan/muat/upload punya indikator; cegah klik ganda.
- Upload tidak otomatis "Coba lagi" sebelum endpoint dipastikan aman diulang.
- Aksi tidak boleh tampil seperti teks biasa.
- Komponen bersama (LaporanKegiatan, LaporanWizard, VerifikasiPanel, PenilaianPanel, FotoThumb, MonitoringChart, ProfilForm, dll.): cek semua pemakainya.

## Aturan loading dan notifikasi (berlaku di setiap tahap)
- Memuat halaman/panel/daftar pertama kali: <Skeleton>. Kerangka berdenyut yang sudah mengikuti bentuk halaman (dashboard, daftar kegiatan, monitoring, detail) boleh tetap.
- Tombol simpan/kirim/hapus/terapkan: <TombolProses>, atau <Sibuk> di dalam tombol yang sudah ada.
- Muat ulang data yang sudah tampil: data lama tetap terlihat, <Spinner> kecil.
- Upload: <ProgressUpload> dengan persen.
- "Sedang memuat" dan "kosong" harus dibedakan.
- Hasil aksi (berhasil/gagal): toast() melayang di kanan atas; sukses 4 dtk, gagal 8 dtk, yang punya "Coba lagi" tetap sampai ditutup.
- Toast sukses menyebut apa/siapa: satu toast dengan `daftar` nama (5 ditampilkan, sisanya "dan N lainnya"), bukan satu toast per orang. Bila server hanya mengirim jumlah, tampilkan jumlah saja. Toast berdaftar tampil 7 dtk; berhenti saat diarahkan/disentuh.
- Tetap di halaman (bukan toast): galat memuat data, validasi isian, dan peringatan aksi permanen.
- Semua dari src/components/umpan-balik.tsx; jangan buat baru.
- Sudah diterapkan di Tahap 1-8 (login dan ganti password tetap memakai pesan di form). Belum diuji di browser.

## Antrean tahap

### [x] Tahap 1: Masuk, pilih tampilan, profil (ux_tahap1.zip, baru lolos cek sintaks; perlu tsc, build, dan uji)
confirm(): tidak ada
```
src/app/page.tsx
src/app/(auth)/login/page.tsx
src/app/(auth)/ganti-password/page.tsx
src/app/(mobile)/tampilan/page.tsx
src/app/(mobile)/profil/page.tsx
src/app/(mobile)/profil/ProfilForm.tsx
```

### [x] Tahap 2: Dashboard (lolos tsc dan build; belum diuji di browser) Tambahan: pulsa dan foto wajib dijawab di form kegiatan (null = belum dijawab; validasi hanya di form).
confirm(): DashboardClient.tsx (1)
```
src/app/(main)/dashboard/page.tsx
src/app/(main)/dashboard/DashboardClient.tsx
src/app/(main)/dashboard/RekapNilaiPanel.tsx
src/app/(main)/dashboard/PulsaPengaturan.tsx
src/app/(main)/Bintang.tsx
```

### [x] Tahap 3: Admin: petugas dan instansi (lolos tsc dan build; tampilan petugas dicek dengan data tiruan, instansi belum dicek di browser)
confirm(): UsersClient.tsx (2), InstansiForm.tsx (1)
```
src/app/(main)/admin/users/page.tsx
src/app/(main)/admin/users/UsersClient.tsx
src/app/(main)/admin/users/MitraImporPanel.tsx
src/app/(main)/admin/users/JabatanMassal.tsx
src/app/(main)/admin/instansi/page.tsx
src/app/(main)/admin/instansi/InstansiForm.tsx
```

### [x] Tahap 4: Admin: Sub SLS, anggaran, indikator, jenis pertemuan (lolos tsc dan build; tampilan dicek dengan data tiruan)
confirm(): SubSlsClient.tsx (1), AnggaranClient.tsx (2)
```
src/app/(main)/admin/sub-sls/page.tsx
src/app/(main)/admin/sub-sls/SubSlsClient.tsx
src/app/(main)/admin/anggaran/page.tsx
src/app/(main)/admin/anggaran/AnggaranClient.tsx
src/app/(main)/admin/indikator/page.tsx
src/app/(main)/admin/indikator/IndikatorClient.tsx
src/app/(main)/admin/jenis-pertemuan/page.tsx
src/app/(main)/admin/jenis-pertemuan/JenisPertemuanClient.tsx
```

### [x] Tahap 5: Admin: template dan upload (ux_tahap5.zip, baru lolos cek sintaks; perlu tsc, build, dan uji di browser)
confirm(): TemplateClient.tsx (1)
```
src/app/(main)/admin/template/page.tsx
src/app/(main)/admin/template/TemplateClient.tsx
src/app/(main)/admin/template/KatalogField.tsx
src/app/(main)/admin/template/PeriksaTemplate.tsx
```

### [x] Tahap 6: Daftar kegiatan dan monitoring (ux_tahap6.zip + ux_tahap6_revisi.zip + ux_tahap6_revisi2.zip; baru lolos cek sintaks). Tahap tanpa target tampil hijau. API tidak diubah. Grafik monitoring per kegiatan sudah default Pencacah (sebagian pekerjaan Tahap 12)
confirm(): tidak ada
```
src/app/(main)/kegiatan/page.tsx
src/app/(main)/kegiatan/KegiatanProgresClient.tsx
src/app/(main)/kegiatan/ProgresKomponen.tsx
src/app/(main)/monitoring/page.tsx
src/app/(main)/kegiatan/MonitoringTab.tsx
src/app/(main)/kegiatan/MonitoringChart.tsx
```

### [x] Tahap 7: Detail kegiatan: navigasi tahap (ux_tahap7.zip + ux_tahap7_revisi.zip; baru lolos cek tipe. Alokasi = Langkah awal, Cetak di Tahap 4, penanda SPJ menunggu, rekap perjalanan dilipat). Bagian per tahap disembunyikan, bukan dilepas; judul panel dirapikan di Tahap 8-11
confirm(): tidak ada
```
src/app/(main)/kegiatan/[id]/page.tsx
src/app/(main)/kegiatan/[id]/KegiatanDetailClient.tsx
src/app/(main)/kegiatan/ProgresKomponen.tsx
src/lib/validators.ts
```

### [x] Tahap 8: Tab Alokasi: penugasan dan pembagian (ux_tahap8.zip; cek tipe hanya dengan deklarasi React tiruan; perlu tsc, build, dan uji di browser)
Hasil: daftar tim per PML (bisa ditutup, cari, "Tanpa PML" di atas, hanya yang berbeda ditampilkan, tombol Ubah dan menu ⋮); form Alokasi dua kolom dengan isian terlipat dan tombol menempel; form pembagian SLS dibuka lewat "Bagi SLS". API updating?master=kec|desa menambah field kode (disetujui). Melepas PPL dari PML belum didukung API.
confirm(): PenugasanPanel.tsx (1), UpdatingPanel.tsx (1)
```
src/app/(main)/kegiatan/[id]/PenugasanPanel.tsx
src/app/(main)/kegiatan/[id]/AlokasiForm.tsx
src/app/(main)/kegiatan/[id]/PilihOrang.tsx
src/app/(main)/kegiatan/[id]/isian-tugas.tsx
src/app/(main)/kegiatan/[id]/UpdatingPanel.tsx
src/app/(main)/kegiatan/[id]/BagiSlsMassal.tsx
src/app/api/kegiatan/[id]/updating/route.ts
src/components/ikon.tsx
```

### [ ] Tahap 9: Tahap 2 Persiapan: surat tugas dan sampel
confirm(): SuratTugasPanel.tsx (3), SampelPanel.tsx (1), AlokasiSampelModal.tsx (1)
```
src/app/(main)/kegiatan/[id]/SuratTugasPanel.tsx
src/app/(main)/kegiatan/[id]/SampelPanel.tsx
src/app/(main)/kegiatan/[id]/AlokasiSampelModal.tsx
```

### [ ] Tahap 10: Tahap 1 dan 3: sesi, daftar hadir, sampel lapangan
confirm(): SesiPanel.tsx (1), SampelTugasPanel.tsx (1), AntreanPengalihanPanel.tsx (1), SampelFotoPanel.tsx (1)
```
src/app/(main)/kegiatan/[id]/SesiPanel.tsx
src/app/(main)/kegiatan/[id]/DaftarHadir.tsx
src/app/(main)/kegiatan/[id]/SampelTugasPanel.tsx
src/app/(main)/kegiatan/[id]/AntreanPengalihanPanel.tsx
src/app/(main)/kegiatan/[id]/SampelFotoPanel.tsx
src/app/(main)/kegiatan/[id]/FotoThumb.tsx
```

### [ ] Tahap 11: Tahap 4 dan 5, Cetak, Pulsa
confirm(): VerifikasiPanel.tsx (3), PulsaPanel.tsx (2)
```
src/app/(main)/kegiatan/[id]/VerifikasiPanel.tsx
src/app/(main)/kegiatan/[id]/SpdPanel.tsx
src/app/(main)/kegiatan/[id]/RekapTranslokPanel.tsx
src/app/(main)/kegiatan/[id]/CetakPanel.tsx
src/app/(main)/kegiatan/[id]/PulsaPanel.tsx
src/app/(main)/kegiatan/[id]/PenilaianPanel.tsx
src/app/(main)/kegiatan/[id]/RingkasanPenilaian.tsx
```

### [ ] Tahap 12: Monitoring per kegiatan dan galeri
confirm(): tidak ada
```
src/app/(main)/kegiatan/[id]/monitoring/page.tsx
src/app/(main)/kegiatan/[id]/MonitoringKegiatanClient.tsx
src/app/(main)/kegiatan/[id]/MonitoringPilihan.tsx
src/app/(main)/kegiatan/[id]/MonitoringUpdatingClient.tsx
src/app/(main)/kegiatan/[id]/galeri/page.tsx
src/app/(main)/kegiatan/[id]/galeri/GaleriClient.tsx
src/app/(main)/kegiatan/[id]/FotoThumb.tsx
src/app/(main)/kegiatan/MonitoringChart.tsx
```

### [ ] Tahap 13: Cari mitra
confirm(): tidak ada
```
src/app/(main)/mitra/page.tsx
src/app/(main)/mitra/MitraClient.tsx
src/app/(main)/mitra/MitraModal.tsx
src/app/(mobile)/profil/ProfilForm.tsx
```

### [ ] Tahap 14: Pengawas: beranda dan monitoring
confirm(): AntreanPengalihanPanel.tsx (1, sudah dihitung di tahap sebelumnya)
```
src/app/(mobile)/pengawas/page.tsx
src/app/(mobile)/pengawas/[id]/page.tsx
src/app/(main)/kegiatan/[id]/AntreanPengalihanPanel.tsx
src/app/(main)/kegiatan/MonitoringChart.tsx
```

### [ ] Tahap 15: Pengawas: verifikasi dan penilaian
confirm(): VerifikasiPanel.tsx (3, sudah dihitung di tahap sebelumnya), LaporanKegiatan.tsx (2)
```
src/app/(mobile)/pengawas/laporan/page.tsx
src/app/(mobile)/pengawas/penilaian/page.tsx
src/app/(main)/kegiatan/[id]/VerifikasiPanel.tsx
src/app/(main)/kegiatan/[id]/PenilaianPanel.tsx
src/app/(main)/kegiatan/[id]/RingkasanPenilaian.tsx
src/app/(main)/Bintang.tsx
src/app/(mobile)/petugas/laporan/LaporanKegiatan.tsx
```

### [ ] Tahap 16: Petugas: beranda dan pulsa
confirm(): tidak ada
```
src/app/(mobile)/petugas/page.tsx
src/app/(mobile)/petugas/pulsa/page.tsx
src/app/(mobile)/SuratTugasSaya.tsx
src/app/(mobile)/PulsaBeranda.tsx
src/app/(mobile)/PulsaKartu.tsx
```

### [ ] Tahap 17: Petugas: detail tugas lapangan
confirm(): page.tsx (3), PetugasUpdating.tsx (2), SampelFotoPanel.tsx (1, sudah dihitung di tahap sebelumnya)
```
src/app/(mobile)/petugas/[id]/page.tsx
src/app/(mobile)/petugas/[id]/PetugasUpdating.tsx
src/app/(main)/kegiatan/[id]/SampelFotoPanel.tsx
src/app/(main)/kegiatan/[id]/FotoThumb.tsx
```

### [ ] Tahap 18: Laporan perjadin
confirm(): LaporanKegiatan.tsx (2, sudah dihitung di tahap sebelumnya), PerjadinFotoPanel.tsx (1)
```
src/app/(mobile)/petugas/laporan/page.tsx
src/app/(mobile)/petugas/laporan/[id]/page.tsx
src/app/(mobile)/petugas/laporan/LaporanKegiatan.tsx
src/app/(mobile)/petugas/laporan/[id]/LaporanWizard.tsx
src/app/(mobile)/petugas/laporan/[id]/PerjadinFotoPanel.tsx
src/app/(mobile)/petugas/laporan/DokumenLainModal.tsx
src/app/(mobile)/petugas/laporan/PreviewCetakModal.tsx
```
