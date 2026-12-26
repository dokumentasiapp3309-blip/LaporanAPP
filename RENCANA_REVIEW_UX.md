# Rencana Review UX dengan Gemini (1 tahap = 1 chat)

## Cara kerja tiap tahap
1. Jalankan `node kumpulkan.mjs <nomor>` di root proyek. Hasilnya `review/tahap-<nomor>.txt`.
2. Ambil screenshot: desktop dan 360px; keadaan kosong, terisi, error; setiap modal terbuka; tiap peran yang berbeda. Samarkan nama, nomor HP, NIK, dan rekening.
3. Chat baru di Gemini: lampirkan PANDUAN UI (hasil tahap 0), file tahap, screenshot, lalu tempel PROMPT.
4. Buat branch git baru. Minta usulan dulu; setelah Anda setuju, baru minta kode.
5. Terapkan, jalankan `npx tsc --noEmit` dan `npm run build`, uji, lalu commit sebelum lanjut.
6. Tambahkan keputusan baru ke PANDUAN UI (maksimal 1-2 halaman).

## PROMPT (tempel di tiap chat)
```text
Anda reviewer UX dan engineer Next.js 16 (App Router) + Tailwind v4.
Tahap: [nomor dan nama]. Pengguna halaman ini: [peran], tugas utamanya: [tugas].
Yang membingungkan menurut saya: [isi].
Layout boleh dirombak sangat bebas, termasuk cara menu ditampilkan, susunan
menu, letak elemen, dan urutan langkah di layar. URL halaman tetap, dan syarat
tampil menu per peran harus sama persis. Tujuan: pengguna langsung tahu sedang di langkah mana
dan apa yang harus dilakukan berikutnya.
DILARANG: mengubah API (URL, method, body), skema database, logika bisnis, hak akses;
menambah export dynamic/revalidate; menghapus <Suspense> atau guard; menambah library
tanpa izin. Jangan mengarang file atau fungsi yang tidak dilampirkan; minta jika perlu.
Ikuti PANDUAN UI. Tema terang, warna status tetap, target sentuh minimal 44px.

Langkah 1 (JANGAN tulis kode dulu):
a. Daftar semua fitur, tombol, dan modal yang ada sekarang.
b. Masalah UX, urut dari yang paling mengganggu.
c. Usulan layout baru (sketsa teks, desktop dan mobile) dan alur modal.
d. Tabel "aksi lama -> letak baru" agar tidak ada yang hilang.
e. Pertanyaan yang perlu saya jawab.
Langkah 2 (setelah saya setuju): kode UTUH hanya untuk file yang berubah, tanpa
"// ...kode lain tetap sama". Kerjakan per 1-2 file, tunggu saya bilang "lanjut".
Di akhir: cocokkan lagi dengan tabel aksi dan sebutkan yang perlu diuji.
```

## Khusus tahap 0
Lampirkan screenshot menu dari keempat peran. Minta 2-3 alternatif navigasi
(misalnya sidebar, menu atas, beranda berbasis tugas), pilih satu, baru buat kode.

## Standar awal (dimatangkan di tahap 0)
- Satu tombol utama per layar; aksi lain bergaya sekunder, bahaya berwarna merah. Tidak ada aksi berupa teks polos.
- Label tombol berupa kata kerja: "Cetak SPD", bukan "Proses".
- Alur bertahap menampilkan "Langkah 2 dari 5" dan tombol "Lanjut".
- Modal: judul, isi, tombol di bawah; layar penuh atau bottom sheet di HP; bisa ditutup dengan Escape.
- Ganti confirm()/alert() bawaan browser dengan satu dialog konfirmasi seragam.
- Keadaan kosong menjelaskan langkah berikutnya.

## Komponen bersama (ubah sekali, berdampak ke banyak halaman)
FotoThumb, Bintang, MonitoringChart, ProgresKomponen, LaporanKegiatan, LaporanWizard, VerifikasiPanel, PenilaianPanel, ProfilForm. Jangan ubah props tanpa mengecek semua pemakainya.

## Tahapan
Urutan: fondasi, masuk, Admin, Ketua tim, Pengawas, Petugas lapangan.
LaporanKegiatan dan LaporanWizard dipakai Pengawas dan Petugas: saat tahap Petugas, uji ulang halaman Laporan Pengawas.


## SEMUA PERAN

### Tahap 0: Fondasi semua peran: navigasi, susunan menu, tombol, modal (hasilkan PANDUAN UI)
Sekitar 42 KB.
```files
src/app/globals.css
src/app/layout.tsx
src/app/(main)/layout.tsx
src/app/(main)/AppShell.tsx
src/app/(mobile)/layout.tsx
src/app/(mobile)/MobileShell.tsx
src/middleware.ts
```

### Tahap 1: Masuk, pilih tampilan, profil
Sekitar 24 KB.
```files
src/app/page.tsx
src/app/(auth)/login/page.tsx
src/app/(auth)/ganti-password/page.tsx
src/app/(mobile)/tampilan/page.tsx
src/app/(mobile)/profil/page.tsx
src/app/(mobile)/profil/ProfilForm.tsx
```

## ADMIN

### Tahap 2: Dashboard
Sekitar 84 KB.
```files
src/app/(main)/dashboard/page.tsx
src/app/(main)/dashboard/DashboardClient.tsx
src/app/(main)/dashboard/RekapNilaiPanel.tsx
src/app/(main)/dashboard/PulsaPengaturan.tsx
src/app/(main)/Bintang.tsx
```

### Tahap 3: Admin: petugas dan instansi
Sekitar 54 KB.
```files
src/app/(main)/admin/users/page.tsx
src/app/(main)/admin/users/UsersClient.tsx
src/app/(main)/admin/users/MitraImporPanel.tsx
src/app/(main)/admin/users/JabatanMassal.tsx
src/app/(main)/admin/instansi/page.tsx
src/app/(main)/admin/instansi/InstansiForm.tsx
```

### Tahap 4: Admin: Sub SLS, anggaran, indikator, jenis pertemuan
Sekitar 57 KB.
```files
src/app/(main)/admin/sub-sls/page.tsx
src/app/(main)/admin/sub-sls/SubSlsClient.tsx
src/app/(main)/admin/anggaran/page.tsx
src/app/(main)/admin/anggaran/AnggaranClient.tsx
src/app/(main)/admin/indikator/page.tsx
src/app/(main)/admin/indikator/IndikatorClient.tsx
src/app/(main)/admin/jenis-pertemuan/page.tsx
src/app/(main)/admin/jenis-pertemuan/JenisPertemuanClient.tsx
```

### Tahap 5: Admin: template dan upload
Sekitar 34 KB.
```files
src/app/(main)/admin/template/page.tsx
src/app/(main)/admin/template/TemplateClient.tsx
src/app/(main)/admin/template/KatalogField.tsx
src/app/(main)/admin/template/PeriksaTemplate.tsx
```

## KETUA TIM

### Tahap 6: Daftar kegiatan dan monitoring umum
Sekitar 55 KB.
```files
src/app/(main)/kegiatan/page.tsx
src/app/(main)/kegiatan/KegiatanProgresClient.tsx
src/app/(main)/kegiatan/ProgresKomponen.tsx
src/app/(main)/monitoring/page.tsx
src/app/(main)/kegiatan/MonitoringTab.tsx
src/app/(main)/kegiatan/MonitoringChart.tsx
```

### Tahap 7: Detail kegiatan: navigasi tahap (terpenting)
Sekitar 79 KB.
```files
src/app/(main)/kegiatan/[id]/page.tsx
src/app/(main)/kegiatan/[id]/KegiatanDetailClient.tsx
src/app/(main)/kegiatan/ProgresKomponen.tsx
src/lib/validators.ts
```

### Tahap 8: Tab Alokasi: penugasan dan pembagian
Sekitar 74 KB.
```files
src/app/(main)/kegiatan/[id]/PenugasanPanel.tsx
src/app/(main)/kegiatan/[id]/AlokasiForm.tsx
src/app/(main)/kegiatan/[id]/PilihOrang.tsx
src/app/(main)/kegiatan/[id]/isian-tugas.tsx
src/app/(main)/kegiatan/[id]/UpdatingPanel.tsx
src/app/(main)/kegiatan/[id]/BagiSlsMassal.tsx
```

### Tahap 9: Tahap 2 Persiapan: surat tugas dan sampel
Sekitar 54 KB.
```files
src/app/(main)/kegiatan/[id]/SuratTugasPanel.tsx
src/app/(main)/kegiatan/[id]/SampelPanel.tsx
src/app/(main)/kegiatan/[id]/AlokasiSampelModal.tsx
```

### Tahap 10: Tahap 1 dan 3: sesi, daftar hadir, sampel lapangan
Sekitar 80 KB.
```files
src/app/(main)/kegiatan/[id]/SesiPanel.tsx
src/app/(main)/kegiatan/[id]/DaftarHadir.tsx
src/app/(main)/kegiatan/[id]/SampelTugasPanel.tsx
src/app/(main)/kegiatan/[id]/AntreanPengalihanPanel.tsx
src/app/(main)/kegiatan/[id]/SampelFotoPanel.tsx
src/app/(main)/kegiatan/[id]/FotoThumb.tsx
```

### Tahap 11: Tahap 4 dan 5, Cetak, Pulsa
Sekitar 78 KB.
```files
src/app/(main)/kegiatan/[id]/VerifikasiPanel.tsx
src/app/(main)/kegiatan/[id]/SpdPanel.tsx
src/app/(main)/kegiatan/[id]/RekapTranslokPanel.tsx
src/app/(main)/kegiatan/[id]/CetakPanel.tsx
src/app/(main)/kegiatan/[id]/PulsaPanel.tsx
src/app/(main)/kegiatan/[id]/PenilaianPanel.tsx
src/app/(main)/kegiatan/[id]/RingkasanPenilaian.tsx
```

### Tahap 12: Monitoring per kegiatan dan galeri
Sekitar 83 KB.
```files
src/app/(main)/kegiatan/[id]/monitoring/page.tsx
src/app/(main)/kegiatan/[id]/MonitoringKegiatanClient.tsx
src/app/(main)/kegiatan/[id]/MonitoringPilihan.tsx
src/app/(main)/kegiatan/[id]/MonitoringUpdatingClient.tsx
src/app/(main)/kegiatan/[id]/galeri/page.tsx
src/app/(main)/kegiatan/[id]/galeri/GaleriClient.tsx
src/app/(main)/kegiatan/[id]/FotoThumb.tsx
src/app/(main)/kegiatan/MonitoringChart.tsx
```

### Tahap 13: Cari mitra
Sekitar 26 KB.
```files
src/app/(main)/mitra/page.tsx
src/app/(main)/mitra/MitraClient.tsx
src/app/(main)/mitra/MitraModal.tsx
src/app/(mobile)/profil/ProfilForm.tsx
```

## PENGAWAS

### Tahap 14: Pengawas: beranda dan monitoring
Sekitar 52 KB.
```files
src/app/(mobile)/pengawas/page.tsx
src/app/(mobile)/pengawas/[id]/page.tsx
src/app/(main)/kegiatan/[id]/AntreanPengalihanPanel.tsx
src/app/(main)/kegiatan/MonitoringChart.tsx
```

### Tahap 15: Pengawas: verifikasi dan penilaian
Sekitar 63 KB.
```files
src/app/(mobile)/pengawas/laporan/page.tsx
src/app/(mobile)/pengawas/penilaian/page.tsx
src/app/(main)/kegiatan/[id]/VerifikasiPanel.tsx
src/app/(main)/kegiatan/[id]/PenilaianPanel.tsx
src/app/(main)/kegiatan/[id]/RingkasanPenilaian.tsx
src/app/(main)/Bintang.tsx
src/app/(mobile)/petugas/laporan/LaporanKegiatan.tsx
```

## PETUGAS LAPANGAN

### Tahap 16: Petugas: beranda dan pulsa
Sekitar 17 KB.
```files
src/app/(mobile)/petugas/page.tsx
src/app/(mobile)/petugas/pulsa/page.tsx
src/app/(mobile)/SuratTugasSaya.tsx
src/app/(mobile)/PulsaBeranda.tsx
src/app/(mobile)/PulsaKartu.tsx
```

### Tahap 17: Petugas: detail tugas lapangan
Sekitar 50 KB.
```files
src/app/(mobile)/petugas/[id]/page.tsx
src/app/(mobile)/petugas/[id]/PetugasUpdating.tsx
src/app/(main)/kegiatan/[id]/SampelFotoPanel.tsx
src/app/(main)/kegiatan/[id]/FotoThumb.tsx
```

### Tahap 18: Laporan perjadin
Sekitar 70 KB.
```files
src/app/(mobile)/petugas/laporan/page.tsx
src/app/(mobile)/petugas/laporan/[id]/page.tsx
src/app/(mobile)/petugas/laporan/LaporanKegiatan.tsx
src/app/(mobile)/petugas/laporan/[id]/LaporanWizard.tsx
src/app/(mobile)/petugas/laporan/[id]/PerjadinFotoPanel.tsx
src/app/(mobile)/petugas/laporan/DokumenLainModal.tsx
src/app/(mobile)/petugas/laporan/PreviewCetakModal.tsx
```
