# BACKLOG 04 — Bukti transfer pulsa
**Status: TUNTAS (PL.1–PL.6 lulus uji manual).**

## Keputusan terkunci
* Per kegiatan dua sakelar: `pulsa_pelatihan`, `pulsa_lapangan` (default false). Keduanya mati = tidak ada tab, menu, atau notif pulsa. Duplikasi kegiatan TIDAK menyalin pengaturan pulsa.
* Penerima per termin = status tugas (Pencacah/Pengawas/Supervisor) x pegawai (Mitra/ASN), plus pengecualian per orang. Hanya dari `penugasan_petugas`.
* Maks 3 foto per orang per termin. Status "sudah" = ≥1 foto terkirim. Tanpa verifikasi.
* Setelah tombol Kirim, petugas TIDAK bisa menghapus; hanya pengelola (Admin, Ketua Tim kegiatan itu, Operator).
* Notif dan unggah baru aktif setelah pengelola menekan **"Pulsa sudah dikirim"** pada termin itu (sakelar saja belum cukup).
* Monitoring: Admin, Ketua Tim, Operator, Viewer (read-only). Pengawas/Supervisor hanya melihat miliknya. Refresh 10 menit. Tidak masuk progres.
* Folder Drive `Bukti Pulsa`; kompres di klien (`lib/foto-client.ts`).

## Task
| Task | Isi | Status |
|---|---|---|
| PL.1 | Migrasi `p8-3-pulsa.sql`, `lib/pulsa.ts`, API, form kegiatan | lulus uji manual |
| PL.2 | Kartu unggah di HP | lulus uji manual |
| PL.3 | Tab Pulsa di detail kegiatan (monitoring) | lulus uji manual |
| PL.4 | Tombol "Pulsa sudah dikirim" (migrasi p8-4) | lulus uji manual |
| PL.5 | Halaman Pulsa petugas + notif berangka | lulus uji manual |
| PL.6 | Pratinjau, hapus/ganti, tombol Kirim | lulus uji manual |

### PL.4 — Tombol "Pulsa sudah dikirim"
* Migrasi `p8-4-pulsa-dikirim.sql`: `kegiatan.pulsa_pelatihan_dikirim_at`, `kegiatan.pulsa_lapangan_dikirim_at` (timestamptz, null).
* Tombol per termin di tab Pulsa (`PulsaPanel.tsx`), hanya pengelola, dengan konfirmasi. Tampilkan tanggal ditandai.
* Bisa dibatalkan selama belum ada foto di termin itu.
* API: aksi baru di `api/kegiatan/[id]/pulsa`; POST foto ditolak (409) bila termin belum ditandai.
* Penerima yang ditambahkan sesudah ditandai langsung mendapat notif.
* Selesai bila: sakelar hidup tetapi belum ditandai = petugas tidak melihat notif dan tidak bisa unggah; Viewer tidak bisa menandai.

### PL.5 — Halaman Pulsa dan notifikasi
* Halaman baru `(mobile)/petugas/pulsa`: bagian "Perlu dikirim" (atas) dan "Sudah dikirim" (terlipat), dikelompokkan per kegiatan dan termin.
* HP: di beranda petugas dan pengawas hanya ada **satu baris notif** di atas, contoh "Bukti pulsa perlu dikirim (2)". Ketuk untuk membuka halaman Pulsa. Hilang bila angkanya 0.
* Tampilan browser (menu samping `MobileShell`): menu **Pulsa** tersendiri dengan angka kecil. Menu hanya muncul bila ada termin yang sudah ditandai dikirim untuk user, atau ia punya riwayat.
* HP: tab **Pulsa** di menu bawah (menggantikan tautan di menu Akun), plus tautan di detail kegiatan.
* Angka = jumlah pasangan (kegiatan, termin) yang wajib, sudah ditandai dikirim, dan belum ada foto. Kegiatan ARSIP tidak dihitung.
* Kartu besar dihapus dari kedua beranda. Di detail kegiatan diganti satu baris tautan.
* API `api/petugas/pulsa` mengembalikan daftar termin, status, dan jumlah perlu dikirim dalam satu panggilan.
* Selesai bila: 10 kegiatan berpulsa tetap hanya memakan satu baris di beranda.

### PL.6 — Alur unggah dua langkah
* Pilih foto -> pratinjau di HP (**belum** ke server) -> "Hapus" atau tambah foto (total maks 3 termasuk yang sudah terkirim) -> tombol **Kirim**.
* Sebelum Kirim tampil pengingat: "Setelah dikirim, foto tidak bisa dihapus sendiri."
* Kirim satu per satu. Yang gagal tetap di pratinjau dengan tombol coba lagi; yang berhasil tidak dikirim ulang.
* Tombol Kirim nonaktif selama mengirim (cegah dobel).
* Pratinjau hilang bila halaman ditutup; tampilkan peringatan "belum dikirim".
* Selesai bila: tidak ada file di Drive sebelum Kirim ditekan.

## Tambahan sesudah PL.6
* Riwayat "Sudah dikirim" bertingkat: kegiatan -> termin; gambar baru dimuat saat termin diketuk.
* Migrasi: `p8-3-pulsa.sql` -> `p8-4-pulsa-dikirim.sql`.
