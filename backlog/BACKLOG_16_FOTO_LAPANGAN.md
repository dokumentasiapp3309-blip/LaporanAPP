# BACKLOG 16 — Dokumentasi foto & tab Lapangan
Satu LANGKAH = satu chat. Uji 15.1 dulu (16.x memakai GET "lihat" itu). Tanpa migrasi untuk 16.1–16.5.

## Keputusan (2026-12-24, disetujui pengguna)
* Foto sampel SELALU bisa diunggah (maks 5 per sampel). "Wajib foto" hanya menentukan syarat minimal 1 foto sebelum Berhasil. Aturan hapus tetap.
* Tombol wajib/tidak ada di tab Lapangan, dengan modal konfirmasi. Yang boleh: sama dengan "Ubah kegiatan" (Admin, Ketua Tim, Pembuat, Operator); tidak untuk Viewer dan kegiatan ARSIP. Centang di form Dashboard tetap ada.
* Tab Lapangan (pengurus) = PEMANTAUAN progres. Tidak ada tombol Berhasil, Non-respon, atau unggah/hapus foto (itu tugas petugas di HP). Foto hanya bisa dilihat. Ganti sampel TETAP ada (pengurus ikut memutuskan penggantinya), termasuk antrean pengalihan.
* Tab Lapangan: Pengawas > Petugas > Sub SLS > sampel, dengan jumlah total, Berhasil, Non-respon, Belum di tiap tingkat.
* Galeri: halaman sendiri, 10 foto per halaman (2 baris x 5; HP 2 kolom), plus unduh semua foto.

## Usulan bawaan (ubah bila tidak setuju)
* Galeri dan unduhan: pengelola dan Viewer. Pengawas/petugas tidak.
* Sampel tanpa pemilik / petugas tanpa pengawas / sampel tanpa Sub SLS masuk kelompok "Tanpa ..." (jangan disembunyikan).
* Unduhan: ZIP disusun di browser (bukan di server, agar tidak kena batas waktu 60 detik), ada progres, dipecah per 200 foto. Folder: Pengawas/Petugas/SubSLS; nama file: NKS_ruta_urutan.

## Langkah
| Langkah | Kerjakan | Baca hanya | Selesai bila | Status |
|---|---|---|---|---|
| 16.1 | Foto bisa diunggah walau tidak wajib; jumlah_foto selalu dikirim | app/(mobile)/petugas/[id]/page.tsx, app/(main)/kegiatan/[id]/SampelTugasPanel.tsx, app/api/kegiatan/[id]/sampel/route.ts (GET "tugas") | tombol Foto ada di keduanya; Berhasil tanpa foto hanya ditolak bila wajib | selesai, lulus uji manual |
| 16.2 | Tab Lapangan jadi mode pantau (hapus tombol Berhasil, Non-respon, unggah/hapus foto; foto lihat saja; ganti sampel tetap) + tombol wajib foto dengan modal (jelaskan dampak ke sampel Berhasil tanpa foto dan progres; periksa dulu di progres.ts) | SampelTugasPanel.tsx, app/api/kegiatan/[id]/route.ts (PUT), sampel/route.ts (GET "tugas"), lib/progres.ts | tidak ada tombol isi status/foto; ganti sampel jalan; Operator bisa ubah wajib foto; Viewer/ARSIP tidak melihat tombol | selesai, lulus uji manual |
| 16.3 | API ringkasan per Pengawas > Petugas > Sub SLS; sampel dimuat saat Sub SLS dibuka | sampel/route.ts, lib/sampel-status.ts | angka ringkasan cocok dengan total | selesai, lulus uji manual |
| 16.4 | Tampilan bertingkat (bisa dilipat); cari dan filter tetap ada; ganti sampel dan pengalihan tetap jalan | SampelTugasPanel.tsx | ganti, pengalihan, lihat foto berfungsi | selesai, lulus uji manual |
| 16.5 | Halaman galeri + thumbnail kecil lewat API + filter pengawas/petugas | baru: app/(main)/kegiatan/[id]/galeri/, app/api/kegiatan/[id]/galeri/route.ts; lama: sampel/foto/route.ts, FotoThumb.tsx, KegiatanDetailClient.tsx, SampelTugasPanel.tsx | 10 foto per halaman, tidak ada permintaan ke lh3 | selesai, lulus uji manual |
| 16.6 | Unduh semua foto (ZIP; perlu 1 paket baru, mis. fflate) | file galeri dari 16.5, package.json | ZIP berisi seluruh foto, jumlah cocok | selesai, lulus uji manual |

## Ide, BELUM disetujui
* Dokumentasi umum tanpa sampel (mis. briefing, batas SLS, kegiatan lapangan), per petugas, ikut tampil di galeri. Perlu tabel baru (migrasi p8-x).
