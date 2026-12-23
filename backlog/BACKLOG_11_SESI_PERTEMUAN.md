# BACKLOG 11 — Sesi pertemuan (kelas pelatihan, rapat evaluasi)
Keputusan: "Jenis Pertemuan" diatur Admin, bukan kegiatan utama. Sesi ada di dalam tab: pelatihan di tab 1, rapat evaluasi di tab Lapangan.
Satu peserta satu kelas pelatihan. Pelatihan tanpa surat tugas. Dokumen evaluasi yang berbeda ditandai opsional (tidak menahan progres).
Rapat Rutin tetap satu tab. Data lama menjadi sesi pertama. Satu sesi saja = tampilan seperti sekarang.

| Langkah | Kerjakan | Baca hanya | Selesai bila | Status |
|---|---|---|---|---|
| 11.1 | Migrasi jenis_pertemuan, sesi, sesi_peserta (+ pindahkan data lama); halaman Admin jenis | schema.sql (tabel kegiatan, dokumen), satu halaman Admin serupa sebagai contoh | jenis bisa dikelola | belum |
| 11.2 | Tambah/ubah sesi (tanggal, lokasi, kelas) dan pilih peserta | KegiatanDetailClient.tsx, app/api/kegiatan/[id]/penugasan/route.ts (GET) | sesi tersimpan | belum |
| 11.3 | Daftar Hadir per sesi; placeholder {{kelas}} ("TC : Hotel A Kelas B") | KegiatanDetailClient.tsx (fungsi DaftarHadirPanel), app/api/kegiatan/[id]/daftar-hadir/route.ts, lib/field-dokumen.ts | cetak per kelas benar | belum |
| 11.4 | Unggah dokumen per sesi + progres (opsional diabaikan) | app/api/kegiatan/[id]/dokumen/route.ts, lib/progres.ts, lib/progres-data.ts | progres benar | belum |
