# ROADMAP MASTER — Aplikasi Perkantoran & Manajemen Kegiatan Lapangan

> **Dokumen Sumber Kebenaran (Single Source of Truth)** untuk handoff lintas akun & lintas chat **Claude (paket gratis)**.
> Jangan tempel seluruh kode ke chat baru. Lampirkan **file ini** + **hanya file kode yang akan diubah** (Bagian 9 sudah memuat indeks semua fungsi) + sebutkan **1 Task ID mikro**.

## 0. Status Proyek & Protokol Handoff (Hemat Token)

| Field | Nilai Saat Ini | 
| ----- | ----- | 
| **Versi Dokumen** | `v1.2` (19 Desember 2026 — sinkron sampai P1.5 + keputusan template LAP_PERJADIN) | 
| **Stack Aplikasi** | **Vercel (Next.js App Router, TypeScript, Tailwind) + Supabase (PostgreSQL) + Google Drive API & Google Docs API** | 
| **Library Kunci** | `bcryptjs` (hash password aman di Vercel), `jose` (signed HTTP-only cookie), `googleapis` (Drive/Docs), `xlsx` (Excel import/export), `browser-image-compression` (kompres foto client-side) | 
| **Autentikasi** | Login **ID (`NIP` / `ID Sobat`)**, password awal **`123456`**, wajib ganti saat login pertama, Admin punya tombol **Reset ke `123456`**. **Sesi persisten** di browser (HTTP-only cookie 90 hari) sampai user klik **Logout**. | 
| **Isolasi Akses Data** | **Admin**: penuh. **Ketua Tim & Operator**: hanya kegiatan miliknya/ditugaskan. **Pengawas**: hanya binaan. **Petugas**: hanya miliknya. | 
| **Arsip & Ganti Tahun** | Ketua Tim hanya bisa **arsip** (`ARSIP`), hanya Admin yang bisa hapus permanen. Admin punya **Tahun Aktif** & tombol **Arsipkan Kegiatan Tahun Sebelumnya** (tetap bisa dilihat di tab Arsip, tersembunyi di halaman utama). | 
| **Storage & Template** | Google Drive biasa (**OAuth2 Refresh Token** 1 akun penyimpan, izin `anyone with link can view`). Template Google Docs (`{{placeholder}}`) → Export **PDF**, **DOCX**, dan **Excel (`.xlsx`)** khusus Rekap Translok. | 
| **Tanda Tangan** | Tanda tangan basah (ruang kosong di template). | 
| **Fase Aktif** | `Phase 1 — Fondasi Proyek & Integrasi Google` | 
| **Task ID Berikutnya** | `P1.6` |

### Aturan Pengiriman File (Wajib)

Setiap task yang menghasilkan atau mengubah file kode, Claude **WAJIB**:

1. Menulis semua file dengan path persis sesuai Bagian 1.1 (dimulai dari `src/`).
2. Membuat **SATU file zip** bernama `<TaskID>-<singkatan>.zip` (contoh: `p1-3-drive.zip`), berisi hanya file yang baru/berubah di task itu, dengan struktur folder asli dari root proyek (isi zip diawali `src/`, atau `package.json` / `.env.example` bila berubah).
3. Memeriksa isi zip dengan `unzip -l` sebelum mengirim, lalu mengirim zip tersebut ke saya.
4. **TIDAK** mengirim file kode satu per satu. Cukup 1 zip.
5. Menyebutkan di jawaban: cara ekstrak (di root proyek) serta file mana yang menimpa file lama vs file baru.
6. Jika task mengubah file yang sudah ada, file lama tersebut dilampirkan di chat, dan zip berisi versi **lengkap** siap timpa (bukan potongan).
7. **Roadmap otomatis**: di akhir **setiap** task (juga task tanpa kode, bila ada keputusan baru), Claude **WAJIB** mengirim **`ROADMAP_MASTER.md` versi terbaru sebagai file lengkap** (bukan potongan, bukan di dalam zip kode), dengan memperbarui: Bagian 0 (versi naik `v1.x`, `Task ID Berikutnya`, `Fase Aktif`), Bagian 1.1 (Peta File: status ✅/⬜), Bagian 4/5/6 bila kontrak berubah, Bagian 7 (centang `[x]`), Bagian 8 (log task), Bagian 9 (Indeks Fungsi Aktual: nama fungsi, input -> output) dan Bagian 10 bila ada catatan teknis baru. File roadmap lama yang dilampirkan di chat adalah dasar editan.

### Protokol Wajib di Akhir Setiap Chat Claude (Anti-Salah Copy-Paste)

Urutan keluaran di akhir **setiap** sesi tugas:

1. File zip kode (bila ada kode yang berubah).
2. File `ROADMAP_MASTER.md` terbaru (lihat aturan 7). Ini yang dipakai di chat berikutnya, **tidak perlu menempel apa pun secara manual**.
3. Blok **`[UPDATE ROADMAP]`** — hanya ringkasan perubahan untuk Anda baca/cek (isinya sudah masuk ke file roadmap):

```text
[UPDATE ROADMAP]
- Task Selesai: <ID>
- Task ID Berikutnya: <ID berikutnya>
- File/Modul Diubah: <path file persis>
- Fungsi Baru/Berubah: <nama fungsi> (input -> output)
- Perubahan Skema DB / Env: <tabel.kolom / nama env atau "Tidak ada">
- Catatan Kritis: <maks 2 kalimat>
```

4. Blok **`[PROMPT CHAT BERIKUTNYA]`** — tinggal *copy-paste* mentah ke chat Claude baru. Daftar lampiran = `ROADMAP_MASTER.md` yang baru dikirim + **hanya** file kode yang akan diubah di task berikutnya (lihat Bagian 9 untuk tahu file mana):

```text
[PROMPT CHAT BERIKUTNYA]
Lampiran wajib:
- ROADMAP_MASTER.md (versi terbaru, yang baru dikirim Claude)
- <path file kode yang akan diubah, atau "Tidak ada">

Prompt:
Baca ROADMAP_MASTER.md yang terlampir.
Fokus HANYA pada Task <ID berikutnya>. Jangan ubah arsitektur, nama file, atau nama env di luar dokumen.
Ikuti "Aturan Pengiriman File" (termasuk aturan 7: kirim ROADMAP_MASTER.md terbaru di akhir): kirim hasil sebagai 1 file zip sesuai struktur folder.
Di akhir jawaban, wajib berikan file ROADMAP_MASTER.md terbaru, blok [UPDATE ROADMAP] dan [PROMPT CHAT BERIKUTNYA] (beserta daftar file lampiran wajib).
```

## 1. Standar Proyek (Wajib Konsisten di Semua Chat Claude)

### 1.1 Peta Folder & File Standar (Next.js App Router) — dengan Status

Legenda: ✅ sudah ada (task selesai) · ⬜ belum dibuat (task tertera). File ✅ ditandai versi task terakhir yang mengubahnya.

```
(root proyek)
├── schema.sql                              # ✅ P0.3  (jalankan di Supabase SQL Editor)
├── .env.example                            # ✅ P1.1
├── package.json                            # ✅ P1.1  (dependensi: lihat Bagian 0 "Library Kunci" + @supabase/supabase-js)
└── src/
    ├── middleware.ts                       # ✅ P1.2  Cek cookie sesi & redirect login / ganti-password (Edge; TIDAK import lib/auth.ts)
    ├── app/
    │   ├── (auth)/login/page.tsx           # ✅ P1.2  Form login ID (NIP/ID Sobat) + password
    │   ├── (auth)/ganti-password/page.tsx  # ✅ P1.2  Wajib saat must_change_password = true
    │   ├── (main)/dashboard/page.tsx       # ⬜ P3.1  Daftar kegiatan Tahun Aktif + tab Arsip
    │   ├── (main)/admin/                   # ⬜ P2.x  Khusus ADMIN: instansi, users, sub-sls, tarif, anggaran, upload-default, template, indikator
    │   ├── (main)/kegiatan/[id]/           # ⬜ P3.x+ Detail kegiatan (tab: Pelatihan, Persiapan, Lapangan, Monitoring, Laporan, Penilaian)
    │   └── api/                            # Route Handlers (REST JSON)
    │       ├── auth/login/route.ts         # ✅ P1.2
    │       ├── auth/logout/route.ts        # ✅ P1.2
    │       ├── auth/change-password/route.ts # ✅ P1.2
    │       ├── auth/reset-password/        # ⬜ P2.2
    │       ├── admin/ (instansi, users, import-excel, export-template, tarif, anggaran, arsip-tahun, template)  # ⬜ P2.x
    │       ├── kegiatan/ ([id], dokumen, daftar-hadir, penugasan, surat-tugas, sampel, monitoring, perjadin, spj, rekap-translok, penilaian)  # ⬜ P3.x–P7.x
    │       ├── drive/ (upload)             # ⬜ (dipakai P3.2/P5.2)
    │       └── dev/docgen-test/route.ts    # ⚠ SEMENTARA, hanya untuk uji manual P1.5 — HAPUS sebelum deploy produksi
    └── lib/
        ├── supabase.ts                     # ✅ P1.1  Client Supabase server-side (service_role)
        ├── auth.ts                         # ✅ P1.2  verifySession, createSession, checkKegiatanAccess, dst.
        ├── drive.ts                        # ✅ P1.3  getDriveClient, getGoogleAuth, ensureDriveFolderTree, uploadFileToDrive
        ├── docgen.ts                       # ✅ P1.5  renderDocFromTemplate (+tabel dinamis, +foto), formatRupiah, terbilangRupiah, isiTemplateBaris
        ├── excel.ts                        # ⬜ P1.6  exportTemplateExcel, parseExcelFile, exportRekapTranslokExcel
        └── validators.ts                   # ⬜ (dibuat saat dibutuhkan pertama kali) Skema validasi Zod / helper validasi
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

17. **`laporan_perjadin`** — (kolom `uraian_kegiatan` dipakai sebagai **judul ringkas** kegiatan; rincian per jam ada di tabel `perjadin_kegiatan`) `perjadin_id`, `kegiatan_id`, `tugas_id`, `user_id`, `perjadin_ke` (UNIQUE bersama `tugas_id`), `no_spd`, `tgl_spd`, `tgl_kwitansi`, `tgl_berangkat`, `tgl_kembali`, `lama_hari` (INT), `kec_asal_id`, `kec_tujuan_id`, `tarif_rp`, `total_biaya`, `lokasi_spesifik`, `nama_dikunjungi`, `uraian_kegiatan`, `kendaraan_dinas` (BOOLEAN), `status_laporan` (`DRAFT`|`DIAJUKAN`|`DISETUJUI`|`REVISI`), `catatan_verifikasi`, `created_at`.

18. **`perjadin_foto`** — `foto_id`, `perjadin_id`, `drive_file_id`, `drive_url`, `caption_foto`, `urutan` (`CHECK 1..5`, UNIQUE bersama `perjadin_id`).

18b. **`perjadin_kegiatan`** — *(RENCANA, belum ada di `schema.sql`; ditambahkan lewat migrasi SQL di P6.1)* `kegiatan_perjadin_id` (UUID PK), `perjadin_id` (FK→`laporan_perjadin`, ON DELETE CASCADE), `urutan` (INT, UNIQUE bersama `perjadin_id`), `jam_mulai` (TIME), `jam_selesai` (TIME), `uraian` (TEXT). Satu baris = satu butir kegiatan berjam (tabel B "Urutan Kegiatan" di Laporan Perjalanan Dinas).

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
| **`LAP_PERJADIN`** | A. Umum: `{{nama_pelaksana}}`, `{{lokasi_tujuan}}`, `{{jadwal}}` (teks gabungan, mis. "Rabu, 25 November 2026"), `{{kode_anggaran}}` (dipakai di 2 sel: Membiayai & Diperiksa). B. `{{judul_kegiatan}}` + **tabel dinamis** (marker `jam`, baris template `{{jam}}` \| `{{uraian}}`, nilai `jam` mis. `08.00-09.30`). C. `{{nama_dikunjungi}}`. D. Foto: `{{foto_1}}`..`{{foto_5}}` (tabel 2 kolom x 3 baris; slot tak terpakai dikirim `""` di `dataMap`; ukuran disarankan `maxWidthPt: 210`, `maxHeightPt: 160`) | 
| **`DAFTAR_HADIR`** | `{{nama_kegiatan}}`, `{{tgl_kegiatan}}`, `{{lokasi_pelatihan}}`, + baris anggota (kosong / terisi) | 

### 5.1 Konvensi Template untuk `docgen.ts` (berlaku semua template)

* **Placeholder teks**: `{{kunci}}` — peka huruf besar/kecil, tanpa spasi bermakna. Diganti lewat `dataMap` (nilai sudah diformat pemanggil, mis. `formatRupiah(...)`).
* **Tabel dinamis**: tabel Docs dengan **satu baris template** yang sel-selnya berisi `{{kolom}}`. Dikirim sebagai `tables: [{ marker: "<salah satu kolom>", rows: [{kolom: nilai}, ...] }]`. Baris template digandakan sesuai jumlah data; format font/perataan sel ikut disalin; `{{no}}` otomatis 1,2,3 bila tidak diberikan; `rows: []` menghapus baris template. Tabel boleh bersarang di dalam kotak bergaris. Marker untuk tiap template: `REKAP_TRANSLOK` → `nama` (kolom `no, nama, nik_nip, asal_tujuan, tgl_berangkat, lama, biaya`); `ST_LAMPIRAN` → `nama`; `DAFTAR_HADIR` → `nama`; `LAP_PERJADIN` → `jam`.
* **Foto**: `photos: [{ key: "foto_1", fileId }]` mengganti `{{foto_1}}` di badan dokumen/sel tabel (bukan header/footer) dengan gambar inline; file Drive harus `anyone with link can view` (hasil `uploadFileToDrive` sudah begitu). Foto gagal diambil Google → placeholder dihapus & kunci dilaporkan di `fotoGagal`.
* **`{{kode_anggaran}}`** = 3 karakter pertama **mata anggaran** (sama sumbernya dengan `{{mata_anggaran}}` di `SPD_DEPAN`), dihitung di pemanggil: `String(mataAnggaran).replace(/\s/g,"").slice(0,3)`. *Asumsi sumber: `master_anggaran.akun` — KONFIRMASI sebelum P6.2.*
* **ID template** tidak ditulis di kode: diambil dari `master_template_doc.google_doc_id` berdasarkan `kode_template` (`is_aktif = true`). Admin mengisinya lewat halaman P2.5 (boleh tempel link Docs; sistem mengurai ID-nya). Dokumen harus milik akun Drive pemilik refresh token atau dibagikan ke akun itu.

## 6. Graph Fungsi & Kontrak API

| File | Nama Fungsi | Input Utama | Output | Fungsi | 
| ----- | ----- | ----- | ----- | ----- | 
| `lib/auth.ts` | `loginById` / `resetPasswordByAdmin` / `checkKegiatanAccess` | kredensial / IDs + aksi | `{cookie, mustChange}` / `boolean` | Auth `bcryptjs` + cookie `jose` 90 hari + isolasi akses ketat. | 
| `lib/drive.ts` | `getDriveClient` / `ensureDriveFolderTree` / `uploadFileToDrive` | OAuth2 env / binary + folder | `FolderMap` / `{fileId, url}` | Koneksi Drive biasa + buat folder + upload izin `anyone with link`. | 
| `lib/docgen.ts` | `renderDocFromTemplate` / `formatRupiah` / `terbilangRupiah` / `isiTemplateBaris` | `templateId`, `dataMap`, `outName`, `tables?`, `photos?` | `{pdfId, docxId, pdfUrl, docxUrl, placeholderTidakDitemukan, tabelTidakDitemukan, fotoTidakDitemukan, fotoGagal}` / `string` | Replace teks + tabel dinamis + foto inline, lalu export PDF & DOCX. Detail di Bagian 9. | 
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

  * \[x\] `P1.5` Tambah replace tabel dinamis & sisip foto di `src/lib/docgen.ts` (selesai + revisi: dukung tabel bersarang).

  * \[ \] `P1.6` `src/lib/excel.ts` (template generator + parser `.xlsx`). ← **Task berikutnya**

* \[ \] **Phase 2 — Halaman Master Admin**

  * \[ \] `P2.1` CRUD `pengaturan_instansi` (nama instansi, kabupaten, Bendahara, PPK, default Mojosongo, **Tahun Aktif**, tombol **Arsipkan Tahun Sebelumnya**).

  * \[ \] `P2.2` CRUD `users` + Reset Password `123456` + Export Template & Import Excel Petugas.

  * \[ \] `P2.3` Export Template & Import Excel `master_sub_sls` 16-digit (auto Kec & Desa).

  * \[ \] `P2.4` CRUD `master_tarif_transport` (seed flat `100000`) & `master_anggaran`.

  * \[ \] `P2.5` CRUD `master_jenis_upload`, `master_template_doc`, & `master_indikator_nilai`. *Admin mengisi `google_doc_id` per `kode_template` (tempel link/ID Docs; sistem mengurai ID).*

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

  * \[ \] `P6.1` Form `laporan_perjadin` (manual `no_spd`/`tgl_spd`/`tgl_kwitansi`, default `Mojosongo`, rumus `lama_hari × tarif_rp`, maks 5 foto). *Tambahkan migrasi tabel `perjadin_kegiatan` (jam mulai/selesai + uraian, banyak baris per laporan) dan input daftar kegiatan berjam.*

  * \[ \] `P6.2` Generator `LAP_PERJADIN` & `PERNYATAAN_KENDARAAN`. *`LAP_PERJADIN` sesuai Bagian 5 (tabel dinamis marker `jam`, foto `{{foto_1..5}}`, `{{kode_anggaran}}`).*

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

* **P1.3** — `src/lib/drive.ts` (baru, `server-only`).
  * `getDriveClient()` -> `drive_v3.Drive` (singleton); `getGoogleAuth()` -> OAuth2 client (singleton, dipakai docgen untuk Docs API); `ensureDriveFolderTree({tahunAnggaran, kodeKegiatan, namaKegiatan, kegiatanFolderId?})` -> `FolderMap`; `uploadFileToDrive({buffer, fileName, mimeType, folderId})` -> `{fileId, url}`.
  * Struktur folder: `ROOT / <tahun> / <kode - nama kegiatan> / (1 - Pelatihan, 2 - Persiapan, 3 - Lapangan, 4 - Perjadin & SPJ, 5 - Penilaian)`; idempotent.
  * Catatan: simpan `kegiatanFolderId` hasil `ensureDriveFolderTree` ke `kegiatan.folder_drive_id`. Tidak ada perubahan skema/env baru.

* **P1.4** — `src/lib/docgen.ts` (baru, `server-only`).
  * `formatRupiah(value, {prefix?})` -> `"100.000"`; `terbilangRupiah(value)` -> `"Seratus Ribu Rupiah"`; `renderDocFromTemplate({templateId, dataMap, outName, folderId?})` -> `{pdfId, docxId, pdfUrl, docxUrl, placeholderTidakDitemukan[]}`.
  * Alur: salin template -> replace teks (`replaceAllText`) -> export PDF & DOCX -> upload ke Drive -> hapus salinan sementara (`try/finally`).
  * Catatan: refresh token wajib scope **Docs + Drive penuh** dan Google Docs API aktif di GCP. Template asli tidak pernah diubah.

* **P1.5** — `src/lib/docgen.ts` (diubah; timpa file lama). Tidak ada env/dependensi/skema baru.
  * Input baru `tables?: DocTableSpec[]` (`{marker, rows[]}`) dan `photos?: DocPhoto[]` (`{key, fileId?|url?, maxWidthPt?, maxHeightPt?}`); hasil bertambah `tabelTidakDitemukan[]`, `fotoTidakDitemukan[]`, `fotoGagal[]`. Fungsi murni baru `isiTemplateBaris(template, row, nomor)`.
  * Urutan proses: tabel -> teks -> foto. Revisi: deteksi baris template hanya membaca paragraf langsung milik sel, sehingga tabel bersarang (kotak bergaris berisi tabel jam/uraian) bekerja.
  * Catatan: baru diuji dengan Docs API tiruan + typecheck; **uji dengan template Google Docs asli** lewat route sementara `api/dev/docgen-test` (hapus setelah uji).

## 9. Indeks Fungsi Aktual (hanya yang sudah ada di kode)

| File | Ekspor / Fungsi | Signature -> Hasil |
| ----- | ----- | ----- |
| `lib/supabase.ts` | `getSupabaseAdmin`, `supabase` | `() -> SupabaseClient` (service_role, singleton; `supabase` = alias) |
| `lib/auth.ts` | `SESSION_COOKIE_NAME` (`"app_session"`), `SESSION_MAX_AGE_SECONDS` (90 hari), `DEFAULT_PASSWORD` (`"123456"`) | konstanta |
| `lib/auth.ts` | `loginById` | `(idPegawai, password) -> {cookie, mustChange}` |
| `lib/auth.ts` | `changePassword` | `(userId, passwordLama, passwordBaru) -> {token}` |
| `lib/auth.ts` | `resetPasswordByAdmin` | `(adminUserId, targetUserId) -> boolean` |
| `lib/auth.ts` | `checkKegiatanAccess` | `(userId, kegiatanId) -> boolean` |
| `lib/auth.ts` | `createSession` / `verifySessionToken` | `(payload) -> token` / `(token) -> SessionPayload \| null` |
| `lib/auth.ts` | `verifySession` / `requireSession` | `() -> SessionUser \| null` / `() -> SessionUser` (lempar bila tak login) |
| `lib/auth.ts` | `setSessionCookie` / `clearSessionCookie` | set / hapus cookie sesi |
| `lib/drive.ts` | `KEGIATAN_SUBFOLDERS`, `KegiatanSubfolderKey`, `FolderMap`, `EnsureDriveFolderTreeInput`, `UploadFileToDriveInput`, `UploadedDriveFile` | konstanta & tipe |
| `lib/drive.ts` | `getGoogleAuth` | `() -> OAuth2 client` (singleton) |
| `lib/drive.ts` | `getDriveClient` | `() -> drive_v3.Drive` (singleton) |
| `lib/drive.ts` | `ensureDriveFolderTree` | `({tahunAnggaran, kodeKegiatan, namaKegiatan, kegiatanFolderId?}) -> FolderMap {rootFolderId, tahunFolderId, kegiatanFolderId, subfolders{pelatihan,persiapan,lapangan,perjadin,penilaian}}` |
| `lib/drive.ts` | `uploadFileToDrive` | `({buffer, fileName, mimeType, folderId}) -> {fileId, url}` (izin anyone-with-link) |
| `lib/docgen.ts` | `formatRupiah` | `(value, {prefix?}) -> string` ("100.000" / "Rp 100.000") |
| `lib/docgen.ts` | `terbilangRupiah` | `(value) -> string` ("Seratus Ribu Rupiah") |
| `lib/docgen.ts` | `isiTemplateBaris` | `(template, row, nomor) -> string` (murni; isi `{{kolom}}` satu sel template) |
| `lib/docgen.ts` | `renderDocFromTemplate` | `({templateId, dataMap, outName, folderId?, tables?, photos?}) -> RenderedDoc {pdfId, docxId, pdfUrl, docxUrl, placeholderTidakDitemukan[], tabelTidakDitemukan[], fotoTidakDitemukan[], fotoGagal[]}` |
| `lib/docgen.ts` | tipe: `DocDataValue`, `DocDataMap`, `DocTableSpec {marker, rows}`, `DocPhoto {key, fileId?, url?, maxWidthPt?, maxHeightPt?}`, `RenderDocFromTemplateInput`, `RenderedDoc` | tipe |
| `lib/docgen.ts` | internal (tidak diekspor): `replaceTextInDoc`, `fillDynamicTable`, `insertPhotos`, `exportDoc`, `withRetry` | — |

## 10. Catatan Teknis Kritis (Gotchas)

* `lib/supabase.ts`, `lib/drive.ts`, `lib/docgen.ts` memakai `import "server-only"`: **jangan** di-import dari Client Component.
* `middleware.ts` (Edge) **tidak boleh** import `lib/auth.ts`; nama cookie harus sama di keduanya. Handler API wajib `requireSession()` lalu `checkKegiatanAccess()` untuk data kegiatan.
* `SESSION_SECRET` minimal 32 karakter.
* Google: refresh token harus ber-scope Docs + Drive penuh (`documents`, `drive`); Docs API & Drive API aktif di GCP. Scope `drive.file` **tidak cukup** (template dibuat di luar aplikasi).
* `withRetry` saat ini diduplikasi di `drive.ts` dan `docgen.ts` (belum dipusatkan; boleh dirapikan di task terpisah).
* Foto di Docs diambil Google dari URL publik (`drive.google.com/uc?export=view&id=...`): file harus publik, JPEG/PNG/GIF, ideal < 2 MB (kompresi client-side di P5.2).
* `docgen` hanya memproses tab pertama dokumen dan foto hanya di badan dokumen/tabel (bukan header/footer).
* Route `api/dev/docgen-test` adalah alat uji sementara; hapus sebelum deploy.
