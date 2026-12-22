# BACKLOG 01 — Bug P7.3b (1 chat; bisa dibagi 2 bila token habis: B1=a,b,c,d  B2=e,f,g)
Lampirkan file kode sesuai butir (path di PETA_FILE.md bagian B).
* (a) B5 `SampelTugasPanel.tsx` + `(mobile)/petugas/[id]/page.tsx`: tombol Berhasil & Non-respon jangan keduanya selalu tampil/abu-abu; beri warna (hijau Berhasil, kuning Non-respon) dan hanya aksi yang relevan.
* (b) B6 `LaporanWizard.tsx` (+`lib/perjadin.ts`): input jam format 24 jam (bukan AM/PM).
* (c) B3 `SuratTugasPanel.tsx`: centang ST per orang tetap tercentang/tidak segar saat pindah ke Lampiran; reset/segarkan state saat ganti mode.
* (d) B4 `SampelPanel.tsx`: tombol "Choose file" tak terlihat; tampilkan petunjuk kolom wajib impor (`lib/sampel-import.ts`).
* (e) B12 `kegiatan/[id]/MonitoringKegiatanClient.tsx` (belum pernah direview), `MonitoringChart.tsx`: judul kartu & periode terpotong di HP (wrap).
* (f) Login: teks input abu-abu (`(auth)/login/page.tsx`, `globals.css`); loop HMR websocket setelah ganti password di HP; popup tampilan memblokir klik (`(mobile)/tampilan/page.tsx`).
* (g) Thumbnail Google 429: `urlThumbFoto` di `lib/drive.ts`/`lib/sampel-foto.ts`, `SampelFotoPanel.tsx`, `PerjadinFotoPanel.tsx`; tambah fallback/lazy load/retry, tautan buka penuh.
Selesai bila: `npx tsc --noEmit` bersih, tiap butir diuji ulang (tulis cara uji).


Tambahan (di luar backlog):
- Hapus ST + sinkron Penugasan/ST: selesai dan sudah diuji.
- Saringan status tugas dan ASN/Mitra di Surat Tugas mode Per orang: diterapkan,
  menunggu uji (SuratTugasPanel.tsx, api surat-tugas GET kirim status_pegawai).
- Belum diputuskan: blokir hapus ST bila sudah ada laporan perjadin.
- Tidak ada file baru/dihapus, tidak ada migrasi.

## Langkah berikutnya (satu langkah = satu chat, kerjakan berurutan)
T1 = Surat Tugas Lampiran ASN/Mitra (bentuk A). Bukan butir (d) di atas.

| ID | Isi | File | Status |
|---|---|---|---|
| T1a | Logika & API Lampiran: default pisah Mitra/ASN per status tugas, opsi gabung | `api/kegiatan/[id]/surat-tugas/route.ts`, `lib/docgen.ts`; baca `schema.sql` + migrasi | selesai, lulus uji |
| T1b | UI pilihan "Gabungkan ASN & Mitra", uji buat & hapus ST | `SuratTugasPanel.tsx` | selesai, lulus uji |
| T2 | Urutan Daftar Hadir (KOSONG & TERISI): Pendataan, Pengawasan, Supervisi; lalu Mitra, ASN; lalu nama | `api/kegiatan/[id]/daftar-hadir/route.ts`, `lib/docgen.ts` | selesai (g1/g2/T2: menunggu uji) |
| g1 | Thumbnail 429: `urlThumbFoto`, lazy load, retry, fallback, buka penuh (foto sampel) | `lib/drive.ts`, `lib/sampel-foto.ts`, `SampelFotoPanel.tsx` | selesai (g1/g2/T2: menunggu uji) |
| g2 | Terapkan pola g1 ke foto perjadin | `PerjadinFotoPanel.tsx` + hasil g1 | selesai (g1/g2/T2: menunggu uji) |

Lulus uji manual: (a)–(f).
Menunggu uji manual (tanpa chat baru kecuali gagal): urutan ST, saringan status tugas + ASN/Mitra.