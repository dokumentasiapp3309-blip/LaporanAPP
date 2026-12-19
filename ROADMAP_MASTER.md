# ROADMAP MASTER — Aplikasi Perkantoran & Manajemen Kegiatan Lapangan

> **Dokumen Sumber Kebenaran (Single Source of Truth)** untuk handoff lintas akun & lintas chat **Claude (paket gratis)**.
> Jangan tempel seluruh kode ke chat baru. Lampirkan **file ini** + **file kode yang relevan saja** + sebutkan **1 Task ID mikro**.

## 0. Status Proyek & Protokol Handoff (Hemat Token)

| Field | Nilai Saat Ini | 
| ----- | ----- | 
| **Versi Dokumen** | `v1.1-final` (19 Desember 2026 — Telah diaudit lengkap) | 
| **Stack Aplikasi** | **Vercel (Next.js App Router, TypeScript, Tailwind) + Supabase (PostgreSQL) + Google Drive API & Google Docs API** | 
| **Library Kunci** | `bcryptjs` (hash password aman di Vercel), `jose` (signed HTTP-only cookie), `googleapis` (Drive/Docs), `xlsx` (Excel import/export), `browser-image-compression` (kompres foto client-side) | 
| **Autentikasi** | Login **ID (`NIP` / `ID Sobat`)**, password awal **`123456`**, wajib ganti saat login pertama, Admin punya tombol **Reset ke `123456`**. **Sesi persisten** di browser (HTTP-only cookie 90 hari) sampai user klik **Logout**. | 
| **Isolasi Akses Data** | **Admin**: penuh. **Ketua Tim & Operator**: hanya kegiatan miliknya/ditugaskan. **Pengawas**: hanya binaan. **Petugas**: hanya miliknya. | 
| **Arsip & Ganti Tahun** | Ketua Tim hanya bisa **arsip** (`ARSIP`), hanya Admin yang bisa hapus permanen. Admin punya **Tahun Aktif** & tombol **Arsipkan Kegiatan Tahun Sebelumnya** (tetap bisa dilihat di tab Arsip, tersembunyi di halaman utama). | 
| **Storage & Template** | Google Drive biasa (**OAuth2 Refresh Token** 1 akun penyimpan, izin `anyone with link can view`). Template Google Docs (`{{placeholder}}`) → Export **PDF**, **DOCX**, dan **Excel (`.xlsx`)** khusus Rekap Translok. | 
| **Tanda Tangan** | Tanda tangan basah (ruang kosong di template). | 
| **Fase Aktif** | `Phase 1 — Fondasi Proyek & Integrasi Google` | 
| **Task ID Berikutnya** | `P1.3` | 

### Aturan Pengiriman File (Wajib)

Setiap task yang menghasilkan atau mengubah file kode, Claude **WAJIB**:

1. Menulis semua file dengan path persis sesuai Bagian 1.1 (dimulai dari `src/`).
2. Membuat **SATU file zip** bernama `<TaskID>-<singkatan>.zip` (contoh: `p1-3-drive.zip`), berisi hanya file yang baru/berubah di task itu, dengan struktur folder asli dari root proyek (isi zip diawali `src/`, atau `package.json` / `.env.example` bila berubah).
3. Memeriksa isi zip dengan `unzip -l` sebelum mengirim, lalu mengirim zip tersebut ke saya.
4. **TIDAK** mengirim file satu per satu. Cukup 1 zip.
5. Menyebutkan di jawaban: cara ekstrak (di root proyek) serta file mana yang menimpa file lama vs file baru.
6. Jika task mengubah file yang sudah ada, file lama tersebut dilampirkan di chat, dan zip berisi versi **lengkap** siap timpa (bukan potongan).

### Protokol Wajib di Akhir Setiap Chat Claude (Anti-Salah Copy-Paste)

Di akhir **setiap** sesi tugas, Claude **WAJIB** mengeluarkan **2 blok siap salin** berikut secara berurutan:

1. **Blok `[UPDATE ROADMAP]`** — langsung tempel/perbarui ke `ROADMAP_MASTER.md` (centang `[x]` pada task yang selesai dan ubah `Task ID Berikutnya`):

```text
[UPDATE ROADMAP]
- Task Selesai: <ID> (ubah [ ] menjadi [x] di Bagian 7)
- Task ID Berikutnya: <ID berikutnya>
- File/Modul Diubah: <path file persis>
- Fungsi Baru/Berubah: <nama fungsi> (input -> output)
- Perubahan Skema DB / Env: <tabel.kolom / nama env atau "Tidak ada">
- Catatan Kritis: <maks 2 kalimat>
```

2. **Blok `[PROMPT CHAT BERIKUTNYA]`** — tinggal *copy-paste* mentah ke chat Claude baru, lengkap dengan daftar file exact yang wajib dilampirkan:

```text
[PROMPT CHAT BERIKUTNYA]
Lampiran wajib:
- ROADMAP_MASTER.md (versi terbaru)
- <path file 1 yang perlu dilampirkan, atau "Tidak ada">

Prompt:
Baca ROADMAP_MASTER.md yang terlampir.
Fokus HANYA pada Task <ID berikutnya>. Jangan ubah arsitektur, nama file, atau nama env di luar dokumen.
Ikuti "Aturan Pengiriman File": kirim hasil sebagai 1 file zip sesuai struktur folder.
Di akhir jawaban, wajib berikan blok [UPDATE ROADMAP] dan [PROMPT CHAT BERIKUTNYA] (beserta daftar file lampiran wajib).
```

## 1. Standar Proyek (Wajib Konsisten di Semua Chat Claude)

### 1.1 Peta Folder & File Standar (Next.js App Router)

```
src/
├── app/
│   ├── (auth)/login/page.tsx               # Form login ID (NIP/ID Sobat) + password
│   ├── (auth)/ganti-password/page.tsx      # Wajib saat must_change_password = true
│   ├── (main)/dashboard/page.tsx           # Daftar kegiatan Tahun Aktif + tab Arsip
│   ├── (main)/admin/                       # Khusus ADMIN: instansi, users, sub-sls, tarif, anggaran, upload-default, template, indikator
│   ├── (main)/kegiatan/[id]/               # Detail kegiatan (tab: Pelatihan, Persiapan, Lapangan, Monitoring, Laporan, Penilaian)
│   └── api/                                # Route Handlers (REST JSON)
│       ├── auth/ (login, logout, change-password, reset-password)
│       ├── admin/ (instansi, users, import-excel, export-template, tarif, anggaran, arsip-tahun)
│       ├── kegiatan/ ([id], dokumen, daftar-hadir, penugasan, surat-tugas, sampel, monitoring, perjadin, spj, rekap-translok, penilaian)
│       └── drive/ (upload)
├── lib/
│   ├── supabase.ts                         # Client Supabase server-side (service_role)
│   ├── auth.ts                             # verifySession, createSession, checkKegiatanAccess
│   ├── drive.ts                            # getDriveClient, ensureDriveFolderTree, uploadFileToDrive
│   ├── docgen.ts                           # renderDocFromTemplate, formatRupiah, terbilangRupiah
│   ├── excel.ts                            # exportTemplateExcel, parseExcelFile, exportRekapTranslokExcel
│   └── validators.ts                       # Skema validasi Zod / helper validasi
└── middleware.ts                           # Cek cookie sesi & redirect login / ganti-password

```

### 1.2 Daftar Environment Variables Standar (`.env.local` & Vercel)

```
NEXT_PUBLIC_SUPABASE_URL=
SUPABASE_SERVICE_ROLE_KEY=
SESSION_SECRET=
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
GOOGLE_REFRESH_TOKEN=
GOOGLE_DRIVE_ROOT_FOLDER_ID=

```

> **Penting**: Jangan akses Supabase langsung dari browser menggunakan *anon key* untuk tabel sensitif. Semua query & mutasi lewat **Server Actions / API Route** dengan `SUPABASE_SERVICE_ROLE_KEY` setelah lolos `checkKegiatanAccess()` supaya keamanan isolasi data antar Ketua Tim/Operator terjamin 100%.

## 2. Keputusan Arsitektur & Aturan Bisnis Terkunci

 1. **Pelatihan/Brifing/Rapat vs Rapat Rutin**: Digabung dalam 1 modul & tabel `kegiatan` (`tipe_kegiatan`: `RAPAT_RUTIN` | `LAPANGAN`). `RAPAT_RUTIN` hanya membuka Tahap 1; `LAPANGAN` membuka Tahap 1–5.

 2. **Auth & Sesi Persisten**: Login `id_pegawai` (`NIP` / `ID Sobat`). Password awal `123456` (hash via `bcryptjs`), `must_change_password = true`. Admin bisa reset ke `123456`. Cookie sesi `jose` HTTP-only berlaku 90 hari sampai klik **Logout**.

 3. **Isolasi Akses (Strict Scoping)**:

    * **Admin**: akses penuh semua kegiatan & master data.

    * **Ketua Tim & Operator**: hanya kegiatan yang dibuatnya (`created_by` / `ketua_tim_id`) atau di mana ia terdaftar di `kegiatan_role`.

    * **Pengawas**: hanya petugas binaannya. **Petugas**: hanya data miliknya sendiri.

 4. **Arsip Kegiatan & Ganti Tahun**:

    * Ketua Tim tidak boleh hapus permanen, hanya **arsipkan** (`status_kegiatan = 'ARSIP'`). Hanya Admin yang dapat hapus permanen.

    * Halaman utama hanya menampilkan kegiatan `tahun_anggaran = pengaturan_instansi.tahun_aktif` dan `status_kegiatan != 'ARSIP'`.

    * Admin punya fitur **Ubah Tahun Aktif** & **Arsipkan Semua Kegiatan Tahun Sebelumnya** (`archiveKegiatanByYear`). Semua kegiatan lama tetap bisa dibuka (read-only/lihat) di tab **Arsip**.

 5. **Soft Delete Master Data**: `users`, `master_kecamatan`, `master_desa`, `master_sub_sls`, `master_tarif_transport`, `master_anggaran`, `master_indikator_nilai` memakai `is_aktif = false` jika sudah direferensikan oleh kegiatan/SPJ.

 6. **Hierarki Wilayah 16 Digit (`id_sub_sls`)**: `33` (Prov) + `09` (Kab) + `010` (Kec) + `001` (Desa) + `0004` (SLS) + `00` (Sub SLS). Diimport Admin via Excel; otomatis membentuk `master_kecamatan` & `master_desa`.

 7. **Import & Export Template Excel**: Tersedia untuk **Master Petugas/Users**, **Master Sub SLS 16 Digit**, **Master Anggaran**, dan **Sampel Lapangan** (`nks`, `no_urut_ruta`, `keterangan` opsional).

 8. **Monitoring & Ganti Sampel**:

    * Utama: **Global** (`% sudah` vs `% belum`) dan **Per Petugas** (penyebut = target `UTAMA`; `CADANGAN` dihitung hanya jika menggantikan `UTAMA`). Klik petugas → breakdown rinci.

    * Petugas boleh langsung mengganti `UTAMA` → `CADANGAN` di lapangan; riwayat pergantian tampil di monitoring Pengawas & Ketua Tim.

 9. **Surat Tugas (ST)**: Kolom lampiran seragam. `PER_ORANG`: nomor ST beda per orang. `LAMPIRAN`: nomor ST beda per kategori tugas (`PENGAWASAN`, `PENDATAAN`, `SUPERVISI`).

10. **Perjadin, Tarif 22 Kec & Paket SPJ**:

    * `no_spd`, `tgl_spd`, `tgl_kwitansi` manual. `kec_asal` default `Mojosongo`, `kec_tujuan` manual (22 kec).

    * `master_tarif_transport` saat ini flat **100.000** (siap berubah per jarak).

    * Rumus: `lama_hari = (tgl_kembali - tgl_berangkat) + 1`, `total_biaya = lama_hari * tarif_rp`.

    * Constraint unik `(tugas_id, perjadin_ke)` agar tidak ada laporan ganda, dan `perjadin_foto` dibatasi `1..5` foto.

    * **Rekap Translok**: format angka saja (`100.000`), TTD 3 pihak (**PPK**, **Bendahara**, **Pembuat Daftar** dari Ketua Tim/Operator). Tersedia **PDF, DOCX, dan Excel (`.xlsx`)**. Ketua Tim/Operator cetak kumulatif; Petugas cetak miliknya sendiri.

11. **Penilaian & Supervisi**: Skala bintang `1–10`, bobot sama, pertanyaan diatur dinamis oleh Admin.

12. **Drive & Limit Vercel**: OAuth2 Refresh Token (1 akun Drive biasa), izin `anyone with link can view`, kompresi foto *client-side* di browser.

## 3. Arsitektur Graph Relasi & Alur Data

```
flowchart TD
    M1["Master: Users (+NIK), Sub SLS 16-Digit (-> Kec & Desa), Tarif 22 Kec, Anggaran, Instansi (Tahun Aktif, Bendahara, PPK)"] --> K["Kegiatan (RAPAT_RUTIN / LAPANGAN)"]
    M2["Master: Jenis Upload, Indikator Nilai, Template Docs"] --> K
    K -->|"Default: Tahun Aktif & bukan ARSIP"| T1["Tahap 1: Pelatihan/Rapat + Daftar Hadir (Kosong/Terisi)"]
    K -->|"LAPANGAN"| T2["Tahap 2: Penugasan + ST (Per Orang / Lampiran) + Import Sampel (Template Excel)"]
    T2 --> T3["Tahap 3: Lapangan (Status Sampel, Ganti Utama->Cadangan, Foto Opsional/Wajib)"]
    T2 --> T4["Tahap 4: Perjadin (Maks 5 Foto) + SPD, Kwitansi, DP Riil, Pernyataan, Rekap Translok (PDF/DOCX/XLSX)"]
    T2 --> T5["Tahap 5: Supervisi & Penilaian (Skor 1-10, Bobot Sama)"]
    T3 --> D["Dashboard Global (% Sudah/Belum) & Per Petugas + Tab Arsip Tahun Lama"]
    T4 --> D
    T5 --> D

```

## 4. Skema Database Final Supabase (PostgreSQL — v1.1)

 1. **`pengaturan_instansi`** — `id` (INT PK=1), `nama_instansi`, `kode_prov` (`33`), `kode_kab` (`09`), `nama_kabupaten`, `tahun_aktif` (INT default `2026`), `bendahara_id` (FK→`users`), `ppk_id` (FK→`users`), `default_kec_asal_id` (FK→`master_kecamatan`), `default_pejabat_ttd_st_id` (FK→`users`, nullable), `updated_at`.

 2. **`users`** — `user_id` (UUID PK), `id_pegawai` (TEXT UNIQUE — `NIP`/`ID Sobat`), `nik` (TEXT default `'-'`), `password_hash` (TEXT), `must_change_password` (BOOLEAN default `true`), `nama_lengkap`, `status_pegawai` (`ASN`|`MITRA`), `pangkat` (default `'-'`), `golongan` (default `'-'`), `jabatan`, `role_global` (`ADMIN`|`USER`), `is_aktif` (BOOLEAN default `true`), `created_at`.

 3. **`master_kecamatan`** — `kec_id` (UUID PK), `kode_kec` (CHAR(3) UNIQUE), `nama_kec`, `is_aktif`.

 4. **`master_desa`** — `desa_id` (UUID PK), `kec_id` (FK), `kode_desa` (CHAR(3)), `nama_desa`, UNIQUE(`kec_id`, `kode_desa`).

 5. **`master_sub_sls`** — `id_sub_sls` (CHAR(16) PK), `kode_prov`, `kode_kab`, `kode_kec`, `kode_desa`, `kode_sls`, `kode_sub_sls`, `kec_id` (FK), `desa_id` (FK), `nama_sls` (nullable), `is_aktif`.

 6. **`master_tarif_transport`** — `tarif_id` (UUID PK), `kec_asal_id` (FK), `kec_tujuan_id` (FK), `tarif_rp` (NUMERIC default `100000`), `berlaku_mulai` (DATE), `is_aktif`.

 7. **`master_anggaran`** — `anggaran_id` (UUID PK), `program`, `kegiatan_anggaran`, `output`, `komponen`, `akun`, `label_ringkas`, `created_by` (FK→`users`), `is_aktif`.

 8. **`master_jenis_upload`** — `jenis_id` (UUID PK), `tipe_kegiatan` (`RAPAT_RUTIN`|`LAPANGAN`|`SEMUA`), `tahap`, `nama_dokumen`, `is_wajib`, `format_izin`, `urutan`.

 9. **`master_template_doc`** — `template_id` (UUID PK), `kode_template`, `nama_template`, `google_doc_id`, `daftar_placeholder` (JSONB), `is_aktif`.

10. **`kegiatan`** — `kegiatan_id` (UUID PK), `kode_kegiatan`, `nama_kegiatan`, `tahun_anggaran` (INT), `tipe_kegiatan` (`RAPAT_RUTIN`|`LAPANGAN`), `ketua_tim_id` (FK), `created_by` (FK), `anggaran_id` (FK nullable), `tgl_mulai`, `tgl_selesai`, `lokasi_pelatihan`, `wajib_foto_sampel` (BOOLEAN), `folder_drive_id`, `status_kegiatan` (`DRAFT`|`AKTIF`|`SELESAI`|`ARSIP`), `archived_at` (TIMESTAMPTZ nullable), `created_at`.

11. **`kegiatan_role`** — `id` (UUID PK), `kegiatan_id` (FK), `user_id` (FK), `peran` (`KETUA_TIM`|`OPERATOR`|`PENGAWAS`|`PETUGAS`), UNIQUE(`kegiatan_id`, `user_id`, `peran`).

12. **`dokumen_kegiatan`** — `doc_id`, `kegiatan_id`, `jenis_id`, `judul_file`, `drive_file_id`, `drive_url`, `mime_type`, `uploaded_by`, `uploaded_at`.

13. **`surat_tugas`** — `st_id`, `kegiatan_id`, `no_surat`, `tgl_surat`, `mode_cetak` (`PER_ORANG`|`LAMPIRAN`), `status_tugas_group` (nullable), `pejabat_ttd_id`, `template_id`, `drive_pdf_id`, `drive_docx_id`, `status_st`.

14. **`penugasan_petugas`** — `tugas_id`, `kegiatan_id`, `st_id`, `user_id`, `pengawas_id`, `status_tugas` (`PENDATAAN`|`PENGAWASAN`|`SUPERVISI`), `uraian_kegiatan`, `tgl_mulai_tugas`, `tgl_selesai_tugas`, `kec_id` (nullable), `desa_id` (nullable), `max_perjadin` (INT).

15. **`sampel_lapangan`** — `sampel_id`, `kegiatan_id`, `tugas_id`, `jenis_sampel` (`UTAMA`|`CADANGAN`), `menggantikan_sampel_id` (self FK nullable), `id_sub_sls` (FK nullable), `kec_id` (FK), `desa_id` (FK), `nks` (nullable), `no_urut_ruta` (nullable), `nama_responden`, `alamat` (nullable), `keterangan` (nullable), `status_sampel` (`BELUM`|`BERHASIL`|`NON_RESPON`|`DIGANTI`|`TIDAK_DIGUNAKAN`), `alasan_non_respon` (nullable), `catatan_petugas` (nullable), `updated_at`.

16. **`sampel_foto`** — `foto_id`, `sampel_id`, `drive_file_id`, `drive_url`, `uploaded_by`, `uploaded_at`.

17. **`laporan_perjadin`** — `perjadin_id`, `kegiatan_id`, `tugas_id`, `user_id`, `perjadin_ke` (UNIQUE bersama `tugas_id`), `no_spd`, `tgl_spd`, `tgl_kwitansi`, `tgl_berangkat`, `tgl_kembali`, `lama_hari` (INT), `kec_asal_id`, `kec_tujuan_id`, `tarif_rp`, `total_biaya`, `lokasi_spesifik`, `nama_dikunjungi`, `uraian_kegiatan`, `kendaraan_dinas` (BOOLEAN), `status_laporan` (`DRAFT`|`DIAJUKAN`|`DISETUJUI`|`REVISI`), `catatan_verifikasi`, `created_at`.

18. **`perjadin_foto`** — `foto_id`, `perjadin_id`, `drive_file_id`, `drive_url`, `caption_foto`, `urutan` (`CHECK 1..5`, UNIQUE bersama `perjadin_id`).

19. **`dokumen_spj`** — `spj_id`, `perjadin_id` (nullable untuk `REKAP_TRANSLOK`), `kegiatan_id`, `kode_template`, `pembuat_daftar_id` (nullable), `drive_pdf_id`, `drive_docx_id`, `generated_at`.

20. **`master_indikator_nilai`** — `indikator_id`, `kegiatan_id` (nullable = global), `target_peran` (`PETUGAS`|`PENGAWAS`), `kategori` (`PENILAIAN`|`SUPERVISI`), `pertanyaan`, `skala_min` (`1`), `skala_max` (`10`), `urutan`, `is_aktif`.

21. **`penilaian_header`** & **`penilaian_detail`** — header (`nilai_id`, `kegiatan_id`, `penilai_id`, `dinilai_id`, `peran_penilai`, `kategori`, `tgl_nilai`, `catatan_umum`, `skor_rata_rata`) & detail (`nilai_id`, `indikator_id`, `skor` `CHECK 1..10`, `catatan_item`).

## 5. Kontrak Placeholder Google Docs

| Kode Template | Placeholder Utama (`{{...}}`) | 
| ----- | ----- | 
| **`SPD_DEPAN`** | `{{no_spd}}`, `{{nama_instansi}}`, `{{nama_pelaksana}}`, `{{maksud_perjadin}}`, `{{tempat_berangkat}}`, `{{tempat_tujuan}}`, `{{lama_perjadin}}`, `{{tgl_berangkat}}`, `{{tgl_kembali}}`, `{{program}}`, `{{kegiatan_anggaran}}`, `{{komponen}}`, `{{mata_anggaran}}` | 
| **`SPD_BELAKANG`** | `{{no_surat_tugas}}`, `{{tgl_surat_tugas}}`, `{{nama_kegiatan}}` | 
| **`KWITANSI`** | `{{nominal_angka}}`, `{{nominal_terbilang}}`, `{{untuk_pembayaran}}`, `{{kec_asal}}`, `{{kec_tujuan}}`, `{{tgl_kwitansi}}`, `{{nama_bendahara}}`, `{{nip_bendahara}}`, `{{nama_ppk}}`, `{{nip_ppk}}`, `{{nama_pelaksana}}`, `{{nip_nik_pelaksana}}` | 
| **`DP_RIIL`** | `{{nama_pelaksana}}`, `{{nip_nik_pelaksana}}`, `{{tgl_spd}}`, `{{no_spd}}`, `{{nominal_angka}}`, `{{nominal_terbilang}}`, `{{nama_ppk}}`, `{{nip_ppk}}` | 
| **`PERNYATAAN_KENDARAAN`** | `{{nama_pelaksana}}`, `{{nip_nik_pelaksana}}`, `{{pangkat_golongan}}`, `{{jabatan}}`, `{{no_surat_tugas}}`, `{{tgl_surat_tugas}}`, `{{tgl_perjalanan}}` | 
| **`REKAP_TRANSLOK`** | Header: `{{program}}`, `{{kegiatan_anggaran}}`, `{{output}}`, `{{komponen}}`, `{{akun}}`, `{{kabupaten}}`, `{{total_biaya}}`. Baris: `nama`, `nik_nip`, `asal_tujuan`, `tgl_berangkat`, `lama`, `biaya` (`100.000`). TTD: `{{nama_ppk}}`, `{{nip_ppk}}`, `{{nama_bendahara}}`, `{{nip_bendahara}}`, `{{nama_pembuat_daftar}}`, `{{nip_pembuat_daftar}}` | 
| **`ST_INDIVIDU` / `ST_LAMPIRAN`** | `{{no_surat_tugas}}`, `{{tgl_surat_tugas}}`, `{{nama_kegiatan}}`, `{{nama_pejabat_ttd}}`, + baris lampiran (`nama`, `nip_id`, `pangkat_gol`, `jabatan`, `status_tugas`, `uraian_kegiatan`, `periode`, `lokasi`) | 
| **`LAP_PERJADIN`** | `{{nama_pelaksana}}`, `{{tgl_berangkat}}`, `{{tgl_kembali}}`, `{{lokasi_tujuan}}`, `{{nama_dikunjungi}}`, `{{uraian_kegiatan}}`, + maks 5 foto | 
| **`DAFTAR_HADIR`** | `{{nama_kegiatan}}`, `{{tgl_kegiatan}}`, `{{lokasi_pelatihan}}`, + baris anggota (kosong / terisi) | 

## 6. Graph Fungsi & Kontrak API

| File | Nama Fungsi | Input Utama | Output | Fungsi | 
| ----- | ----- | ----- | ----- | ----- | 
| `lib/auth.ts` | `loginById` / `resetPasswordByAdmin` / `checkKegiatanAccess` | kredensial / IDs + aksi | `{cookie, mustChange}` / `boolean` | Auth `bcryptjs` + cookie `jose` 90 hari + isolasi akses ketat. | 
| `lib/drive.ts` | `getDriveClient` / `ensureDriveFolderTree` / `uploadFileToDrive` | OAuth2 env / binary + folder | `FolderMap` / `{fileId, url}` | Koneksi Drive biasa + buat folder + upload izin `anyone with link`. | 
| `lib/docgen.ts` | `renderDocFromTemplate` / `formatRupiah` / `terbilangRupiah` | `templateId`, `dataMap`, `outName` | `{pdfId, docxId}` / `string` | Replace teks/tabel/foto + export PDF & DOCX. | 
| `lib/excel.ts` | `exportTemplateExcel` / `parseExcelFile` / `exportRekapTranslokExcel` | tipe / file / data rekap | `.xlsx` buffer / `rows[]` | Template & import massal + export Excel Rekap Translok (`SUM`). | 
| `api/admin/arsip-tahun` | `archiveKegiatanByYear(tahun)` | `tahun` | `{archivedCount}` | Arsipkan semua kegiatan tahun sebelumnya & ubah `tahun_aktif`. | 
| `api/kegiatan/[id]/surat-tugas` | `generateSuratTugas` | `mode_cetak`, no/tgl ST | `{stIds[], files[]}` | `PER_ORANG` (no beda/org) atau `LAMPIRAN` (no beda/status tugas). | 
| `api/kegiatan/[id]/sampel` | `replaceUtamaWithCadangan` / `getMonitoringSummary` | IDs | `{global, perPetugas[]}` | Ganti utama→cadangan & hitung `% sudah / % belum` target utama. | 
| `api/kegiatan/[id]/perjadin` | `submitLaporanPerjadin` | form + maks 5 foto | `PerjadinObj` | Validasi kuota, rumus `lama_hari × tarif_rp`, simpan foto. | 
| `api/kegiatan/[id]/spj` | `generatePaketSPJ` | `perjadinId`, templates\[\] | `FileList[]` | Generate Lap Perjadin, SPD Depan/Belakang, Kwitansi, DP Riil, Pernyataan. | 
| `api/kegiatan/[id]/rekap-translok` | `generateRekapTranslok` | `pembuatDaftarId`, `format` | `PDF/DOCX/XLSX` | Kumulatif (Ketua Tim/Operator) atau pribadi (Petugas) + TTD 3 pihak. | 
| `api/kegiatan/[id]/penilaian` | `submitPenilaian` | header + skor 1–10 | `PenilaianObj` | Simpan & hitung rata-rata (bobot sama). | 

## 7. Roadmap Mikro-Task (1 Sub-Task = 1 Sesi Chat Claude Gratis)

* \[x\] **Phase 0.1 & 0.2 — Finalisasi & Audit Masterplan**

  * \[x\] `P0.1` Stack, auth persisten, scoping ketat, monitoring, ST, tarif 22 kec, & penilaian.

  * \[x\] `P0.2` Password `123456` + reset Admin, NIK opsional, Sub SLS 16-digit, import/export Excel, anggaran, instansi, DP Riil, Rekap Translok (PDF/DOCX/XLSX, TTD 3 pihak), & arsip ganti tahun.

* [x] **Phase 0.3 — Blueprint SQL Final**

  * [x] `P0.3` Generate `schema.sql` lengkap siap jalankan di Supabase SQL Editor (+ seed awal pengaturan instansi & akun Admin default).

* \[ \] **Phase 1 — Fondasi Proyek & Integrasi Google**

  * \[x\] `P1.1` Init proyek Next.js + `src/lib/supabase.ts` + `.env.example`.

  * \[x\] `P1.2` `src/lib/auth.ts` + `middleware.ts` + halaman `/login` & `/ganti-password`.

  * \[x\] `P1.3` `src/lib/drive.ts` (OAuth2, folder tree, upload *anyone with link*).

  * \[x] `P1.4` `src/lib/docgen.ts` (`formatRupiah`, `terbilangRupiah`, replace teks + export PDF/DOCX).

  * \[x\] `P1.5` Tambah replace tabel dinamis & sisip foto di `src/lib/docgen.ts`.

  * \[ \] `P1.6` `src/lib/excel.ts` (template generator + parser `.xlsx`).

* \[ \] **Phase 2 — Halaman Master Admin**

  * \[ \] `P2.1` CRUD `pengaturan_instansi` (nama instansi, kabupaten, Bendahara, PPK, default Mojosongo, **Tahun Aktif**, tombol **Arsipkan Tahun Sebelumnya**).

  * \[ \] `P2.2` CRUD `users` + Reset Password `123456` + Export Template & Import Excel Petugas.

  * \[ \] `P2.3` Export Template & Import Excel `master_sub_sls` 16-digit (auto Kec & Desa).

  * \[ \] `P2.4` CRUD `master_tarif_transport` (seed flat `100000`) & `master_anggaran`.

  * \[ \] `P2.5` CRUD `master_jenis_upload`, `master_template_doc`, & `master_indikator_nilai`.

* \[ \] **Phase 3 — Modul Kegiatan & Tahap 1 (Pelatihan/Brifing/Rapat)**

  * \[ \] `P3.1` Dashboard kegiatan (default `tahun_aktif`, non-arsip) + tab **Arsip** + CRUD `kegiatan` (scoping ketat, tambah `master_anggaran`, multi-Operator, tombol Arsipkan).

  * \[ \] `P3.2` Upload `dokumen_kegiatan` sesuai daftar default Admin.

  * \[ \] `P3.3` Export Daftar Hadir mode `KOSONG` & `TERISI`.

* \[ \] **Phase 4 — Tahap 2 (Persiapan Lapangan & Surat Tugas)**

  * \[ \] `P4.1` Form `penugasan_petugas` + set pengawas + `max_perjadin`.

  * \[ \] `P4.2` Generator ST mode `PER_ORANG` (no beda per orang).

  * \[ \] `P4.3` Generator ST mode `LAMPIRAN` (no beda per status tugas).

  * \[ \] `P4.4` Export Template & Import Excel `sampel_lapangan` (`UTAMA` & `CADANGAN`, kolom opsional `nks`, `no_urut_ruta`, `keterangan`).

* \[ \] **Phase 5 — Tahap 3 (Pelaksanaan Lapangan & Monitoring)**

  * \[ \] `P5.1` Halaman Petugas: update status sampel & `replaceUtamaWithCadangan`.

  * \[ \] `P5.2` Kompresi foto *client-side* + upload `sampel_foto` + validasi `wajib_foto_sampel`.

  * \[ \] `P5.3` Dashboard Monitoring (`global % sudah/% belum` + tabel per petugas + klik breakdown + indikator sampel pengganti).

* \[ \] **Phase 6 — Tahap 4 (Laporan Perjadin & Paket SPJ)**

  * \[ \] `P6.1` Form `laporan_perjadin` (manual `no_spd`/`tgl_spd`/`tgl_kwitansi`, default `Mojosongo`, rumus `lama_hari × tarif_rp`, maks 5 foto).

  * \[ \] `P6.2` Generator `LAP_PERJADIN` & `PERNYATAAN_KENDARAAN`.

  * \[ \] `P6.3` Generator `SPD_DEPAN` & `SPD_BELAKANG`.

  * \[ \] `P6.4` Generator `KWITANSI` & `DP_RIIL` (`terbilangRupiah`).

  * \[ \] `P6.5` Generator `REKAP_TRANSLOK` (**PDF, DOCX, dan Excel `.xlsx`**, angka saja, TTD 3 pihak) + alur verifikasi laporan.

* \[ \] **Phase 7 — Tahap 5 (Supervisi, Penilaian & Uji Akhir)**

  * \[ \] `P7.1` Form penilaian & supervisi bintang `1–10` (Pengawas & Ketua Tim).

  * \[ \] `P7.2` Rekap nilai di Dashboard + uji coba end-to-end `RAPAT_RUTIN`, `LAPANGAN`, isolasi akses 2 Ketua Tim, & ganti tahun/arsip.

## 8. Log Implementasi (Ringkasan Task Selesai)

* **P1.1** — `src/lib/supabase.ts` (baru, `server-only`), `.env.example` (baru), `package.json` (dependensi: `@supabase/supabase-js`, `bcryptjs`, `jose`, `googleapis`, `xlsx`, `browser-image-compression`).
  * `getSupabaseAdmin()` -> singleton `SupabaseClient` service_role; alias `supabase = getSupabaseAdmin`.
  * Env di `.env.example`: `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SESSION_SECRET`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REFRESH_TOKEN`, `GOOGLE_DRIVE_ROOT_FOLDER_ID`.
  * Catatan: jangan di-import dari Client Component. Satu-satunya dependensi di luar daftar dokumen: `@supabase/supabase-js`.

* **P1.2** — `src/lib/auth.ts`, `src/middleware.ts`, `src/app/(auth)/login/page.tsx`, `src/app/(auth)/ganti-password/page.tsx`, `src/app/api/auth/login/route.ts`, `src/app/api/auth/logout/route.ts`, `src/app/api/auth/change-password/route.ts` (semua baru).
  * Fungsi: `loginById(idPegawai, password) -> {cookie, mustChange}`; `changePassword(userId, passwordLama, passwordBaru) -> {token}`; `resetPasswordByAdmin(adminUserId, targetUserId) -> boolean`; `checkKegiatanAccess(userId, kegiatanId) -> boolean`; `createSession(payload) -> token`; `verifySessionToken(token) -> SessionPayload | null`; `verifySession() -> SessionUser | null`; `requireSession() -> SessionUser`; `setSessionCookie` / `clearSessionCookie`.
  * Konstanta: `SESSION_COOKIE_NAME = "app_session"`, `SESSION_MAX_AGE_SECONDS` (90 hari), `DEFAULT_PASSWORD = "123456"`.
  * Env: `SESSION_SECRET` wajib minimal 32 karakter. Tidak ada perubahan skema DB, tidak ada dependensi baru.
  * Catatan: `middleware.ts` (Edge) TIDAK boleh import `lib/auth.ts`; nama cookie harus sama di keduanya. Handler API wajib `requireSession()` lalu `checkKegiatanAccess()` untuk data kegiatan. Route `reset-password` (pemanggil `resetPasswordByAdmin`) dibuat di `P2.2`.

[UPDATE ROADMAP]
- Task Selesai: P1.3 (ubah [ ] menjadi [x] di Bagian 7)
- Task ID Berikutnya: P1.4
- File/Modul Diubah: src/lib/drive.ts (baru)
- Fungsi Baru/Berubah: getDriveClient() -> drive_v3.Drive (singleton); getGoogleAuth() -> OAuth2Client (singleton, untuk docgen); ensureDriveFolderTree({tahunAnggaran, kodeKegiatan, namaKegiatan, kegiatanFolderId?}) -> FolderMap {rootFolderId, tahunFolderId, kegiatanFolderId, subfolders{pelatihan,persiapan,lapangan,perjadin,penilaian}}; uploadFileToDrive({buffer, fileName, mimeType, folderId}) -> {fileId, url}
- Perubahan Skema DB / Env: Tidak ada (memakai GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REFRESH_TOKEN, GOOGLE_DRIVE_ROOT_FOLDER_ID yang sudah ada)
- Catatan Kritis: server-only, jangan di-import dari Client Component. Simpan kegiatanFolderId hasil ensureDriveFolderTree ke kegiatan.folder_drive_id; docgen.ts (P1.4) sebaiknya memakai getGoogleAuth() untuk Docs API.

[UPDATE ROADMAP]
- Task Selesai: P1.4 (ubah [ ] menjadi [x] di Bagian 7)
- Task ID Berikutnya: P1.5
- File/Modul Diubah: src/lib/docgen.ts (baru)
- Fungsi Baru/Berubah: formatRupiah(value, {prefix?}) -> string ("100.000"); terbilangRupiah(value) -> string ("Seratus Ribu Rupiah"); renderDocFromTemplate({templateId, dataMap, outName, folderId?}) -> {pdfId, docxId, pdfUrl, docxUrl, placeholderTidakDitemukan[]}
- Perubahan Skema DB / Env: Tidak ada (env Google yang sudah ada; refresh token wajib scope Docs + Drive, Google Docs API harus aktif di GCP)
- Catatan Kritis: server-only; salinan template sementara selalu dihapus (try/finally), hasil diunggah ke folderId (default GOOGLE_DRIVE_ROOT_FOLDER_ID). P1.5 menambah replace tabel dinamis & sisip foto di file yang sama lewat Docs API batchUpdate.

[UPDATE ROADMAP]
- Task Selesai: P1.5 (revisi; tidak mengubah status [x])
- Task ID Berikutnya: P1.6
- File/Modul Diubah: src/lib/docgen.ts (timpa lagi; zip p1-5-docgen.zip diganti)
- Fungsi Baru/Berubah: fillDynamicTable (internal) kini hanya membaca paragraf langsung milik sel, sehingga tabel bersarang (kotak bergaris berisi tabel jam/uraian) dikenali dengan benar.
- Perubahan Skema DB / Env: Tidak ada sekarang. Rencana untuk P6.1: tabel baru perjadin_kegiatan (perjadin_id, urutan, jam_mulai, jam_selesai, uraian).
- Catatan Kritis: Bagian 5 LAP_PERJADIN diganti: {{nama_pelaksana}}, {{lokasi_tujuan}}, {{jadwal}}, {{anggaran_membiayai}}, {{anggaran_diperiksa}}, {{judul_kegiatan}}, {{nama_dikunjungi}}, {{foto_1}}..{{foto_5}}, + tabel baris {{jam}} | {{uraian}} (marker "jam"). ID template diisi Admin lewat master_template_doc di P2.5.