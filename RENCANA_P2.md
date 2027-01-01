# RENCANA P2: Pengajuan Persediaan (dipecah 7 sesi)

## Aturan untuk Claude (hemat token)
1. Kerjakan HANYA sesi yang diminta. Jangan mengerjakan sesi lain.
2. Baca hanya berkas di paket. Jangan minta seluruh src. Jangan npm install atau build (dijalankan pemilik).
3. Jangan menulis rencana panjang. Langsung kerjakan, satu berkas selesai dulu baru berikutnya, dan bagikan tiap berkas begitu jadi.
4. Edit di tempat, jangan ketik ulang berkas yang sudah ada.
5. Akhir sesi: zip berisi berkas utuh yang berubah (struktur src/), CATATAN_P2.md yang diperbarui, daftar yang harus diuji.
6. Bahasa Indonesia. Untuk layar, ikuti PANDUAN_DESAIN.md.

## Keputusan tetap
- Hanya ASN (status_pegawai bukan MITRA). Mitra ditolak di server.
- Tanpa persetujuan di aplikasi dan tanpa wishlist. Stok TIDAK berkurang di P2 (itu P3) dan tidak dipesan.
- Jumlah tidak boleh melebihi stok. Barang habis tidak bisa dipilih.
- Status: DIAJUKAN (bisa diubah/dibatalkan pemohon), DISERAHKAN, BATAL.
- Ketua Tim: akun aktif berperan KETUA_TIM yang sudah diberi tim; satu ketua satu tim, satu tim boleh banyak ketua. Cadangan "Lainnya": nama, NIP, tim diketik.
- NIP = users.id_pegawai.
- Nomor: 001/FPP/3309/XII/2026, dibuat saat diajukan, mulai 001 tiap tahun, tidak dipakai ulang (sudah ditangani SQL).
- Pengelola persediaan dan Admin mengatur tim, penandatangan, dan kode barang. Hanya Admin menunjuk pengelola.
- ASN berperan Viewer boleh mengajukan. Di proxy.ts, kecualikan HANYA path /api/persediaan/permintaan dari blokir Viewer (jangan tolak 403 dan jangan pasang x-app-tulis). Route itu wajib memanggil aksesPersediaan() dan menyaring pemilik data.

## Database (03_permintaan.sql sudah dibuat; jangan diubah tanpa alasan)
- barang.kode; tim_persediaan(tim_id,nama); tim_ketua(user_id,tim_id); pengaturan_persediaan(id=1,pengelola_ttd_id,kasubbag_id); pengelola_persediaan(user_id)
- permintaan(permintaan_id,nomor,pemohon_id,pemohon_nama,ketua_id,ketua_nama,ketua_nip,tim_nama,status,diajukan_at,diubah_at)
- permintaan_item(item_id,permintaan_id,urutan,barang_id,nama,satuan,kode,jumlah_diminta,jumlah_diserahkan)
- rpc simpan_permintaan(p_id|null,p_pemohon,p_ketua_id|null,p_tim,p_ketua_nama,p_ketua_nip,p_items) -> uuid.
  Galat: ITEM_KOSONG, PEMOHON_TIDAK_SAH, KETUA_TIDAK_SAH, KETUA_KOSONG, TIDAK_BISA_DIUBAH, STOK_KURANG. Terjemahkan ke pesan yang memberi tahu harus apa.

## Kontrak API (dipakai lintas sesi)
- GET /api/persediaan/pengaturan (pengelola/Admin) -> {isAdmin, tim:[{tim_id,nama,ketua:[user_id]}], ketuaOpsi:[{user_id,nama,nip}], asn:[{user_id,nama,nip}], ttd:{pengelola_ttd_id,kasubbag_id}, pengelola:[user_id], barang:[{barang_id,nama,satuan,kode}]}
- PUT /api/persediaan/pengaturan, body salah satu:
  {aksi:"TIM_SIMPAN",tim_id|null,nama,ketua:[user_id]} | {aksi:"TIM_HAPUS",tim_id} | {aksi:"TTD",pengelola_ttd_id,kasubbag_id} | {aksi:"KODE",barang_id,kode} | {aksi:"PENGELOLA",user_id:[...]} (Admin saja)
- GET /api/persediaan/permintaan -> {items:[{permintaan_id,nomor,status,diajukan_at,tim_nama,ketua_nama,jumlah_barang}]} (milik sendiri)
- GET /api/persediaan/permintaan?opsi=1 -> {ketua:[{user_id,nama,nip,tim}]}
- POST /api/persediaan/permintaan, body {ketua_id|null,tim,ketua_nama,ketua_nip,items:[{barang_id,jumlah}]} -> {id}
- GET /api/persediaan/permintaan/[id] (pemilik atau pengelola) -> {permintaan, items, ttd:{pengelola:{nama,nip}|null, kasubbag:{nama,nip}|null}}
- PUT /api/persediaan/permintaan/[id] (body sama dengan POST); DELETE = batal (hanya pemilik, hanya DIAJUKAN)

## Halaman
/persediaan (katalog + pilihan), /persediaan/riwayat, /persediaan/pengaturan, /persediaan/cetak/[id]

## Sesi (urut)
### A. API pengaturan
app/api/persediaan/pengaturan/route.ts. Tambah isAdmin di lib/persediaan/akses.ts. Catat log audit (tambahkan aksi di lib/audit-aksi.ts).
### B. Layar pengaturan
/persediaan/pengaturan: tim dan ketuanya, dua penandatangan, kode barang, pengelola (Admin saja). Tautan di header Persediaan hanya untuk pengelola.
### C. Halaman awal ASN dan pindah aplikasi
Hanya menentukan halaman awal (saat login dan buka "/"), bukan hak akses. "Aktif" = kegiatan.status_kegiatan 'AKTIF'; penugasan = penugasan_petugas.user_id atau pengawas_id.
- ASN punya penugasan aktif: seperti sekarang (/dashboard, /pengawas, /petugas, atau /tampilan).
- ASN tanpa penugasan aktif tetapi berhak desktop (Admin, Ketua Tim, Operator, Viewer): /dashboard.
- ASN lainnya: /persediaan.
- Mitra: tidak berubah.
- Tombol "Persediaan" di tampilan HP, hanya untuk ASN. Menu Persediaan di desktop juga hanya untuk ASN.
- Tombol "Ke PANDU" harus membuka tampilan lama tanpa memantul kembali ke /persediaan.
### D. API permintaan
Semua endpoint /api/persediaan/permintaan sesuai kontrak, termasuk pengecualian Viewer di proxy.ts.
### E. Layar ajukan
Di katalog: isi jumlah per barang (maks. stok), ringkasan pilihan menempel di bawah, dialog pilih Ketua Tim (Tim dan NIP terisi otomatis) atau "Lainnya", tombol "Ajukan". Setelah sukses ke /persediaan/riwayat.
### F. Riwayat saya
Daftar, detail, Ubah dan Batalkan (hanya DIAJUKAN), tombol Cetak.
### G. Cetak formulir
/persediaan/cetak/[id], sheet "Asli" dari berkas Excel:
- Kop: logo /logo-bps.png di kiri; "BADAN PUSAT STATISTIK" / "KABUPATEN BOYOLALI" (Arial tebal 18pt).
- "FORMULIR PERMINTAAN BARANG" (14pt tebal, tengah), "Nomor : ..." (12pt tebal), "Tim : ..." (10pt tebal).
- Tabel: No 6%, Nama Barang 37%, Kode Barang 17%, Banyaknya 11%, Satuan 10%, Ket 19%. Selalu 9 baris per bagian, tinggi sekitar 22pt.
- "Boyolali, <tanggal pengajuan>" lalu tanda tangan: Pengelola Barang | Ka. Subbag Umum | Penerima Barang (Ketua Tim, nama dan NIP).
- Catatan kecil: "Diajukan oleh: <pemohon>, <tanggal> pukul <jam> WIB".
- 1-9 barang: @page 210mm x 148.5mm (setengah A4), pratinjau seukuran itu.
- 10-18 barang: satu A4, bagian 1 di atas dan lanjutan di bawah, masing-masing berkop dan bertanda tangan, nomor sama. Lebih dari 18: tambah lembar A4.
- Header aplikasi dan tombol disembunyikan saat dicetak.
