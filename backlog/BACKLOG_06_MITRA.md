# BACKLOG 06 — Daftar Mitra & Profil Saya (setelah 02_ROLE)
## Keputusan terkunci
* Tabel baru `mitra_profil` (1:1 `user_id`, hanya `status_pegawai='MITRA'`): `domisili_dalam` bool, `prov_kode,kab_kode,kec_kode,desa_kode` (+nama), `prov_nama,kab_nama,kec_nama,desa_nama`, `alamat_detail`, `tgl_lahir` (umur dihitung), `jenis_kelamin`, `status_kawin`, `pendidikan` (dropdown tetap), `pekerjaan` (teks bebas), `no_telp`.
* Dalam Boyolali (33/09): dropdown Kecamatan→Desa dari master Sub SLS (hanya yang ada di master). Luar Boyolali: 4 teks bebas tanpa kode. Impor Excel mengurai format `(33) JAWA TENGAH, (09) BOYOLALI, (060) MOJOSONGO, (008) BUTUH`.
* Mitra mengisi/memperbarui SENDIRI lewat menu "Profil Saya" (mobile; `user_id` dari sesi, tak bisa edit orang lain); Admin edit/impor semua. Tanggal lahir diisi tgl-bln-thn.
* "Cari Mitra" (desktop): hanya ADMIN, VIEWER, KETUA_TIM, SEMUA mitra (bukan hanya kegiatannya); lainnya 403 di server. Filter domisili/umur/pendidikan/JK; daftar + rata-rata nilai (semua penilaian diterima lintas kegiatan, dari `lib/rekap-nilai.ts`/`lib/penilaian.ts`); klik → modal biodata + riwayat kegiatan (`penugasan_petugas`).
* Data pribadi: jangan kirim ke klien selain yang berhak; jangan tampilkan di tampilan Pengawas/Petugas lain.
## Task
* **MT.1** Migrasi `p8-3-mitra-profil.sql`, `lib/mitra.ts` (umur, validasi), API `api/mitra` (GET daftar/filter, GET detail, PUT profil sendiri/Admin), master wilayah dropdown (`api/admin/sub-sls` data).
* **MT.2** UI "Profil Saya" mobile + impor Excel Admin (template `lib/excel.ts`, `api/admin/users/import` atau route baru).
* **MT.3** UI "Cari Mitra" desktop + modal + menu AppShell (gerbang peran).
