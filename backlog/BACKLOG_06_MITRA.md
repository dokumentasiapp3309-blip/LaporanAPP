# BACKLOG 06 — Daftar Mitra & Profil Saya (setelah 02_ROLE)
## Keputusan terkunci
* Tabel baru `mitra_profil` (1:1 `user_id`, hanya `status_pegawai='MITRA'`): `domisili_dalam` bool, `prov_kode,kab_kode,kec_kode,desa_kode` (+nama), `prov_nama,kab_nama,kec_nama,desa_nama`, `alamat_detail`, `tgl_lahir` (umur dihitung), `jenis_kelamin`, `status_kawin`, `pendidikan` (dropdown tetap), `pekerjaan` (teks bebas), `no_telp`.
* Dalam Boyolali (33/09): dropdown Kecamatan→Desa dari master Sub SLS (hanya yang ada di master). Luar Boyolali: 4 teks bebas tanpa kode. Impor Excel mengurai format `(33) JAWA TENGAH, (09) BOYOLALI, (060) MOJOSONGO, (008) BUTUH`.
* Mitra mengisi/memperbarui SENDIRI lewat menu "Profil Saya" (mobile; `user_id` dari sesi, tak bisa edit orang lain); Admin edit/impor semua. Tanggal lahir diisi tgl-bln-thn.
* "Cari Mitra" (desktop): hanya ADMIN, VIEWER, KETUA_TIM, SEMUA mitra (bukan hanya kegiatannya); lainnya 403 di server. Filter domisili/umur/pendidikan/JK; daftar + rata-rata nilai (semua penilaian diterima lintas kegiatan, dari `lib/rekap-nilai.ts`/`lib/penilaian.ts`); klik → modal biodata + riwayat kegiatan (`penugasan_petugas`).
* Data pribadi: jangan kirim ke klien selain yang berhak; jangan tampilkan di tampilan Pengawas/Petugas lain.
## Keputusan tambahan (22 Des 2026)
* Migrasi = `p8-5-mitra-profil.sql` (p8-3 sudah terpakai). Tabel tambahan `mitra_tahun`.
* Nilai utama = gabungan (rata-rata per kegiatan, lalu antar kegiatan); rincian Pencacah & Pengawas.
* Viewer tidak melihat no. telp, alamat detail, tempat/tanggal lahir, email.
* Wajib di Profil Saya: domisili, tgl lahir, JK, status kawin, pendidikan, pekerjaan, telp. Alamat detail opsional.
* Kolom tambahan disimpan: tempat lahir, email, posisi, punya/bisa motor, HP Android, laptop, pengalaman CAPI.
* Unduh Excel hasil pencarian hanya Admin. Mitra nonaktif disembunyikan. Info "sedang bertugas" + filter.
* Impor (MT.2): baca file asli berdasarkan NAMA judul kolom (kolom lain diabaikan) + sediakan template; hanya `Status Seleksi = Diterima`; boleh membuat akun baru; `id_pegawai` = SOBAT ID (12 digit, baca sebagai teks).
* Impor tahunan: pilih tahun, pratinjau dulu (baru / diperbarui / tak ada di file -> dinonaktifkan, bisa dikecualikan / aktif kembali). ASN tak tersentuh; peringatan bila masih bertugas atau jumlah nonaktif tak wajar.
* SOBAT ID berubah: cari calon lewat nama + tgl lahir, Admin konfirmasi -> `id_pegawai` diganti (riwayat tetap).
* Beda data wajib: tampil berdampingan lama vs file. Default: isian mitra bila `diubah_mitra_at` terisi, selain itu file. Sel file kosong tidak menimpa.
* Riwayat di modal: per tahun beserta kegiatannya.

## Revisi 22 Des 2026 (menggantikan "ikon di header")
* Profil Saya dibuka dari lembar **Akun** (tab bawah) lewat menu **"Lihat Profil"**, hanya untuk MITRA. Ikon di header dihapus. Bukan tab bawah baru.
* Dropdown Kecamatan & Desa berlabel `(kode) NAMA`, mis. `(010) SELO`, `(001) SELO`; urut berdasarkan kode. Berlaku juga di filter Cari Mitra dan form ubah Admin.

### MT.2a-R: revisi Profil Saya (KERJAKAN PERTAMA)
Basis: src yang sudah ditimpa isi `MT2a.zip`.
Buka: `(mobile)/MobileShell.tsx`, `(mobile)/profil/ProfilForm.tsx`.
1. MobileShell: hapus ikon header; tambah tombol "Lihat Profil" (ke `/profil`) di lembar Akun, di atas Logout, bila `mitra`. Tutup lembar saat diklik.
2. ProfilForm: label opsi `({kode}) {nama}`. API `wilayah` sudah urut kode, tidak perlu diubah.
Selesai bila: menu hanya tampil untuk Mitra; opsi berkode dan urut; tsc bersih.

## Task (satu task = satu chat, kerjakan berurutan)
MT.1 sudah berkode (migrasi `p8-5`, `lib/mitra.ts`, `lib/mitra-data.ts`, `api/mitra`, `[id]`, `profil`, `wilayah`).
Status: [~] MT.2a (berkode, belum uji manual) [~] MT.2a-R (berkode, belum uji manual) [~] MT.2b [~] MT.2c [~] MT.2d [~] MT.2e [ ] MT.3a [ ] MT.3b [ ] MT.3c

### Aturan hemat token (semua task)
* Lampirkan zip `src` (untuk tsc), tetapi HANYA BUKA file di baris "Buka". File lain hanya bila tsc menunjuknya.
* Jangan baca PETA_FILE/schema.sql utuh; cari dengan grep. Jangan cetak ulang isi file di chat.
* Tulis satu file utuh per langkah. Bila kuota menipis: berhenti di file utuh, laporkan sisa langkah.
* Jangan kerjakan isi task berikutnya.

### MT.2a: Profil Saya (mobile), UI saja
Buka: `(mobile)/MobileShell.tsx`, `api/mitra/profil/route.ts`, `api/mitra/wilayah/route.ts`, `lib/mitra.ts`, `middleware.ts`.
Baru: `(mobile)/profil/{page,ProfilForm}.tsx`.
1. `page.tsx`: verifySession, `must_change_password`, hanya MITRA (selain itu 404), bungkus `<Suspense>`.
2. (Diganti, lihat Revisi) menu "Lihat Profil" di lembar Akun.
3. Form: dalam Boyolali = dropdown Kecamatan lalu Desa; luar = 4 teks bebas. Tgl lahir tgl-bln-thn. Field wajib sesuai keputusan.
Selesai bila: simpan, muat ulang, data tetap; field wajib kosong ditolak; ASN tidak melihat ikon.

### MT.2b: Pengurai Excel + template
Buka: `lib/mitra.ts`, `lib/excel.ts`, `api/admin/users/template/route.ts`.
Lampiran tambahan: baris judul + 2-3 baris DATA PALSU dari Excel mitra (jangan file asli penuh).
Baru: `lib/mitra-impor.ts`, `api/mitra/impor/template/route.ts` (Admin).
1. Baca berdasarkan nama judul kolom; kolom lain diabaikan; judul wajib hilang = tolak file.
2. Hanya `Status Seleksi = Diterima`. SOBAT ID = teks 12 digit (angka berformat ilmiah = error baris).
3. Urai domisili `(33) ..., (09) ..., (060) ..., (008) ...`; tgl lahir; SOBAT ID ganda = error.
4. Keluaran: `{ baris: BarisMitra[], galat: {baris:number, pesan:string}[], dilewati:number }`.
Selesai bila: template terunduh; skrip uji kecil (tidak ikut zip) atas data palsu benar.
Catatan: judul kolom sudah dicocokkan dengan contoh.xlsx; ubah di `KOLOM` pada `lib/mitra-impor.ts`. Baris galat tidak masuk `baris[]`: MT.2c jangan menganggapnya "tak ada di file" (jangan dinonaktifkan).

### MT.2c: API pratinjau (tidak menulis apa pun)
Buka: `lib/mitra-impor.ts`, `lib/mitra-data.ts`, `lib/supabase-util.ts`, `migrations/p8-5-mitra-profil.sql`, `api/admin/users/import/route.ts`.
Baru: `lib/mitra-impor-data.ts`, `api/mitra/impor/pratinjau/route.ts` (Admin; input file + tahun).
Keluaran `PratinjauImpor`:
* `baru[]`, `diperbarui[]` (tiap beda: `{field, lama, file, pakaiDefault}`), `nonaktif[]` (+`masihBertugas`), `aktifKembali[]`
* `kandidatGantiId[]` (cocok nama + tgl lahir, SOBAT ID beda), `galat[]`, `peringatan[]`
Aturan: default isian mitra bila `diubah_mitra_at` terisi, selain itu file; sel kosong tidak menimpa; ASN tak tersentuh; paging `.range`.
Ambang "jumlah nonaktif tak wajar": usul >30% mitra aktif (konfirmasi dulu).
Selesai bila: angka tiap kategori cocok dengan file uji; database tidak berubah.

### MT.2d: API terapkan
Buka: `lib/mitra-impor.ts`, `lib/mitra-impor-data.ts`, `lib/mitra-data.ts`, `migrations/p8-5-mitra-profil.sql`.
Baru: `api/mitra/impor/terapkan/route.ts` (Admin).
1. Input: file + tahun + pilihan `{kecualikanNonaktif[], pilihField{}, gantiId[]}`. Server menghitung ulang pratinjau; jangan percaya hasil dari klien.
2. Urutan: ganti ID, akun baru (`123456`, `must_change_password`), perbarui, aktif kembali, nonaktif, catat `mitra_tahun`.
3. Insert/upsert per batch; hash password awal cukup dihitung sekali per impor (hindari lewat 60 detik).
4. Aman diulang: jalankan file sama dua kali tidak membuat data ganda. Kembalikan ringkasan jumlah.
Selesai bila: impor kedua menghasilkan 0 akun baru.

### MT.2e: UI impor Admin
Buka: `admin/users/UsersClient.tsx`, tipe `PratinjauImpor` di `lib/mitra-impor-data.ts`, dua route impor.
Baru: `admin/users/MitraImporPanel.tsx`.
1. Pilih tahun + file (maks 4 MB), tombol Pratinjau, tautan template.
2. Ringkasan per kategori (bisa dibuka), lama vs file berdampingan, centang kecualikan nonaktif, konfirmasi ganti ID.
3. Konfirmasi di dalam halaman, lalu Terapkan dan tampilkan ringkasan.
Selesai bila: alur penuh jalan di browser.

### MT.3a: Lengkapi API Cari Mitra
Buka: `api/mitra/route.ts`, `api/mitra/[id]/route.ts`, `lib/mitra.ts`, `lib/mitra-data.ts`, `lib/rekap-nilai.ts`.
1. Bandingkan dengan keputusan; kerjakan HANYA yang kurang: nilai gabungan + rincian Pencacah/Pengawas, sedang bertugas + filter, sembunyikan nonaktif, riwayat per tahun.
2. 403 selain ADMIN/VIEWER/KETUA_TIM; Viewer tanpa telp, alamat detail, tempat/tgl lahir, email (dibuang di server).
Selesai bila: respons tiap peran benar di tab Network.

### MT.3b: UI daftar + filter + menu
Buka: `(main)/AppShell.tsx`, `(main)/layout.tsx`, `api/mitra/route.ts`.
Baru: `(main)/mitra/{page,MitraClient}.tsx`.
1. Menu "Cari Mitra" sesuai peran; halaman menolak peran lain.
2. Filter domisili, umur, pendidikan, JK, sedang bertugas; tabel + nilai rata-rata; halaman bertahap.
Selesai bila: filter benar, USER biasa tidak bisa membuka URL.

### MT.3c: Modal detail, ubah Admin, unduh Excel
Buka: `(main)/mitra/MitraClient.tsx`, `api/mitra/[id]/route.ts`, `lib/excel.ts`, `(mobile)/profil/ProfilForm.tsx`.
Baru: `(main)/mitra/MitraModal.tsx`, `api/mitra/unduh/route.ts`.
1. Modal biodata + riwayat per tahun.
2. Admin: ubah profil (pakai ulang ProfilForm bila memungkinkan).
3. Unduh Excel hasil filter, hanya Admin (dicek server).
Selesai bila: Viewer/Ketua Tim tidak bisa mengunduh.