# RENCANA P3: Serah barang, stok masuk, rusak/usang (6 sesi)

## Aturan untuk Claude (hemat token)
1. Satu chat = satu sesi. Kerjakan HANYA sesi yang diminta.
2. Baca hanya berkas lampiran. Bila kurang, sebutkan nama berkasnya; jangan minta seluruh src. Jangan npm install atau build.
3. Tanpa rencana panjang. Satu berkas selesai dulu, bagikan, baru berikutnya.
4. Edit di tempat; jangan ketik ulang berkas yang sudah ada.
5. Akhir sesi: zip berkas utuh yang berubah (struktur src/; SQL terpisah), CATATAN_P3.md terbaru, daftar uji.
6. Bahasa Indonesia. Layar mengikuti PANDUAN_DESAIN.md.

## Keputusan tetap (dari pemilik)
- Jumlah diserahkan hanya boleh dikurangi: 0 sampai jumlah diminta, dibatasi stok. Jumlah diminta tetap tersimpan.
- Salah konfirmasi: "Batalkan serah". Stok kembali ke lapisan asal, status kembali DIAJUKAN, tercatat di log audit.
- Rusak/usang keluar dari stok siap pakai (tidak bisa diajukan), tetapi tetap tercatat untuk BA sampai dihapuskan (penghapusan = P4).
- Semua barang keluar lewat pengajuan. Tidak ada pencatatan keluar tanpa pengajuan.
- Stok berkurang hanya saat dikonfirmasi (atau ditandai rusak/usang). Pengajuan tidak memesan stok.
- Keluar per lapisan harga, masuk dulu keluar dulu (urut tanggal, urutan, stok_id).

## Asumsi (belum ditanyakan; pemilik ubah bila salah)
- Antrean memberi peringatan bila total menunggu suatu barang melebihi stok.
- Semua item diisi 0 ditolak. Pengelola boleh membatalkan pengajuan DIAJUKAN (status BATAL), tercatat di log.
- Tanggal serah bawaan hari ini (WIB), tidak boleh di masa depan atau sebelum tanggal pengajuan.
- Formulir: "Banyaknya" tetap jumlah diminta; bila diserahkan berbeda, kolom Ket berisi "Diserahkan: n".
- Hak layar dan API P3: pengelola dan Admin saja.

## Database: 04_serah.sql (aman diulang, RLS aktif, fungsi hanya untuk service_role)
- permintaan: tambah tanggal_serah date, diserahkan_at timestamptz, diserahkan_oleh text.
- stok_keluar(keluar_id uuid pk, item_id -> permintaan_item on delete cascade, stok_id -> stok_masuk, jumlah int > 0).
- stok_rusak(rusak_id uuid pk, stok_id -> stok_masuk, jenis 'RUSAK'|'USANG', jumlah int > 0, tanggal date, keterangan text, dicatat_oleh text, dibatalkan_at timestamptz).
- Fungsi (satu transaksi, kunci baris FOR UPDATE: permintaan dulu, lalu lapisan stok dengan urutan tetap):
  - serahkan_permintaan(p_id, p_oleh, p_tanggal, p_items [{item_id,jumlah}]): wajib DIAJUKAN, semua item disertakan; isi jumlah_diserahkan, stok_keluar, kurangi sisa.
  - batal_serah(p_id): wajib DISERAHKAN; kembalikan sisa, hapus stok_keluar, kosongkan jumlah_diserahkan dan data serah.
  - tandai_rusak(p_stok_id, p_jenis, p_jumlah, p_tanggal, p_ket, p_oleh): jumlah <= sisa.
  - batal_rusak(p_rusak_id): sekali saja; kembalikan sisa.
- Galat: TIDAK_BISA_DISERAHKAN, ITEM_TIDAK_COCOK, JUMLAH_TIDAK_SAH, STOK_KURANG, SERAH_KOSONG, TIDAK_BISA_DIBATALKAN, TANGGAL_TIDAK_SAH.
- Stok masuk baru: urutan = urutan terbesar + 1.

## Kontrak API
- GET /api/persediaan/serah?status=DIAJUKAN|DISERAHKAN|BATAL -> {items:[{permintaan_id,nomor,status,pemohon_nama,tim_nama,diajukan_at,tanggal_serah,jumlah_barang,kurang:boolean}]}
- GET /api/persediaan/serah/[id] -> {permintaan, items:[{item_id,barang_id,nama,satuan,jumlah_diminta,jumlah_diserahkan,stok,menunggu}]}
- POST /api/persediaan/serah/[id] {tanggal, items:[{item_id,jumlah}]} -> {ok:true}
- DELETE /api/persediaan/serah/[id] (batalkan serah) -> {ok:true}
- PATCH /api/persediaan/serah/[id] {aksi:"BATALKAN_PENGAJUAN"} -> {ok:true}
- GET /api/persediaan/stok -> {barang:[{barang_id,nama,satuan,kelompok,stok}]}
- GET /api/persediaan/stok?barang_id= -> {lapisan:[{stok_id,tanggal,harga,jumlah,sisa,keterangan}], rusak:[{rusak_id,stok_id,jenis,jumlah,tanggal,keterangan,dibatalkan_at}]}
- POST /api/persediaan/stok {barang_id,tanggal,harga,jumlah,keterangan} -> {id}
- POST /api/persediaan/stok/rusak {stok_id,jenis,jumlah,tanggal,keterangan} -> {id}
- DELETE /api/persediaan/stok/rusak {rusak_id} -> {ok:true}
- Galat: {error} berbahasa Indonesia yang memberi tahu harus apa. 409 = data berubah, muat ulang.

## Sesi (urut)
| Sesi | Isi | Lampirkan (selain RENCANA dan CATATAN) | Selesai bila |
|---|---|---|---|
| A | 04_serah.sql | 02_persediaan.sql, 03_permintaan.sql | SQL jalan di Supabase |
| B | API serah (app/api/persediaan/serah/...), log audit, cek proxy.ts | lib/persediaan/akses.ts, permintaan.ts, api/persediaan/permintaan/[id]/route.ts, lib/audit-aksi.ts, proxy.ts, 04_serah.sql | serah dan batalkan bekerja |
| C | Layar /persediaan/antrean (daftar, konfirmasi, batalkan) + tautan header | persediaan/layout.tsx, riwayat/RiwayatClient.tsx, PANDUAN_DESAIN.md | stok berkurang hanya setelah konfirmasi |
| D | Stok masuk: API stok + layar /persediaan/stok | akses.ts, permintaan.ts, lib/audit-aksi.ts, persediaan/layout.tsx, proxy.ts, PANDUAN_DESAIN.md, 02_persediaan.sql | stok bertambah dengan harga benar |
| E | Rusak/usang: API + bagian di layar stok | hasil sesi D, 04_serah.sql | stok siap pakai berkurang, bisa dibatalkan |
| F | Riwayat dan cetak menampilkan hasil serah | riwayat/RiwayatClient.tsx, cetak/[id]/CetakClient.tsx | Ket dan status sesuai |
