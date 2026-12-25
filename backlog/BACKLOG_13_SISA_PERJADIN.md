# BACKLOG 13 — Sisa perjalanan tidak terealisasi
Keputusan: jatah = batas maksimum. Petugas menekan tombol (dengan konfirmasi); tanpa alasan; tidak bisa dialihkan.
Pengelola melihat "x direalisasikan, y tidak" dan bisa membatalkan. Laporan Draft/Revisi harus diajukan atau dihapus dulu.

| Langkah | Kerjakan | Baca hanya | Selesai bila | Status |
|---|---|---|---|---|
| 13.1 | Migrasi penugasan_petugas.sisa_ditutup_at; API tutup/batal; tolak buat laporan baru bila ditutup | app/api/kegiatan/[id]/perjadin/route.ts (GET, POST), lib/perjadin.ts | API menolak sesuai aturan | selesai, lulus uji manual |
| 13.2 | Tombol petugas + keterangan dan "batalkan" untuk pengelola | LaporanKegiatan.tsx, VerifikasiPanel.tsx | angka x/y benar | selesai, lulus uji manual |
| 13.3 | Progres dihitung dari yang direalisasikan | lib/progres.ts, lib/progres-data.ts | tahap 4 bisa 100% | digantikan 13.4 (hitungan per petugas) |
| 13.4 | Kartu Rekap Perjalanan di tahap 4 + progres per perjalanan | route.ts perjadin (GET), VerifikasiPanel.tsx, lib/perjadin.ts, lib/progres.ts, lib/progres-data.ts | total = sudah kirim + tidak diambil + belum lapor | berkode, belum uji manual |

Keputusan 13.4: Sudah kirim = Diajukan/Disetujui. Tidak diambil = sisa yang ditutup petugas. Belum lapor = selebihnya, termasuk Draf/Revisi.
Persen laporan tahap 4 = sudah kirim / (total - tidak diambil).
