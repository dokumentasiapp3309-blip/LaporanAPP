# RENCANA P4: Stock opname, BA, kartu stok, laporan bulanan, penghapusan (6 sesi)

## Aturan untuk Claude (hemat token)
1. Satu chat = satu sesi. Kerjakan HANYA sesi yang diminta.
2. Baca hanya berkas lampiran. Bila kurang, sebutkan nama berkasnya; jangan minta seluruh src. Jangan npm install atau build.
3. Tanpa rencana panjang. Satu berkas selesai dulu, bagikan, baru berikutnya.
4. Edit di tempat; jangan ketik ulang berkas yang sudah ada.
5. Akhir sesi: zip berkas utuh yang berubah (struktur src/; SQL terpisah), CATATAN_P4.md terbaru, daftar uji.
6. Bahasa Indonesia. Layar mengikuti PANDUAN_DESAIN.md.

## Syarat mulai
P3 sesi D (stok masuk) dan E (rusak/usang) sudah selesai, dan P3 sudah diuji di aplikasi.

## Keputusan tetap (dari roadmap dan P3)
- BA mengikuti contoh BA_stok_opname_11122026.xlsx. Semua total mencakup semua baris.
- Baris BA = satu barang pada satu harga (lapisan dengan harga sama digabung).
- Harga keluar: masuk dulu keluar dulu.
- Penghapusan barang rusak/usang dikerjakan di P4.
- Batalkan serah setelah opname harus dibatasi.
- Hak layar dan API: pengelola dan Admin saja.

## Keputusan pemilik P4 (1 Januari 2027)
1. Selisih hitung fisik disesuaikan saat opname diselesaikan, alasan wajib, tercatat di log. Ini pengecualian dari "semua barang keluar lewat pengajuan".
2. Tanggal opname diisi manual dan boleh mundur (hasil hitung bisa diinput beberapa hari kemudian).
3. "Total Persediaan" = siap pakai + rusak + usang yang belum dihapus. Nilai akhir = Total - Rusak - Usang.
4. Penanda tangan: Kepala BPS (Penanggungjawab KPB) dan Petugas Pengelola Persediaan, dari Pengaturan persediaan; nama dan NIP disalin ke opname saat diselesaikan.
5. Acuan BA: Sheet1.

## Aturan tanggal mundur (T = tanggal opname)
- T tidak boleh di masa depan dan harus sesudah tanggal opname SELESAI terakhir.
- Stok buku = posisi akhir hari T: masuk (tanggal <= T), dikurangi serah (tanggal_serah <= T). Rusak/usang (tanggal <= T, tidak dibatalkan) pindah dari siap pakai ke rusak/usang; yang sudah dihapus (tanggal_hapus <= T) tidak dihitung. Tambah penyesuaian opname lama.
- Transaksi sesudah T tidak ikut dihitung, walau sudah tercatat saat opname diinput.
- Penyesuaian bertanggal T dan diterapkan ke sisa sekarang. Kurang: lapisan bertanggal <= T, yang masuk dulu. Bila sisa sekarang tidak cukup (sudah keluar sesudah T): tolak STOK_KURANG dengan nama barangnya.

## Asumsi (belum dikonfirmasi; ubah bila salah)
- Hanya satu draf pada satu waktu; tidak dikunci per bulan/semester.
- Nomor BA diketik manual (contoh B-557/33090/PL.600/2026). Tanggal tanda tangan diisi terpisah.
- BA diunduh sebagai Excel. Baris berjumlah 0 tidak dicetak. Kelompok jadi subjudul.
- Hanya opname terakhir yang bisa dibatalkan, dan hanya bila belum ada transaksi yang dicatat sesudah diselesaikan.
- Hitungan bantu di kolom K contoh diabaikan.

## Database: 05_opname.sql (aman diulang, RLS aktif, fungsi hanya untuk service_role)
- opname(opname_id uuid pk, tanggal date, status 'DRAF'|'SELESAI'|'BATAL', nomor_ba text, tanggal_ttd date, kepala_nama, kepala_nip, pengelola_nama, pengelola_nip, dibuat_oleh text, selesai_at timestamptz). Indeks unik: satu DRAF.
- pengaturan_persediaan: tambah kepala_id (pengelola memakai pengelola_ttd_id yang sudah ada).
- opname_item(opname_id, barang_id, harga, nama, satuan, kelompok, buku_siap, buku_rusak, buku_usang, fisik_siap, fisik_rusak, fisik_usang, alasan; pk (opname_id, barang_id, harga)). Salinan agar BA lama tidak berubah.
- opname_sesuai(sesuai_id uuid pk, opname_id, stok_id, kondisi 'SIAP'|'RUSAK'|'USANG', jumlah int bertanda). Jejak penyesuaian untuk kartu stok dan batal.
- stok_hapus(hapus_id, stok_id, jenis, jumlah, tanggal, nomor, dicatat_oleh): penghapusan rusak/usang, bisa sebagian.
- Fungsi (satu transaksi, FOR UPDATE, urutan lapisan tetap): buat_opname, selesaikan_opname, batal_opname, hapus_rusak.
- selesaikan_opname menolak (STOK_BERUBAH) bila stok buku sudah beda dari salinan; angka buku diperbarui, isian fisik dipertahankan.
- Kunci setelah opname SELESAI: batal_serah dan batal_rusak ditolak untuk catatan bertanggal <= T; tanggal serah, stok masuk, rusak, dan hapus harus sesudah T (TERKUNCI_OPNAME).
- Galat lain: DRAF_SUDAH_ADA, TANGGAL_TIDAK_SAH, STOK_KURANG, ALASAN_WAJIB, BELUM_DIHITUNG, TIDAK_BISA_DIBATALKAN, JUMLAH_TIDAK_SAH.

## Kontrak API (/api/persediaan/...)
- GET opname -> daftar. POST opname {tanggal} -> {id} (buat draf).
- GET opname/[id] -> {opname, items}. PUT opname/[id] {items:[{barang_id,harga,fisik_siap,fisik_rusak,fisik_usang,alasan}]} simpan draf.
- POST opname/[id] {nomor_ba,tanggal_ttd} selesaikan. DELETE opname/[id] batalkan.
- GET opname/[id]/ba -> berkas xlsx.
- GET kartu?barang_id=&dari=&sampai= -> {saldo_awal, baris:[{tanggal,jenis,harga,masuk,keluar,saldo,keterangan}]}
- GET laporan?bulan=YYYY-MM -> {items:[{barang,harga,awal,masuk,keluar,penyesuaian,dihapus,akhir,nilai_akhir}]}
- POST hapus-rusak {items:[{stok_id,jenis,jumlah}],tanggal,nomor} -> {ok:true}
- Galat: {error} berbahasa Indonesia yang memberi tahu harus apa. 409 = data berubah, muat ulang.

## Sesi (urut)
Lampiran tiap sesi dibuat dengan `node paket-p4.mjs <huruf>` di folder proyek.

| Sesi | Isi | Selesai bila |
|---|---|---|
| A | 05_opname.sql | SQL jalan di Supabase |
| B | API opname, log audit, proxy.ts | buat, simpan, selesai, batal bekerja |
| C | Layar /persediaan/opname + pilihan Kepala BPS di Pengaturan | bisa diisi di HP 360px |
| D | Unduh BA Excel | BA sama format dan total benar |
| E | Kartu stok + laporan bulanan | saldo akhir = stok aplikasi |
| F | Penghapusan rusak/usang | barang dihapus keluar dari BA berikutnya |

## Catatan teknis untuk sesi D
- Kop contoh berupa kotak teks (shape) + 2 gambar. Kotak teks berisiko hilang bila dibuat ulang lewat pustaka Excel: tulis kop di sel.
- Kolom: No, Uraian, Satuan, Harga, Total (jumlah, harga), Rusak (jumlah, harga), Usang (jumlah, harga). Baris judul tabel berulang tiap halaman, potret.
- Kolom harga memakai rumus; SUM mencakup baris pertama sampai terakhir.
- Kalimat pembuka memakai terbilang: "hari jumat tanggal sebelas bulan desember tahun dua ribu dua puluh enam".

## Angka acuan dari contoh (Sheet1)
119 baris barang-harga; total jumlah 69.304; total harga Rp102.726.713; rusak 0; usang 0.
Barang dengan dua harga, antara lain: Amplop Coklat Folio, Lem Povinal 112, Map Plastik Kancing, Paper Clip Kecil, Tinta Stempel.
