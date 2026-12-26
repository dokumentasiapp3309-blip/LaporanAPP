# BACKLOG OPTIMASI: PANDU
PANDU = Pencatatan Administrasi, Monitoring, & Dokumentasi.
Dibuat 26 Desember 2026. Perbarui file ini di akhir setiap langkah.

## Cara pakai (berlaku di akun mana pun)
Buka chat baru. Lampirkan file ini, zip `src` TERBARU, `package.json`, `tsconfig.json`
(dan `schema.sql`, `migrations/`, `next.config.*` bila langkahnya menyentuh itu). Lalu kirim:

> Baca BACKLOG_OPTIMASI.md. Kerjakan langkah [kode] saja.
> Usulkan dulu tanpa kode, tunggu saya ACC. Setelah selesai, perbarui file backlog.

Satu langkah = satu chat. Hasil: satu zip berisi file yang berubah dengan struktur folder proyek.

## Konteks
- Next.js 16.5.3 App Router, React 19, TypeScript, Tailwind v4, Supabase, Google Drive/Docs.
- Hosting: Vercel Hobby + Supabase Free. Tanpa Realtime dan tanpa polling cepat.
- Pengguna di Indonesia. Vercel: `iad1` (Washington). Supabase: `eu-west-1` (Irlandia).
- Temuan di bawah berasal dari membaca kode, BELUM diukur.

## Aturan wajib
- Jangan ubah logika bisnis, hak akses, dan URL. Perubahan kontrak API, skema database,
  atau middleware hanya bila langkahnya memerlukan, dan minta ACC dulu.
- `cacheComponents` dan `partialPrefetching` tetap; tanpa `export const dynamic/revalidate`.
- Ukur sebelum dan sesudah (lihat A0). Cek `npx tsc --noEmit` dan `npm run build`.

## Belum selesai dari pekerjaan sebelumnya
- [ ] Pasang berurutan: `ux_tahap18.zip`, `_revisi`, `_revisi2`, lalu `pandu_logo.zip`.
- [ ] `npm run build` dan uji di browser (HP dan desktop) untuk tiap peran.

## D1. Hapus laporan yang batal
- [x] **Kode selesai 26 Des** (`d1.zip`, dipasang sesudah `perbaikan_kuota.zip`). `tsc` dan `npm run build` lolos. Belum diuji di browser.
- Aturan (di-ACC): Admin atau Ketua Tim kegiatan itu (`ketua_tim_id`) menghapus laporan Diajukan/Revisi/Disetujui lewat panel Nomor SPD (Tahap 4); petugas tetap hanya Draf miliknya; kegiatan arsip ditolak.
- Laporan bernomor SPD boleh dihapus (nomor tampil di konfirmasi). Dokumen SPJ ikut terhapus, file Drive ke Sampah.
- Tanpa perubahan skema atau URL. Tidak ada jejak penghapusan (lihat C2). Rekap translok yang sudah jadi harus dibuat ulang manual.
- [x] Deploy dan uji: berhasil (26 Des).
  - hapus laporan Disetujui yang punya foto, SPD, dan SPJ; kuota dan tanggal petugas bebas lagi; file ada di Sampah Drive;
  - petugas, Operator, dan Viewer tidak melihat tombol (Admin dan Ketua Tim kegiatan melihat); petugas masih bisa menghapus Draf.

## Perlu dicek pemilik
- [x] Pasang `perbaikan_kuota.zip` lalu uji: kuota 1 di kegiatan A dan masih ada di B; sesudah mengajukan di A, tombol hilang dan tautan ke B muncul.
- [ ] Cek laporan yang mungkin nyasar ke kegiatan lain akibat bug lama.
- [ ] Vercel Firewall: rate limit `/api/berkas` sudah di-Publish?
- [ ] Drive: folder utama dan induknya tidak dibagikan publik.

## Fase A: kecepatan, dampak terbesar

### [x] A0. Catat ukuran awal
Di Chrome DevTools > Network (tanpa cache, Fast 4G), catat waktu dan ukuran untuk:
login, dashboard, detail kegiatan, monitoring, Cari Mitra.

Satuan detik. Diukur 26 Des 2026 di URL Vercel, akun Admin, Fast 4G, Disable cache, region `iad1`,
satu kali per halaman. "Login" = memuat halaman login (bukan proses masuk). Bandingkan angka Finish.

| Halaman | Finish `iad1` | DOMContentLoaded | Load | Finish sesudah A1 | Finish sesudah A2 | Finish sesudah A3 |
|---|---|---|---|---|---|---|
| Login | 1,40 | 0,56 | 0,88 | 1,45 | 1,46 | 1,40 |
| Dashboard | 6,36 | 1,77 | 1,82 | 2,57 | 2,30 | 2,43 |
| Detail kegiatan | 9,82 | 2,80 | 2,83 | 3,14 | 3,22 | 3,07 |
| Monitoring | 4,74 | 1,61 | 1,69 | 1,95 | 1,81 | 1,50 |
| Cari Mitra | 6,13 | 1,40 | 1,55 | 2,29 | 2,17 | 1,95 |

### [x] A1. Dekatkan server ke database (tanpa ubah kode)
Vercel > Project > Settings > Functions > Function Region: pilih **Dublin (`dub1`)**, lalu Redeploy.
Alasan: satu permintaan menjalankan banyak query, dan tiap query saat ini menyeberangi Atlantik.
Bisa dikembalikan ke `iad1` kapan saja.

### [x] A2. Query hak akses dijalankan bersamaan
- `src/lib/auth.ts` (`getKegiatanHak`): kegiatan, `kegiatan_role`, dan dua cek `penugasan_petugas`
  saat ini berurutan. Gabungkan dengan `Promise.all`; hasil harus identik.
- Cek juga pemanggilan ganda `getAkunAktif` dalam satu permintaan.
- **Selesai 26 Des** (`a2.zip`). `getKegiatanHak`: 5 gelombang query menjadi 1.
  `api/kegiatan/progres`: akun dibaca sekali. Sudah di-deploy, uji 404 lolos.
  Selisih waktu terhadap A1 kecil, masih dalam naik-turun pengukuran.

### [x] A3. API daftar kegiatan dan API yang sering dibuka
- `src/app/api/kegiatan/route.ts` (GET): role, penugasan, nama, anggaran, dan hitungan status
  berurutan. Jalankan bersamaan yang tidak saling bergantung.
- Terapkan pola yang sama pada API detail kegiatan, monitoring, perjadin, dan ringkasan.
- Detail kegiatan memanggil `GET perjadin` (daftar penuh) hanya untuk menghitung laporan yang menunggu
  persetujuan, dan pengguna melihatnya terpanggil tiap ganti tab (sekitar 0,7 dtk). Cari pemicunya,
  lalu buat mode ringan yang hanya mengembalikan jumlah (tambahan kontrak API, minta ACC).

- Temuan saat A2: `lib/perjadin-akses.ts` membaca ulang baris `kegiatan` yang sudah dikembalikan
  `getKegiatanHak`; `api/kegiatan/[id]` (GET) dan konteks `api/kegiatan/[id]/penilaian` masih berurutan.
- **Status 26 Des:** kode selesai (`a3.zip`, dipasang sesudah `a2.zip`). Sudah di-deploy, uji lolos, dan diukur.
  Jumlah laporan menunggu kini ikut di `api/kegiatan/progres?menunggu=1` (bukan di API detail, karena halaman
  detail tidak memanggilnya). Penghitung tidak dipicu oleh ganti tahap; pemicunya buka halaman,
  sesudah menyimpan, dan kembali ke tab browser.
- Sisa untuk A4: di Tahap 4, `VerifikasiPanel` dan `SpdPanel` masing-masing memanggil `GET perjadin` penuh,
  dan panel dimuat ulang tiap ganti tahap.

### [-] A4. Tampilkan data lama dulu, perbarui di belakang (DIBATALKAN 26 Des: manfaat kecil, risiko bug)
- Cache ringan di memori per pengguna untuk dashboard, detail kegiatan, dan monitoring.
- Kosongkan saat logout, ganti tampilan, dan sesudah menyimpan.
- Skeleton hanya saat belum ada data sama sekali.

### [ ] A5. Cari Mitra (sama dengan 17.6)
`api/mitra` menarik seluruh pengguna, profil, dan nilai ke memori sebelum membagi halaman.
Pindahkan filter dan paginasi ke SQL/RPC. Hasil filter, nilai, dan unduhan Excel harus sama.

### [x] A6. Foto (bagian dari 17.4)
- **Kode selesai 26 Des** (`a6.zip`, dipasang sesudah `b3.zip`). `tsc` dan build lolos. Belum diuji dengan Drive asli.
  - Kotak kecil memakai `ukuran=kecil` (~400px) tanpa jatuh ke foto penuh; MIME asli; cache `private` 7 hari; kompresi foto baru 0,6 MB / 1600px.
  - Bundel tidak diubah (`next/dynamic` dinilai kecil manfaatnya).
  - [x] Deploy dan uji berhasil (26 Des). Dicek: kotak foto di laporan, verifikasi, pulsa, sampel, galeri (termasuk foto yang baru diunggah), dan unduh ZIP galeri.

### [ ] A7. (Opsional, sesudah A1-A4) Pindah ke Singapura
Supabase `ap-southeast-1` + Vercel `sin1`: server dan database dekat dengan pengguna.
Perlu proyek Supabase baru, pindah skema, data, dan variabel lingkungan. Wajib cadangan data,
uji di proyek baru dulu, dan jadwalkan saat tidak dipakai. Kerjakan bila setelah A4 masih lambat.

## Fase B: keamanan (tidak mempercepat, tetapi penting)
- [x] B1 (17.3): file Drive privat, dibuka lewat `api/berkas` dengan tautan bertanda tangan (6-12 jam, per pengguna).
  - **Kode selesai 26 Des** (`b1.zip`). `tsc`, build, dan uji tanda tangan lolos. Sudah di-deploy, diuji dengan Drive asli: lolos (26 Des).
  - [x] Deploy, lalu uji: dokumen, foto, surat tugas, daftar hadir, rekap, SPJ berfoto, unduh massal, tiap peran.
  - [x] Jalankan `scripts/tutup-akses-publik.mjs` (simulasi, lalu `--terapkan`). Simpan file log.
  - [ ] Cek manual: folder utama Drive dan induknya tidak dibagikan publik.
  - Pantau kuota Vercel **Fast Origin Transfer** (10 GB; unduhan file kini lewat server).
  - [ ] Vercel Firewall: rate limit `/api/berkas`, 300 per 10 menit per IP (dipilih karena aplikasi internal; kuota harian per pengguna tidak dibuat).
- [x] B2 (17.1): `xlsx` 0.20.3 dari `vendor/`; batas unggah Excel 4 MB. **Kode selesai 26 Des** (`b2.zip`).
  - `tsc`, build, dan perbandingan baca/tulis Excel 0.18.5 vs 0.20.3 (file buatan uji) sama persis.
  - [x] Uji sukses (26 Des). `npm install` (perbarui `package-lock.json`), deploy, uji impor dan unduh Excel dengan file asli.
- [x] B3 (17.2): batas login dan pencabutan sesi. **Kode selesai 26 Des** (`b3.zip`, dipasang sesudah `d1.zip`).
  - 5 percobaan per 15 menit per ID+IP. Sesi mati bila password diganti/direset atau status aktif berubah.
  - `tsc`, build, migrasi (Postgres lokal), dan alur sesi dicabut (database tiruan) lolos. 
  - [x] Migrasi dan deploy, uji lolos (26 Des). Sudah dijalankan: Lalu uji login salah 6 kali, reset password, nonaktifkan akun, ikon mata.
  - Sisa risiko: password awal/reset `123456`.
- [ ] B4 (17.5, 17.7): validasi input, bug kecil, dokumen tidak konsisten. **Kode selesai 26 Des** (`b4.zip`, sesudah `b2.zip`).
  - Cek UUID; hapus kegiatan ditolak bila ada `updating_sls`; peringatan `ambilSemua`; nomor baris impor pengguna; tanggal WIB (`lib/tanggal.ts`); pesan migrasi; cookie `app_tampilan` httpOnly.
  - `tsc` dan build lolos (build uji memakai `xlsx` 0.18.5 karena `vendor/` tidak dilampirkan).
  - `nama_rapi` sudah bersih (dicek di SQL Editor). Tidak dikerjakan: batas unik foto sampel; `BACKLOG_00_INDEX.md` (tidak dilampirkan).
  - [x] Deploy dan uji berhasil (26 Des).

## Fase C: kenyamanan dan fitur (rincian di file backlog 18-21, lampirkan bila dikerjakan)
- [x] C1 (19): draf otomatis form laporan perjadin di perangkat + saran uraian kegiatan.
  - **Kode selesai 26 Des** (`c1.zip`, dipasang sesudah `b1.zip`). `tsc`, build, dan uji `lib/draf.ts` lolos. Belum diuji di browser.
  - Draf: per pengguna, 7 hari, dihapus saat disimpan/dibuang/logout. Saran: 3 huruf, maksimal 5, dari laporan yang diajukan (tetap ada sesudah logout).
  - Kontrak API: `GET perjadin` opsi ditambah `uid` (di-ACC). Rincian file backlog 19 belum dicocokkan.
  - [x] Deploy dan uji: berhasil.
- [ ] C2 (18): audit log. Lampirkan file backlog 18.
  - [x] 18.1 + 18.2 **kode selesai 26 Des** (`c2a.zip`, sesudah `b4.zip`): migrasi `p8-12-audit-log.sql`, `lib/audit.ts`, pencatatan login, password, aksi Admin, impor mitra. `tsc`, build, migrasi (Postgres lokal), uji tiruan `audit.ts` lolos.
  - Filter/paginasi (bagian 18.1) dikerjakan bersama 18.4. Retensi 180 hari otomatis (sesekali saat menulis). Login gagal hanya untuk akun yang ada.
  - [x] Migrasi, deploy, dan uji berhasil (26 Des).
  - [x] 18.3 **kode selesai 26 Des** (`c3.zip`, sesudah `c2a.zip`): aksi kegiatan dan ubah data mitra. `tsc` dan build lolos.
    - Sengaja tidak dicatat: unggah/hapus foto perjadin dan sampel, unggah bukti pulsa, status sampel/pendataan oleh petugas, simpan draf laporan, profil sendiri, ganti tampilan.
    - Keterbatasan: simpan nomor SPD yang gagal di tengah tidak tercatat.
    - [x] Deploy dan uji berhasil (26 Des).
  - [x] 18.4 **kode selesai 26 Des** (`c4.zip`, sesudah `c3.zip`): `/admin/audit`, filter, ekspor XLSX/CSV (maks 5.000 baris, aman dari rumus), pangkas (min. 90 hari). `tsc` dan build lolos.
    - Kode aksi baru harus ditambahkan juga di `lib/audit-aksi.ts`.
    - [ ] Deploy dan uji.
- [ ] C3 (20): notifikasi dalam aplikasi, tanpa polling cepat. Migrasi `p8-13`.
- [ ] C4 (21): dokumentasi foto umum tanpa sampel. Migrasi `p8-14`.

## Urutan
A0-A3, B1, C1, D1 selesai; A4 dibatalkan; B3 dan A6 selesai; B2, B4, C2 18.1-18.3 selesai; 18.4 menunggu uji; lalu C3 (lampirkan file backlog 20). A5 belum dikerjakan.
A0 > A1 > A2 > A3 > B1 > C1 > A4 > A5 > A6 > B2 > B3 > B4 > C2 > C3 > C4. A7 bila masih perlu.

## Catatan lain
- Vercel Hobby ditujukan untuk pemakaian non-komersial. Cek ketentuannya bila dipakai resmi di kantor.

## Riwayat
| Tanggal | Langkah | Hasil / file |
|---|---|---|
| 26 Des 2026 | A2 | `a2.zip`: `lib/auth.ts`, `api/kegiatan/progres/route.ts`. Uji tiruan 2400 kasus hak akses: sama. Deploy Vercel dan uji 404 lolos. |
| 26 Des 2026 | A3 | `a3.zip`. Uji tiruan 5400 respons API lama vs baru: sama; hitungan menunggu cocok (1397 cek). Deploy, uji, dan ukur lolos. |
| 26 Des 2026 | B1 | `b1.zip`: `lib/berkas.ts` dan `api/berkas` (baru), API penghasil tautan, `lib/drive.ts`, `lib/docgen.ts`, `lib/unduh-drive.ts`, `SuratTugasPanel.tsx`, skrip akses lama. |
| 26 Des 2026 | C1 | `c1.zip`: `lib/draf.ts` (baru), `LaporanWizard.tsx`, `api/kegiatan/[id]/perjadin/route.ts`, `MobileShell.tsx`, `AppShell.tsx`. |
| 26 Des 2026 | Bug | `perbaikan_kuota.zip`: tombol Buat laporan hanya bila kuota kegiatan itu masih ada (dulu laporan bisa masuk ke kegiatan lain tanpa terlihat); judul form mengikuti kegiatan tujuan; teks "jatah" menjadi "kuota". Belum diuji di browser. |
| 26 Des 2026 | D1 | `d1.zip`: `api/kegiatan/[id]/perjadin/route.ts`, `kegiatan/[id]/SpdPanel.tsx`, `kegiatan/[id]/KegiatanDetailClient.tsx`, `lib/perjadin-akses.ts`. Hak hapus dibatasi Admin + Ketua Tim kegiatan. |
| 26 Des 2026 | B3 | `b3.zip`: migrasi p8-11, `lib/auth.ts`, login, `sesi-habis` (baru), `middleware.ts`, halaman pengalihan, `KolomPassword.tsx` (ikon mata). |
| 26 Des 2026 | A6 | `a6.zip`: `lib/foto-respons.ts` (baru), rute foto sampel/perjadin/pulsa, `VerifikasiPanel.tsx`, `LaporanKegiatan.tsx`, `lib/sampel-foto.ts`. |
| 26 Des 2026 | B2 | `b2.zip`: `vendor/xlsx-0.20.3.tgz`, `package.json`, `lib/excel.ts`, impor anggaran. |
| 26 Des 2026 | B4 | `b4.zip`: API admin, reset password, kegiatan, penilaian, perjadin, tampilan; `lib/excel.ts`, `lib/supabase-util.ts`, `lib/tanggal.ts` (baru), `SuratTugasPanel.tsx`. |
| 26 Des 2026 | C2 (18.1-18.2) | `c2a.zip`: `migrations/p8-12-audit-log.sql`, `lib/audit.ts` (baru), `lib/auth.ts`, API auth, admin, impor mitra. |
| 26 Des 2026 | C2 (18.3) | `c3.zip`: rute `api/kegiatan/**` dan `api/mitra/[id]`. |
| 26 Des 2026 | C2 (18.4) | `c4.zip`: `app/(main)/admin/audit/`, `api/admin/audit/`, `lib/audit-aksi.ts`, `lib/audit-akses.ts`, `AppShell.tsx`. |
