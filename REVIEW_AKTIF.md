# REVIEW_AKTIF (lampirkan file ini; REVIEW_ARSIP.md disimpan di komputer saja)

## Aturan hemat kuota
1. Satu chat = satu tugas (satu sesi review, atau perbaikan beberapa nomor).
2. JANGAN mengetik ulang file ini. Ubah hanya baris yang perlu memakai skrip, lalu serahkan filenya.
3. Temuan selesai/dipasang dikeluarkan dari tabel; nomornya dicatat di daftar "menunggu uji".
4. Posisi terakhir: simpan 3 catatan terbaru, tiap catatan maksimal 2 kalimat.
5. Status: Belum -> Dipasang (menunggu uji) -> Selesai (hanya bila pemilik mengonfirmasi). Jangan menomori ulang.
6. Sebelum mulai, cocokkan nomor sesi/temuan dengan permintaan; bila tertinggal, katakan. Jangan mengarang.
7. Bila stack, pola, atau migrasi berubah, perbarui juga KONTEKS_RINGKAS.

## Prompt
- Review: "Review Sxx saja, jangan ubah kode. Maksimal 10 temuan terpenting. Catat di REVIEW_AKTIF."
- Perbaikan: "Perbaiki temuan [nomor]. Kirim hanya file berubah dan cara uji singkat."
- Tampilan: "Kerjakan Ux sesuai PANDUAN_DESAIN, tanpa mengubah logika, API, atau hak akses."


## Keputusan yang sudah dibuat (jangan diusulkan lagi)
- Data harus real-time, tanpa cache di sisi klien.
- Password awal tidak acak; perlindungan lewat pembatasan percobaan login.
- Notifikasi dalam aplikasi dilewati.
- Temuan 60 (nol di depan NKS/no urut saat tempel) tidak diperbaiki.
- Temuan 41, 51, dan 63 tidak diperbaiki.
- Temuan 102 bagian B (transaksi) diabaikan.
- Temuan 154: Kwitansi/DP Riil tetap boleh dicetak saat Diajukan. Temuan 160: tidak ada aturan urutan tanggal.
- 230: Alokasi boleh memindahkan sampel ke petugas yang bukan pemilik SLS-nya.
- 281: "tertinggal" = belum selesai dan di bawah target jadwal; tanpa tanggal/arsip = belum selesai.
- 254: petugas tidak boleh menghapus foto sampel DIGANTI/TIDAK_DIGUNAKAN.
- 231: petugas tidak boleh membatalkan pengalihan; hanya pengelola atau Pengawas.
- 285: tidak diperbaiki; koreksi lewat impor sampel baru. Aturan status tetap fleksibel (pengelola masih boleh membatalkan Selesai lewat server).
- 286: SLS yang sudah ada sampel tidak boleh dipindah atau dibatalkan pembagiannya.
- 336: tidak ubah kode (tarif berubah setahun sekali). Ganti tarif setelah semua laporan perjalanan tahun sebelumnya disetujui; laporan disetujui tetap memakai tarif tersimpan.
- 357: di kegiatan arsip, daftar sesi dan peserta hanya-baca untuk pengelola.
- 8: akun ber-password awal dibiarkan (keputusan pemilik: aplikasi internal).
- Backup database lewat pg_dump manual; tidak dibuat menu backup/restore di Admin.

## Sesi yang belum dikerjakan
Sesi Isi, P2 Performa: Network & log

## Menunggu uji pemilik (rincian di arsip)
Kosong. Semua perbaikan terpasang sampai nomor 361 sudah diuji dan dikonfirmasi pemilik (2026-12-30).

## Temuan terbuka
| No | Sesi | Tingkat | Jenis | File:baris | Masalah | Saran | Status |
|---|---|---|---|---|---|---|---|
| 9 | D1 | Sedang | Pemulihan | migrations | Urutan hanya tercatat di catatan; urutan abjad salah (p8-10 sebelum p8-2); schema.sql gagal jika diulang setelah p7-2; p5-3 jangan diulang setelah p8-1 | Simpan daftar urutan; uji restore | Belum |
| 11 | D1 | Rendah | Sampah | public/*.svg (5 file) | Bawaan Next.js, tidak dirujuk kode | Hapus | Belum (folder public tidak ada di zip) |
| 43 | S02 | Rendah | UX | MenuAksi.tsx | Dugaan: menu terpotong di tabel | Uji | Belum (uji tampilan) |
| 107 | S07 | Rendah | Sampah/Duplikat | AlokasiForm.tsx:23, 47; PenugasanPanel | Terbukti: prop kecamatan/desa tidak dipakai, wilayah selalu kosong; aturan PML/PPL dan daftar centang petugas ditulis dua kali. | Hapus prop; satukan aturan dan daftar. | Sebagian, sudah diuji |
| 147 | S09 | Rendah | Performa | api/kegiatan/[id]/perjadin/route.ts:213, 365 | Terbukti: GET berurutan, rekap membaca ulang semua laporan, dan opsi form (desa, tarif, tanggal) dikirim di setiap muat. Dugaan: terasa lambat; ukur di P2. | Paralelkan; pakai ulang data; opsi hanya saat form dibuka (cek pemakai di S10/S11). | Sebagian (server diparalelkan; opsi form masih dikirim tiap muat) |
| 171 | S11 | Rendah | Bug | [id]/LaporanWizard.tsx (simpan; baris 376-400); api/kegiatan/[id]/perjadin (POST) | Dugaan: bila POST berhasil tetapi respons hilang (sinyal putus), menekan Lanjut lagi membuat draf kedua yang memakan kuota. Terbukti: tidak ada pencegah ganda. | Uji dengan mematikan jaringan; bila terbukti, kirim kunci unik per form. | Belum |
| 176 | S11 | Rendah | UX | PreviewCetakModal.tsx:115 | Dugaan: di HP, "Buka PDF" memakai alamat blob di tab baru; pada sebagian HP/PWA bisa kosong atau hanya terunduh. | Uji di HP Android dan iPhone sebelum diubah. | Belum |
| 182 | S11 | Rendah | Performa | lib/foto-client.ts | Terbukti di uji lokal: kompresi foto dengan web worker mengambil skrip dari cdn.jsdelivr.net. Dugaan: menambah jeda saat sinyal lemah. | Sajikan skrip dari aplikasi sendiri (opsi libURL) atau matikan web worker; ukur dulu. | Belum |
| 183 | S12 | Sedang | Keamanan | lib/docgen.ts:784 | Terbukti: foto dibuka "siapa saja yang punya tautan" selama disisipkan. Bila fungsi mati (batas 60 detik), izin tidak dicabut dan tidak ada pembersihan. Dua cetak bersamaan atas foto yang sama: yang selesai dulu menutup izin, foto cetak lainnya bisa gagal. | Bersihkan izin publik yang tertinggal secara berkala; coba sekali lagi foto yang gagal. | Sebagian, sudah diuji |
| 184 | S12 | Sedang | Bug | lib/docgen.ts:238 | Terbukti: ulang hanya 2x dengan jeda 0,4 dan 0,8 detik; 403 rate limit Drive tidak diulang. Dugaan: cetak beruntun melewati kuota tulis Docs per menit (satu akun untuk semua pengguna) lalu gagal. | Cek log 429/403; bila ada, jeda lebih panjang dan kenali rate limit 403. | Belum |
| 186 | S12 | Sedang | Bug | lib/drive.ts:126 | Terbukti: cari lalu buat tanpa kunci. Dugaan: dua unggahan pertama bersamaan membuat folder kembar, dan file tersebar. | Cek folder kembar di Drive; bila ada, simpan ID sub-folder atau antre pembuatannya. | Sebagian, sudah diuji |
| 191 | S12 | Rendah | Bug | lib/docgen.ts:665 | Dugaan: ekspor Drive dibatasi 10 MB; dokumen berisi 5 foto besar bisa gagal dicetak. | Ukur ukuran hasil LAP_PERJADIN berfoto 5. | Belum |
| 192 | S12 | Rendah | Bug | app/api/kegiatan/[id]/dokumen/route.ts:172 | Terbukti: galat baca jenis lama dan nama pengunggah diabaikan (file lenyap dari daftar/nama kosong). File dengan jenis_id kosong tidak pernah tampil (dugaan bisa terjadi bila jenis dihapus; cek foreign key). | Teruskan galat; tampilkan file tanpa jenis di kelompok tersendiri. | Sebagian, sudah diuji |
| 195 | S12 | Rendah | Performa | app/api/kegiatan/[id]/dokumentasi-umum/route.ts:87 | Terbukti: tiap thumbnail mengulang pemeriksaan sesi, hak kegiatan, penugasan, dan baris foto sebelum mengambil dari Drive. | Ukur di P2; bila lambat, pakai tautan bertanda tangan untuk thumbnail. | Belum |
| 196 | S12 | Rendah | Bug | app/api/kegiatan/[id]/dokumentasi-umum/route.ts:168 | Terbukti: batas 20 foto (juga batas file per jenis di dokumen) dihitung sebelum unggah tanpa kunci; unggahan bersamaan bisa melampaui. | Biarkan, kecuali batas harus ketat. | Belum |
| 202 | S13 | Sedang | Performa | api/kegiatan/[id]/daftar-hadir/route.ts:138-191; KegiatanDetailClient.tsx:423 | Terbukti: GET mengirim semua pengguna aktif (dipotong 3.000 diam-diam) dengan query berurutan. Kartu mandiri tetap mengambilnya walau lalu disembunyikan karena sesi sudah ada; tiap baris sesi yang dibuka mengambil lagi. | Jangan pasang kartu bila sudah ada sesi; ambil daftar pengguna saat mencari; paralelkan. | Sebagian, sudah diuji |
| 210 | S13 | Rendah | Upgrade | api/kegiatan/[id]/daftar-hadir/route.ts:385-429 | Terbukti: tiap cetak membuat PDF+DOCX baru di Drive yang tidak dicatat; file menumpuk dan tautannya hilang saat panel ditutup. | Konfirmasi perlu tidaknya riwayat; atau ganti file lama. | Belum |
| 211 | S13 | Rendah | Performa | api/kegiatan/[id]/daftar-hadir/route.ts:27, 388 | Dugaan: 300 peserta dalam satu permintaan bisa melewati batas 60 detik. | Ukur di P2 dengan jumlah peserta terbesar. | Belum |
| 213 | U0 | Sedang | UX | src (tampilan) | Tab/pemilih punya banyak gaya berbeda (garis bawah, segmented, pil biru, tombol berbingkai) sehingga tingkatnya tak terbaca | Hirarki navigasi panduan bagian 3 | Sebagian (U4-U7b dipasang, sudah diuji) |
| 214 | U0-U7 | Sedang | UX | src (tampilan) | 366 <button>, hanya 74 pemakaian ui-btn; banyak biru ditulis manual | Pakai ui-btn; satu utama per area | Sebagian (U4-U7b dipasang, sudah diuji) |
| 215 | U0-U7 | Rendah | UX | src (tampilan) | 30 <h1> dengan 14 gaya | JudulHalaman | Sebagian (U4-U7b dipasang, sudah diuji) |
| 216 | U0-U7 | Sedang | UX | src (tampilan) | Status tidak punya satu komponen (101 pemakaian rounded-full di 34 file, tidak semuanya status) | Komponen Status, empat status | Sebagian (U4-U7b dipasang, sudah diuji) |
| 217 | U0-U7 | Rendah | UX | src (tampilan) | 93 pemakaian teks 10-11px di 28 file (sebagian dinaikkan globals.css) | Minimal text-xs | Sebagian (U4-U7b dipasang, sudah diuji) |
| 218 | U0 | Sedang | UX | src (tampilan) | 13 lapisan fixed inset-0 di 10 file; dugaan perilaku fokus/Esc tidak seragam | Satu komponen Dialog | Sebagian (U4-U7b dipasang, sudah diuji) |
| 232 | S14 | Sedang | Performa | api/kegiatan/[id]/sampel/route.ts:432 | Terbukti: tiap halaman, cari, saring, dan pohon memuat seluruh sampel dalam cakupan lalu disaring di server aplikasi. | Ukur dulu; pindahkan saring/paging/hitung ke database. | Belum |
| 233 | S14 | Rendah | Performa | api/kegiatan/[id]/sampel/alokasi/route.ts:103 | Terbukti: Alokasi mengirim semua sampel tanpa paging dan membaca master kecamatan/desa dua kali. | Gabungkan kolom nama+kode. | Belum |
| 238 | S14 | Rendah | Bug | api/kegiatan/[id]/sampel/foto/route.ts:177 | Terbukti: batas 5 foto dihitung sebelum unggah; unggahan bersamaan bisa melewatinya. | Batasi di database bila perlu. | Belum |
| 239 | S14 | Rendah | Sampah | api/kegiatan/[id]/sampel/route.ts:62 | Terbukti: ambilSesi, PERAN_PENGELOLA, dan pemetaan alih ditulis berulang; route sampel 49 KB. | Satukan di lib saat memperbaiki yang lain. | Belum |
| 256 | S16 | Sedang | Bug | api/kegiatan/[id]/sampel/import/route.ts:158 | Dugaan: dua impor bersamaan sama-sama lolos penyaringan kembar sehingga sampel dobel (tergantung constraint database yang tidak terlampir). | Periksa constraint; bila tidak ada, kunci impor per kegiatan lewat RPC. | Belum |
| 257 | S16 | Sedang | Bug | api/kegiatan/[id]/sampel/import/route.ts:218 | Terbukti (rancangan): "Ganti semua" menyisipkan data baru lalu menghapus lama secara terpisah; bila fungsi mati di antaranya, kedua set tertinggal. | Satukan sisip dan hapus dalam satu RPC. | Belum |
| 261 | S16 | Rendah | Bug | api/kegiatan/[id]/sampel/foto/route.ts:270 | Terbukti (rancangan): dua penghapusan bersamaan bisa membuat sampel Berhasil pada kegiatan wajib foto tidak punya foto. | Batasi di database bila perlu (bersama 238). | Belum |
| 264 | S16 | Rendah | Bug | lib/excel.ts:398 | Terbukti: NKS/no urut yang tersimpan sebagai angka kehilangan nol di depan sehingga impor ulang tidak dikenali kembar; template hanya memformat Teks 2.000 baris dari batas 20.000. | Peringatkan sel angka, atau samakan format pembanding. | Belum |
| 272 | S17 | Rendah | UX | api/kegiatan/[id]/sampel/route.ts (lihat=cadangan) | Terbukti: cadangan dipotong 100 tanpa kotak cari atau keterangan di HP, walau server mendukung q. | Tambah cari atau keterangan. | Belum |
| 273 | S17 | Rendah | Performa | (mobile)/petugas/[id]/page.tsx (muatData) | Terbukti (kode): di atas 100 sampel, tiap halaman memuat ulang seluruh sampel di server, dan ini terjadi setelah setiap simpan. | Sediakan satu permintaan untuk semua sampel milik sendiri. | Belum |
| 284 | S19 | Rendah | Performa | api/kegiatan/monitoring/route.ts | Terbukti: tab Arsip memuat sampel semua tahun (layar tidak mengirim parameter tahun); akan makin berat. | Batasi per tahun dengan pilihan tahun. | Belum |
| 295 | S21 | Sedang | Performa | api/kegiatan/[id]/galeri/route.ts:233-257 | Terbukti (kode): tiap halaman atau saringan memuat semua sampel, lalu foto per 100 sampel secara berurutan. Dugaan: lambat bila sampel ribuan. | Ukur di P2; paralelkan, lalu pindahkan saring/paging ke database bila perlu. | Sebagian (query foto/nama/SLS diparalelkan, sudah diuji; saring/paging di database menunggu ukuran P2) |
| 307 | S22 | Rendah | Bug | (mobile)/PulsaKartu.tsx:64 | Dugaan: bila unggahan tersimpan tetapi jawaban hilang (sinyal putus), foto tetap di pratinjau dan Kirim lagi membuat foto ganda (memakan kuota 3). | Uji dengan mematikan jaringan; bila terbukti, cocokkan dengan daftar server sebelum kirim ulang. | Belum |
| 308 | S22 | Rendah | Bug | api/kegiatan/[id]/rekap-translok/route.ts:386 | Dugaan: dua 'Buat PDF & DOCX' bersamaan bisa menghasilkan dua baris dokumen_spj dan file Drive tertinggal (tergantung indeks unik untuk perjadin_id NULL; migrasi tidak terlampir). | Periksa indeks; bila tidak ada, tambah indeks unik parsial. | Belum |
| 315 | S23 | Rendah | Performa | app/api/admin/users/import/route.ts:161-185 | Terbukti: perbarui mengirim satu query per baris (20 paralel). Dugaan: ribuan baris melewati batas 60 detik. | Ukur di P2; bila lambat, upsert per potongan. | Belum |
| 324 | S24 | Rendah | Performa | app/api/mitra/route.ts:55-139 | Terbukti: tiap ketikan (jeda 350 ms), halaman, atau saringan memuat semua mitra, profil, nilai, dan tugas. | Ukur di P2; pindahkan saring/paging ke database bila lambat. | Sebagian (nilai hanya dibaca untuk mitra yang tampil; sudah diuji; saring/paging di database menunggu ukuran P2) |
| 330 | S25 | Rendah | Bug | lib/mitra.ts:3-6; (main)/admin/instansi/InstansiForm.tsx:180-198 | Terbukti: kode wilayah dan nama kabupaten bisa diubah di Instansi, tetapi modul mitra menulis tetap 33/09 Boyolali. | Biarkan bila aplikasi hanya untuk Boyolali; atau baca dari Instansi. | Belum |
| 333 | S25 | Rendah | Upgrade | app/api/admin/template/route.ts:82-97, 125-138 | Terbukti: tautan tidak diuji saat disimpan; dokumen yang tak bisa diakses baru ketahuan saat cetak. | Jalankan Periksa sesudah simpan bila tautan berubah. | Belum |
| 334 | S25 | Rendah | Keamanan | app/api/admin/template/route.ts:99, 143; jenis-upload/route.ts:111, 157; instansi/route.ts:166; template/periksa/route.ts:45 | Terbukti: audit hanya menyimpan nilai baru (ID baris template/jenis kosong); perubahan daftar placeholder lewat Periksa tidak diaudit. | Catat nilai lama untuk kolom penting dan isi entitasId. | Belum |
| 335 | S25 | Rendah | Bug | (main)/admin/template/TemplateClient.tsx:394-412 | Terbukti: tidak ada pencegah jawaban lama menimpa yang baru saat saringan tipe/tahap diganti cepat. | Abaikan jawaban usang. | Belum |
| 360 | P1 | Rendah | Performa | (main)/kegiatan/[id]/KegiatanDetailClient.tsx:159-177,511 | Terbukti (HAR, region dub1): api/dokumen baru diminta sesudah api/progres selesai (0,49 + 0,44 dtk berurutan); selesai 1,7 dtk. | Muat paralel bila tahap awal bisa ditentukan lebih dulu. | Belum |

## Kelompok perbaikan (A wajib, B disarankan, C perlu rencana, D cek dulu, E boleh diabaikan)
### Temuan terbuka (per 2026-12-30)
| Kelompok | No | Ringkasnya | Risiko | Usaha |
|---|---|---|---|---|
| B | 147 | Opsi form perjadin masih dikirim di setiap muat (dicek S11: masih; baru dipakai saat form dibuka) | Rendah | Kecil |
| B | 192 | Dokumen dengan jenis_id kosong tidak tampil (cek foreign key) | Rendah | Kecil |
| B | 202 | Daftar Hadir per baris sesi masih memuat semua pengguna (dipotong 3.000) | Sedang | Sedang |
| B | 213 | Tab/pemilih punya banyak gaya berbeda (garis bawah, segmented, pil biru, tombol berbingkai) sehingga tingkatnya tak terbaca | Rendah | Sedang |
| B | 214 | 366 <button>, hanya 74 pemakaian ui-btn; banyak biru ditulis manual | Rendah | Sedang |
| B | 215 | 30 <h1> dengan 14 gaya | Rendah | Kecil |
| B | 216 | Status tidak punya satu komponen (101 pemakaian rounded-full di 34 file, tidak semuanya status) | Rendah | Sedang |
| B | 217 | 93 pemakaian teks 10-11px di 28 file (sebagian dinaikkan globals.css) | Rendah | Kecil |
| B | 218 | 13 lapisan fixed inset-0 di 10 file; dugaan perilaku fokus/Esc tidak seragam | Sedang | Sedang |
| B | 233 | Alokasi mengirim semua sampel tanpa paging dan membaca master kecamatan/desa dua kali. | Rendah | Kecil |
| C | 183 | Izin publik foto tertinggal bila fungsi mati (foto gagal kini dicoba ulang) | Sedang | Sedang |
| C | 186 | Folder kembar antar instance server (dalam satu instance sudah dicegah) | Sedang | Sedang |
| C | 195 | Thumbnail galeri memicu banyak query | Sedang | Sedang |
| C | 232 | tiap halaman, cari, saring, dan pohon memuat seluruh sampel dalam cakupan lalu disaring di server aplikasi. | Sedang | Besar |
| C | 257 | "Ganti semua" menyisipkan data baru lalu menghapus lama secara terpisah; bila fungsi mati di antaranya, kedua set tertinggal. | Sedang | Sedang |
| C | 261 | dua penghapusan bersamaan bisa membuat sampel Berhasil pada kegiatan wajib foto tidak punya foto. | Sedang | Sedang |
| C | 264 | NKS/no urut yang tersimpan sebagai angka kehilangan nol di depan sehingga impor ulang tidak dikenali kembar; template hanya memformat Teks 2.000 baris dari batas 20.000. | Sedang | Kecil |
| D | 43 | Menu terpotong di tabel (uji tampilan) | Rendah | Kecil |
| D | 256 | dua impor bersamaan sama-sama lolos penyaringan kembar sehingga sampel dobel (tergantung constraint database yang tidak terlampir). | Sedang | Sedang |
| D | 127 | Ukur durasi satu lampiran besar | Sedang | Kecil |
| D | 128 | Ukur durasi 3 surat per permintaan | Rendah | Kecil |
| D | 129 | Konfirmasi: nomor harus unik antar kegiatan? (kini hanya peringatan) | Rendah | Kecil |
| D | 171 | Draf ganda bila sinyal putus (uji) | Sedang | Kecil |
| D | 176 | "Buka PDF" di HP (uji) | Rendah | Kecil |
| D | 181 | Daftar kecamatan/desa vs papan ketik (uji HP asli) | Rendah | Kecil |
| D | 182 | Skrip kompresi foto diambil dari CDN (ukur) | Rendah | Kecil |
| D | 184 | Cetak beruntun bisa kena kuota Google | Rendah | Kecil |
| D | 191 | Batas ekspor 10 MB (ukur) | Rendah | Kecil |
| D | 210 | File Daftar Hadir menumpuk di Drive | Sedang | Sedang |
| D | 211 | Ukur durasi Daftar Hadir 300 peserta | Rendah | Kecil |
| D | 249 | server mengizinkan Pengawas membatalkan pengalihan, tetapi tidak ada layar yang memberinya tombol itu. | Sedang | Sedang |
| E | 9 | Catatan urutan migrasi; uji restore tetap baik dilakukan | Rendah | Kecil |
| E | 11 | SVG bawaan Next.js | Rendah | Kecil |
| E | 107 | Prop mati sudah dihapus; sisa: aturan PML/PPL ditulis dua kali | Sedang | Kecil |
| E | 196 | Batas jumlah file bisa terlampaui | Sedang | Sedang |
| E | 238 | batas 5 foto dihitung sebelum unggah; unggahan bersamaan bisa melewatinya. | Sedang | Kecil |
| E | 239 | ambilSesi, PERAN_PENGELOLA, dan pemetaan alih ditulis berulang; route sampel 49 KB. | Sedang | Sedang |
| E | 251 | sesudah mengalihkan, antrean dimuat dua kali. | Rendah | Kecil |
| E | 272 | Terbukti: cadangan dipotong 100 tanpa kotak cari atau keterangan di HP, walau server mendukung q. | Rendah | Kecil |
| C | 273 | Terbukti (kode): di atas 100 sampel, tiap halaman memuat ulang seluruh sampel di server, dan ini terjadi setelah setiap simpan. | Sedang | Sedang |
| C | 284 | Terbukti: tab Arsip memuat sampel semua tahun (layar tidak mengirim parameter tahun); akan makin berat. | Sedang | Sedang |
| C | 295 | Galeri masih memuat semua sampel dan foto tiap halaman (pembacaan sudah paralel) | Sedang | Sedang |
| D | 307 | Foto bukti ganda bila sinyal putus (uji) | Rendah | Kecil |
| D | 308 | Rekap ganda bila dibuat bersamaan (cek indeks) | Rendah | Kecil |
| D | 315 | Impor perbarui ribuan baris (ukur) | Rendah | Sedang |
| D | 324 | Cari Mitra memuat semua data tiap permintaan (ukur) | Sedang | Sedang |
| E | 330 | Wilayah mitra ditulis tetap | Rendah | Sedang |
| B | 333 | Tautan template tidak diuji saat simpan | Rendah | Kecil |
| B | 334 | Audit master tanpa nilai lama | Rendah | Kecil |
| E | 335 | Daftar jenis bisa usang | Rendah | Kecil |
| B | 360 | Detail kegiatan: progres dan dokumen dimuat berurutan | Rendah | Sedang |

## Posisi terakhir
- U8 (2026-12-30): semua butir UJI_U8 lulus menurut pemilik, termasuk ganti peran; 356 dan 357 Selesai. Nomor temuan baru mulai 362.
- F1 (2026-12-30): sebelum dipakai luas, pastikan deploy 358/359/361, cek temuan 8, dan uji restore (9); sisanya boleh ditunda. Nomor temuan baru mulai 362.
- 2026-12-30: pemilik mengonfirmasi semua perbaikan terpasang berhasil diuji; status diperbarui. Nomor temuan baru mulai 362.
