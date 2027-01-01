# RENCANA UI PERSEDIAAN
Aturan: satu chat = satu sesi, urut. Lampirkan PANDUAN_DESAIN_PERSEDIAAN.md, berkas ini, dan berkas sesi. Tanpa perubahan API/SQL, kecuali U2a. Folder halaman: `src/app/(persediaan)/persediaan/`.

| Sesi | Halaman | Status |
|---|---|---|
| U0 | Kerangka dan navigasi | selesai, sudah diuji |
| U1 | Antrean | selesai |
| U2a | Stok masuk per nota | selesai |
| U2 | Stok dan Penghapusan | selesai, sudah diuji |
| U3 | Opname | selesai, belum ada laporan uji |
| U4 | Barang, Riwayat, Cetak | selesai, belum ada laporan uji |
| U5 | Laporan dan Kartu stok | selesai, belum ada laporan uji |
| U6 | Pengaturan | selesai, belum diuji di aplikasi |

## U0. Kerangka dan navigasi
Berkas: `layout.tsx`, komponen navigasi baru.
Masalah: header berisi sampai 8 tombol yang membungkus di HP, tanpa penanda halaman aktif.
1. Ganti tombol header dengan sidebar (desktop) dan bar bawah (HP) sesuai panduan bagian 3.
2. Tandai menu aktif.
3. Lencana Antrean dari `GET /api/persediaan/serah?status=DIAJUKAN`; segarkan saat pindah halaman.
4. Buat `--bar-bawah`; pakai pada bar sticky di Barang, Opname, Penghapusan.
5. Sembunyikan semua navigasi saat cetak.

Selesai bila: di 360px header satu baris dan tidak ada tombol simpan tertutup bar.

## U1. Antrean
Berkas: `antrean/AntreanClient.tsx`.
Alur: pemohon mengajukan, formulir dicetak dan ditandatangani, barang diambil, operator menekan Serahkan.
Skala kecil (sekitar 1 pengajuan berisi 2-3 barang per hari): tanpa cari atau aksi massal.
1. Yang menunggu paling lama di atas.
2. Dialog pengajuan Diajukan mendapat tombol **Cetak formulir** (sekunder) di samping **Serahkan** (biru).
3. Jumlah sudah terisi. Bila diubah dari permintaan, ingatkan: "Formulir sudah dicetak? Sesuaikan angkanya atau cetak ulang setelah diserahkan."
4. "Batalkan pengajuan" dan "Batalkan serah" di dasar isi dialog, jauh dari Serahkan.
5. Sesudah serah, toast dan daftar menunggu diperbarui.

Selesai bila: cetak dan serahkan dari satu dialog.

## U2a. Stok masuk per nota (menyentuh API dan SQL)
Berkas: halaman baru `stok/masuk/`, API dan SQL baru, `proxy.ts` tidak diubah. Lampirkan `api/persediaan/stok/route.ts` dan SQL persediaan.
Alur: satu nota berisi banyak barang.
1. Bagian atas sekali isi: tanggal masuk, nomor nota/keterangan.
2. Baris: barang (cari), jumlah, harga satuan. Enter pindah isian; baris baru otomatis.
3. Tampilkan total nota untuk dicocokkan dengan nota fisik.
4. Simpan semua dalam satu transaksi: semua masuk atau tidak sama sekali.
5. Peringatkan bila keluar dengan isian belum disimpan.

Selesai bila: satu nota 20 barang tersimpan dengan satu kali Simpan.

## U2. Stok dan Penghapusan
Berkas: `stok/StokClient.tsx`, `stok/hapus/HapusClient.tsx`.
Alur operator: cari barang, periksa lapisan, catat rusak/usang. Stok masuk utama lewat U2a (tombol di halaman Stok).
1. Saring: Semua, Habis. Cari menempel saat digulir.
2. Tombol biru **Stok masuk** di halaman menuju U2a.
3. Di dialog pakai `Segmen`: **Lapisan harga**, **Rusak/usang**.
4. Sesudah menyimpan, daftar tidak melompat.
5. Tambah tautan "Lihat kartu stok" (dipakai U5).
6. Penghapusan: tambah cari dan tombol "Isi semua" per baris; ganti tanggal jangan menghapus isian tanpa konfirmasi.

Selesai bila: catat rusak/usang tanpa menggulir mencari form.

## U3. Opname (paling berat untuk operator)
Berkas: `opname/OpnameClient.tsx`, `opname/[id]/IsiClient.tsx`.
Alur operator: buat draf, hitung di gudang, simpan berkala, beri alasan, selesaikan, unduh BA.
1. Daftar: draf yang ada tampil paling atas dengan tombol **Lanjutkan**.
2. Progres, saringan, dan cari menempel di atas.
3. Baris ringkas: utamakan Siap pakai. Rusak/usang dilipat bila bukunya 0 dan isiannya 0; tetap bisa dibuka.
4. Tombol "Sesuai buku" tetap per barang (tidak ada "sesuai semua", agar hitung fisik tidak dilewati).
5. Enter/Berikutnya pindah ke barang selanjutnya.
5a. Di laptop (1024px ke atas) tampil sebagai tabel rapat, untuk menyalin dari kertas.
5b. Tombol **Cetak lembar hitung**: daftar urut abjad, kolom hitung kosong, tanpa angka buku.
6. Peringatkan juga saat pindah menu dengan isian belum disimpan.
7. Sesudah selesai, tombol **Unduh BA** tampil di atas, bukan di dasar daftar panjang. "Batalkan opname" tetap di dasar.

Selesai bila: sekitar 119 baris bisa diisi di HP tanpa kehilangan isian.

## U4. Barang, Riwayat, Cetak
Berkas: `KatalogClient.tsx`, `DialogAjukan.tsx`, `riwayat/RiwayatClient.tsx`, `cetak/[id]/CetakClient.tsx`.
1. Barang: 2 kolom di HP, cari menempel, barang habis di urutan bawah.
2. Tombol unggah foto disembunyikan di balik sakelar "Kelola foto" (pengelola).
3. Dialog ajukan: ingat Ketua Tim terakhir di perangkat itu.
3a. Sesudah mengajukan, formulir cetak langsung terbuka (sudah dikerjakan di U1). Sisanya: petunjuk tanda tangani dan bawa ke pengelola, serta tombol "Kabari lewat WhatsApp" dengan pesan terisi.
4. Riwayat: pengajuan yang masih Diajukan di atas.
5. Cetak: tombol memakai `ui-btn`; Kembali menuju halaman asal (Antrean atau Riwayat). Lembar tidak diubah.

Selesai bila: pemohon bisa mengajukan dengan satu tangan di 360px.

## U5. Laporan dan Kartu stok
Berkas: `laporan/LaporanClient.tsx`.
1. Tombol bulan sebelum/berikut di samping pilihan bulan.
2. Di HP, tampilkan ringkasan (saldo akhir, nilai) di atas pratinjau; pratinjau boleh digeser.
3. Kartu stok menerima `?barang_id=` dari halaman Stok.
4. Pilihan cepat periode: bulan ini, bulan lalu, tahun ini.
5. Lembar cetak tidak diubah.

Selesai bila: dari Stok ke kartu barang itu cukup satu ketukan.

## U6. Pengaturan
Berkas: `pengaturan/PengaturanClient.tsx`.
1. Di atas tab, tampilkan yang belum lengkap: penanda tangan, tim tanpa Ketua, barang tanpa kode.
2. Kode barang: saring "Belum ada kode"; Enter menyimpan dan pindah ke baris berikutnya.
3. Judul menjadi "Pengaturan"; tautan kembali ke Katalog dihapus karena sudah ada menu.

Selesai bila: operator tahu apa yang kurang tanpa membuka tiap tab.

## Keputusan pemilik
- Pengelola yang login langsung ke Antrean. Dikerjakan di U0 (tambah berkas `src/lib/tampilan.ts`); menu Barang tetap membuka daftar barang.
- Draf opname tidak disimpan otomatis. Tombol Simpan draf dan peringatan belum disimpan tetap.
- Pengelola dipastikan bukan Viewer. Blokir Viewer di `proxy.ts` tidak perlu diubah.
- Opname mendukung dua cara: ketik di HP, atau catat di kertas lalu ketik di laptop.
- Barang urut abjad, tanpa kategori baru.
- Formulir dicetak sebelum barang diambil.
- Stok masuk: banyak barang per nota.
