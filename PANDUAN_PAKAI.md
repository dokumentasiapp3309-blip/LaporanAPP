# Cara mengerjakan P2 di Claude gratis

## Persiapan (sekali)
1. Salin RENCANA_P2.md, CATATAN_P2.md, 03_permintaan.sql, paket.mjs ke folder proyek (sejajar package.json). Pastikan PANDUAN_DESAIN.md juga di sana.
2. Salin logo-bps.png ke folder public/.
3. Jalankan 03_permintaan.sql di Supabase. Hasil yang benar: "P2 siap".

## Tiap sesi (urut A sampai G, satu chat per sesi)
1. `node paket.mjs A`, lalu lampirkan paket-A.zip.
2. Tempel prompt ini (ganti huruf sesinya):

> Ekstrak zip ini. Baca RENCANA_P2.md dan CATATAN_P2.md. Kerjakan HANYA sesi A sesuai rencana, dengan hemat token. Jangan minta seluruh src dan jangan build. Di akhir beri zip berkas yang berubah, CATATAN_P2.md terbaru, dan daftar uji.

3. Pasang hasilnya, ganti CATATAN_P2.md, lalu `npm run build`. Kalau gagal, tempel pesan galatnya di chat yang sama.
4. Uji, lalu simpan (git commit) sebelum sesi berikutnya.

## Kalau token habis di tengah sesi
1. Unduh berkas yang sudah jadi dan pasang.
2. Buat paket lagi dengan huruf yang sama, buka chat baru, lalu tempel:

> Sesi A terpotong karena token habis. Berkas yang sudah jadi: (sebutkan). Lampirkan sudah berisi keadaan terbaru. Baca RENCANA_P2.md, lanjutkan HANYA yang belum selesai, jangan ulangi yang sudah jadi.

Berkas baru yang belum ada di daftar paket (lihat CATATAN_P2.md) lampirkan juga secara manual.

## Yang diuji setelah tiap sesi
| Sesi | Uji |
|---|---|
| A | build lolos |
| B | tambah tim, pilih ketua, penandatangan, kode barang; non-Admin tidak bisa menunjuk pengelola |
| C | login sebagai ASN tanpa tugas, ASN bertugas, Ketua Tim, Viewer, Mitra |
| D | build lolos |
| E | ajukan barang; coba jumlah melebihi stok; ajukan sebagai Viewer |
| F | ubah dan batalkan pengajuan |
| G | cetak 1 barang (setengah A4) dan 10 barang (A4 dua bagian) di printer kantor |
