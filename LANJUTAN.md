# SERAH TERIMA: UI Modul Persediaan (1 Januari 2027, sesudah U6, sesi terakhir)

## Cara kerja
- Bahasa Indonesia, hemat token, satu chat = satu sesi.
- Baca hanya berkas yang dipakai sesi itu. Edit di tempat, jangan ketik ulang berkas.
- Akhir sesi: zip berkas yang berubah (struktur `src/`, SQL di `sql/`), lampirkan zip dan rencana terbaru, beri daftar uji. Pastikan berkas benar-benar terlampir.
- Tanpa `package.json`, aplikasi tidak bisa di-build. Cek sintaks saja (esbuild/tsc) dan katakan apa adanya.

## Status
| Sesi | Status |
|---|---|
| P4 A-F (fitur) | selesai dan dipakai |
| U0, U1, U2a | selesai; U0 sudah diuji, U1 dan U2a dilanjutkan pemilik tanpa laporan galat |
| U2 | selesai, sudah diuji |
| U3 | selesai, belum ada laporan uji |
| U4 | selesai, belum ada laporan uji |
| U5 | selesai, belum ada laporan uji |
| U6 | selesai, **belum diuji** |

- `07_stok_nota.sql` harus sudah dijalankan di Supabase.
- Galat "instant navigation": setiap `page.tsx` di `/persediaan` yang membaca sesi, `params`, atau `searchParams` di server wajib punya `loading.tsx` **di foldernya sendiri** (isi: `export { default } from "../loading";`). Cek ini di akhir tiap sesi. Halaman utama memakai `persediaan/loading.tsx`.
- Pengelola dipastikan bukan Viewer; `proxy.ts` tidak perlu diubah.

## Sisa pekerjaan
- Semua sesi U0-U6 sudah dikerjakan. Yang tersisa: uji di aplikasi (U3-U6) dan memperbaiki temuannya.
