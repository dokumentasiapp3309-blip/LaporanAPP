# BACKLOG 04 — Bukti transfer pulsa
## Keputusan terkunci
* Per kegiatan dua sakelar terpisah: `pulsa_pelatihan`, `pulsa_lapangan` (default false) di form kegiatan. Keduanya mati = menu Pulsa tak muncul. Duplikasi kegiatan: tanyakan ulang saat dikerjakan (bukti foto tak pernah disalin).
* Wajib per termin: SEMUA | MITRA | PILIH (manual). Daftar dihitung dari `penugasan_petugas` (+ `users.status_pegawai`); PILIH disimpan di tabel kecil.
* Petugas wajib mengunggah sendiri (HP), maks **3 foto** per orang per termin. Status "sudah" = ≥1 foto. Tanpa verifikasi. Hanya pengelola (Admin, Ketua Tim kegiatan itu, Operator) boleh menghapus foto (ikut hapus file Drive).
* Monitoring (persen, sudah/belum, per termin): Operator, Ketua Tim, Admin, Viewer (semua kegiatan, read-only). Pengawas & Supervisi TIDAK melihat. Interval refresh 10 menit. Tidak masuk rumus progres.
* Folder Drive `Bukti Pulsa`; pola kompres klien = `lib/foto-client.ts`.
## Task
* **PL.1** Migrasi `p8-2-pulsa.sql` (kolom kegiatan + `pulsa_bukti` (1 baris/foto) + `pulsa_peserta` PILIH), `lib/validators.ts`, form kegiatan (`api/kegiatan/route.ts`, `[id]/route.ts`, `KegiatanDetailClient.tsx`/form), `lib/pulsa.ts` (hitung wajib), API `api/kegiatan/[id]/pulsa` (GET status, POST foto, DELETE).
* **PL.2** UI petugas mobile: kartu Pulsa di `(mobile)/petugas/[id]/page.tsx` bila wajib & sakelar hidup; unggah (kompres), lihat foto sendiri.
* **PL.3** UI monitoring `kegiatan/[id]/PulsaPanel.tsx` (tab hanya bila sakelar hidup): donut/bar (pakai `MonitoringChart.tsx`), daftar belum, hapus foto; Viewer read-only.
Selesai bila: kegiatan tanpa pulsa tak berubah; 403 untuk Pengawas/Supervisi/petugas lain; maks 3 foto ditolak ke-4.
