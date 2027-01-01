# CATATAN P4 (diperbarui tiap akhir sesi, lampirkan di chat berikutnya)
| Sesi | Status | Berkas yang dibuat/diubah | Catatan untuk sesi berikutnya |
|---|---|---|---|
| A | selesai, belum dijalankan di Supabase | 05_opname.sql | B: lihat catatan sesi A |
| B | selesai, belum diuji di aplikasi | lib/persediaan/opname.ts, api/persediaan/opname/route.ts, opname/[id]/route.ts, serah/[id]/route.ts, stok/route.ts, stok/rusak/route.ts, lib/audit-aksi.ts, proxy.ts | C: kontrak di catatan sesi B |
| C | selesai, belum diuji di aplikasi | persediaan/opname/ (page, OpnameClient, umum, [id]/page, [id]/IsiClient), layout.tsx, pengaturan (API + layar) | D: tombol Unduh BA di opname/[id]/IsiClient.tsx untuk status SELESAI |
| D | selesai, belum diuji di aplikasi | lib/persediaan/ba-opname.ts, ba-logo.ts, xlsx-mini.ts, api/persediaan/opname/[id]/ba/route.ts, opname/[id]/IsiClient.tsx | E: xlsx-mini.ts bisa dipakai bila laporan perlu diunduh |
| E | selesai, belum diuji di aplikasi | 06_laporan.sql, api/persediaan/laporan, api/persediaan/kartu, persediaan/laporan/ (page, LaporanClient), layout.tsx | F: HAPUS sudah ikut di kartu dan laporan |
| F | belum | | |

## Bawaan dari P3
- P3 A-F sudah ada kodenya (API stok dan rusak ikut di paket P4-B). A belum dijalankan di Supabase; B, C, F belum diuji di aplikasi.
- Status permintaan: DIAJUKAN, DISERAHKAN, BATAL. Ada stok_keluar dan stok_rusak (04_serah.sql).
- Pengelola: wajibPengelola() di lib/persediaan/serah.ts.
- proxy.ts memblokir tulisan Viewer; API persediaan baru perlu dikecualikan.
- Serah memakai urutan FIFO: tanggal, urutan, stok_id.

## Konfirmasi pemilik (1 Januari 2027)
- Selisih disesuaikan (setuju); tanggal opname manual, boleh mundur; Total termasuk rusak/usang; penanda tangan Kepala BPS dan pengelola; acuan Sheet1.
- Belum ada jawaban: apakah saldo awal di aplikasi sudah sesuai Sheet1 (cek: Amplop Coklat Folio Rp750 = 191).
- Sesi E: lampirkan contoh laporan bulanan dan kartu stok bila ada.

## Catatan sesi
### Sesi A
- RPC: buat_opname(p_tanggal,p_oleh) -> uuid; simpan_opname(p_id,p_items); selesaikan_opname(p_id,p_nomor,p_tanggal_ttd) -> 'OK' | 'STOK_BERUBAH' (jadikan 409); batal_opname(p_id) untuk draf dan selesai; hapus_rusak(p_items,p_tanggal,p_nomor,p_oleh).
- Baca saja: buku_stok(p_t), buku_lapisan(p_t), saldo_rusak(p_stok,p_jenis,p_t).
- Galat = pesan exception. BELUM_DIHITUNG, ALASAN_WAJIB, STOK_KURANG dari opname bisa berbentuk "KODE: nama barang". Lainnya: NOMOR_KOSONG, PENANDA_TANGAN_KOSONG, TIDAK_BISA_DIUBAH, ITEM_TIDAK_COCOK.
- Sesi B: trigger bisa memunculkan TERKUNCI_OPNAME (dan TIDAK_BISA_DIBATALKAN) di serah, batal serah, stok masuk, rusak. Tambahkan pesannya di lib/persediaan/serah.ts dan API stok.
- selesaikan_opname butuh kepala_id dan pengelola_ttd_id. Sebelum layar sesi C ada: update pengaturan_persediaan set kepala_id = (select user_id::text from users where id_pegawai = 'ISI') where id = 1;
- Diuji di Postgres lokal dengan tabel users tiruan (bukan Supabase); file 02-05 dijalankan dua kali.
### Sesi B
- GET /api/persediaan/opname -> {items:[{opname_id,tanggal,status,nomor_ba,tanggal_ttd,selesai_at}]}. POST {tanggal} -> {id}.
- GET opname/[id] -> {opname, items:[{barang_id,harga,nama,satuan,kelompok,buku_siap,buku_rusak,buku_usang,fisik_siap,fisik_rusak,fisik_usang,alasan}]}.
- PUT {items:[{barang_id,harga,fisik_siap,fisik_rusak,fisik_usang,alasan}]} (angka atau null). POST {nomor_ba,tanggal_ttd}. DELETE.
- Layar C: simpan (PUT) dulu, baru selesaikan. 409 = muat ulang.
- POST hapus-rusak belum dibuat (sesi F).
- Belum ada build/cek tipe; bila build Vercel galat, kirim pesannya.
### Sesi C
- Kepala BPS dipilih di Pengaturan > Penanda tangan (tidak perlu SQL manual). Butuh 05_opname.sql sudah dijalankan, kalau tidak Pengaturan gagal dimuat.
- Simpan draf manual; peringatan hanya saat tab ditutup/dimuat ulang, tidak saat pindah menu.
- Kelompok di layar: REGULER dan SISA_KEGIATAN; BA (sesi D) memakai judul yang sama.
### Sesi D
- BA ditulis oleh xlsx-mini.ts (tanpa dependensi baru), karena paket "xlsx" di proyek tidak bisa menulis gaya.
- Kop ditulis di sel + logo. Gambar paraf pindaian di contoh sengaja tidak disertakan.
- Alamat kop dan judul "Kepala BPS Kabupaten Boyolali" tertulis tetap di ba-opname.ts.
### Sesi E
- SQL baru 06_laporan.sql (hanya baca): mutasi_stok(p_sampai), laporan_stok(p_dari,p_sampai).
- Tanpa contoh laporan/kartu dari pemilik: susunan kolom memakai usulan. Baris saldo awal impor dihitung sebagai saldo awal.
- Laporan (A4 mendatar) dan kartu (A4 tegak) berupa lembar cetak: kop, tabel bergaris, tanda tangan Kepala dan pengelola (lib/persediaan/ttd.ts). Belum ada unduh Excel.
