# BACKLOG 13 — Sisa perjalanan tidak terealisasi
Keputusan: jatah = batas maksimum. Petugas menekan tombol (dengan konfirmasi); tanpa alasan; tidak bisa dialihkan.
Pengelola melihat "x direalisasikan, y tidak" dan bisa membatalkan. Laporan Draft/Revisi harus diajukan atau dihapus dulu.

| Langkah | Kerjakan | Baca hanya | Selesai bila | Status |
|---|---|---|---|---|
| 13.1 | Migrasi penugasan_petugas.sisa_ditutup_at; API tutup/batal; tolak buat laporan baru bila ditutup | app/api/kegiatan/[id]/perjadin/route.ts (GET, POST), lib/perjadin.ts | API menolak sesuai aturan | selesai, lulus uji manual |
| 13.2 | Tombol petugas + keterangan dan "batalkan" untuk pengelola | LaporanKegiatan.tsx, VerifikasiPanel.tsx | angka x/y benar | selesai, lulus uji manual |
| 13.3 | Progres dihitung dari yang direalisasikan | lib/progres.ts, lib/progres-data.ts | tahap 4 bisa 100% | berkode, belum uji manual |
