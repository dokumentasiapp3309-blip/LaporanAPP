# BACKLOG 11 — Sesi pertemuan (kelas pelatihan, rapat evaluasi)
Keputusan: "Jenis Pertemuan" diatur Admin, bukan kegiatan utama. Sesi ada di dalam tab: pelatihan di tab 1, rapat evaluasi di tab Lapangan.
Satu peserta satu kelas pelatihan. Pelatihan tanpa surat tugas. Dokumen evaluasi yang berbeda ditandai opsional (tidak menahan progres).
Rapat Rutin tetap satu tab. Data lama menjadi sesi pertama. Satu sesi saja = tampilan seperti sekarang.
(2026-12-25, dari INDEX) Rapat evaluasi insidental, terpisah dari pilihan Pelatihan; ditambahkan kapan saja dengan tanggal dan lokasi sendiri. Pelatihan = Tidak tidak menyembunyikan Daftar Hadir.

| Langkah | Kerjakan | Baca hanya | Selesai bila | Status |
|---|---|---|---|---|
| 11.1 | Migrasi jenis_pertemuan, sesi, sesi_peserta (+ pindahkan data lama); halaman Admin jenis | schema.sql (tabel kegiatan, dokumen), satu halaman Admin serupa sebagai contoh | jenis bisa dikelola | lulus uji manual |
| 11.2a | Migrasi p8-10 (sesi.gelombang; sesi tunggal mengikuti kegiatan), API + tambah/ubah/hapus sesi, buat banyak sekaligus | KegiatanDetailClient.tsx, app/api/kegiatan/[id]/penugasan/route.ts (GET), p8-9 | contoh gelombang/kelas tersimpan | lulus uji manual |
| 11.2b | Pilih peserta per sesi (massal, cari, saring "belum dapat kelas") | hasil 11.2a, penugasan/route.ts (GET) | tiap peserta hanya di satu kelas | lulus uji manual |
| 11.3 | Daftar Hadir per sesi; {{gelombang}}, {{kelas}}; tanggal & lokasi dari sesi | KegiatanDetailClient.tsx (DaftarHadirPanel), app/api/kegiatan/[id]/daftar-hadir/route.ts, lib/field-dokumen.ts | cetak per kelas benar; jabatan manual | berkode, belum uji manual |
| 11.4 | Unggah dokumen per sesi + progres (opsional diabaikan) | app/api/kegiatan/[id]/dokumen/route.ts, lib/progres.ts, lib/progres-data.ts | progres benar | berkode, belum uji manual |

## Rencana gelombang & kelas (2026-12-25)
Waktu dan lokasi pelatihan bisa berbeda-beda. Satu sesi = satu gelombang + lokasi + kelas + tanggal.

| Gelombang | Lokasi | Kelas | Tanggal |
|---|---|---|---|
| 1 | A | - | 1-2 |
| 2 | A | - | 3-4 |
| 1 | B | A | 1-2 |
| 1 | B | B | 1-2 |

* Gelombang dan kelas boleh kosong. Tanggal dan lokasi diisi per sesi.
* Kombinasi gelombang + lokasi + kelas tidak boleh kembar dalam satu kegiatan.
* Buat banyak sekaligus: isi gelombang, lokasi, tanggal, daftar kelas (A, B, C) -> satu sesi per kelas.
* Satu peserta tetap satu sesi pelatihan. Rapat evaluasi memakai bentuk yang sama, tanpa batasan itu.
* Satu sesi dengan tanggal/lokasi kosong = mengikuti kegiatan, tampilan seperti sekarang. p8-10 mengosongkan salinan p8-9 yang masih sama dengan data kegiatan. Kegiatan baru/duplikat tidak perlu baris sesi.
* Begitu sesi lebih dari satu, tiap sesi wajib punya tanggal dan lokasi sendiri (sesi pertama diisi dulu).
* Sesi yang punya dokumen tidak bisa dihapus.

## Catatan 11.1 (untuk langkah berikutnya)
* Migrasi p8-9-sesi-pertemuan.sql. Tabel: jenis_pertemuan (kategori PELATIHAN|EVALUASI), sesi, sesi_peserta (user_id); kolom dokumen_kegiatan.sesi_id.
* sesi dan sesi_peserta wajib diisi `kategori` (sesi_peserta juga `kegiatan_id`); database menolak peserta di dua kelas pelatihan.
* Sesi pertama hanya dibuat untuk kegiatan Lapangan dengan pelatihan, dari tanggal kegiatan + lokasi_pelatihan. Rapat Rutin tanpa sesi.
* Data pindahan adalah salinan saat migrasi dijalankan. Penyelarasan ditangani 11.2a (lihat Rencana gelombang & kelas).
* Sesi pertama tanpa baris sesi_peserta = semua petugas (selama hanya satu sesi). Kegiatan tanpa sesi = pakai field kegiatan seperti sekarang.
* dokumen_kegiatan.sesi_id NULL = sesi pertama (unggahan sebelum 11.4).
* Penugasan dihapus tidak menghapus sesi_peserta: saring dengan penugasan aktif.

## Catatan 11.2a
* Migrasi p8-10-sesi-gelombang.sql: sesi.gelombang; semua sesi tunggal dikosongkan (salinan p8-9, termasuk yang sudah basi), sekali saja.
* API api/kegiatan/[id]/sesi; panel SesiPanel.tsx: pelatihan di tab 1, rapat evaluasi di tab Lapangan (tahap 3).
* Kegiatan baru/duplikat tanpa baris sesi = mengikuti kegiatan. Rapat evaluasi selalu wajib tanggal dan lokasi.
* Kombinasi kembar dilarang hanya untuk pelatihan (evaluasi boleh berulang di tanggal lain).
* (2026-12-25) Uji 11.2a: panel sesi tampil 2x (key kembar dengan DokumenPanel), diperbaiki. Uji ulang.

## Catatan 11.2b
* Route sesi yang sama: GET ?peserta=1, PATCH { sesi_id, user_ids }. Peserta = petugas dengan penugasan aktif.
* Memilih peserta yang sudah di kelas lain = dipindahkan. Rapat evaluasi boleh di lebih dari satu sesi.

## Catatan 11.3
* (Dirombak setelah 11.3 pertama) Peserta sesi diatur HANYA lewat tombol "Peserta". Daftar Hadir dicetak dari baris sesi (DaftarHadir.tsx) = peserta sesi + tambahan (panitia/narasumber/tamu, tidak disimpan).
* Kartu Daftar Hadir mandiri (tab 1) hanya bila belum ada sesi pelatihan. GET mengirim sesi, petugas_ids, panitia_ids; POST menerima { kategori, sesi_id }.
* Tanggal dan lokasi dari sesi; kosong = mengikuti kegiatan. {{lokasi_pelatihan}} dan {{tgl_kegiatan}} dipakai juga untuk evaluasi.
* Peserta sesi kosong = semua petugas (pelatihan lebih dari satu sesi: kosong, cetak bernama dimatikan).
* Berkas evaluasi disimpan di sub-folder Drive "3 - Lapangan".
* Dropdown lokasi: lokasi kegiatan + semua sesi kegiatan, plus "Lokasi baru".

## Catatan 11.3 (tambahan) dan 11.4
* Peserta tambahan: isian Jabatan per orang (saran Panitia, Ketua Tim, Inda, Narasumber, Sit In) mengganti {{status_tugas}}; {{jabatan}} tetap jabatan pegawai. Tidak disimpan.
* GET dokumen?tahap=1|3 mengirim `sesi` dan `dokumen[].sesi_id`; POST menerima `sesi_id`.
* Tahap 1: pilihan sesi muncul bila sesi > 1. NULL = sesi pertama.
* Tahap 3: pilihan muncul bila ada rapat evaluasi. NULL = "Umum (lapangan)".
* Progres: hanya pelatihan yang dihitung per sesi (lib/progres.ts, progres-data.ts).
