# BACKLOG 03 — UI kecil (dikerjakan per chat: A, B, C)

| Chat | Butir | Status |
|---|---|---|
| A | UI.2 label Pencacah + UI.6 menu Monitoring | selesai kode, menunggu uji manual |
| B | UI.3 SPD seragam + UI.4 Daftar Hadir | selesai kode, menunggu uji manual |
| C | UI.7 tampilan petugas di desktop | selesai kode, menunggu uji manual |

## UI.1 — Warna tombol & status (SELESAI: warna HP = desktop)
Desktop sudah hijau. Tinggal cek tampilan HP; bila sesuai, tandai selesai.

## UI.2 — Label "Pendataan" → "Pencacah"
* Ubah LABEL saja. Nilai DB tetap `PENDATAAN`, tanpa migrasi. "Pengawasan" dan "Supervisi" tetap.
* Cek: `lib/validators.ts` (`NAMA_STATUS_TUGAS`), `(mobile)/MobileShell.tsx`, `(mobile)/tampilan/page.tsx`, `SuratTugasPanel.tsx`.
* Label bisa ikut tercetak di Surat Tugas / Daftar Hadir: periksa `lib/docgen.ts` dan route pemanggil.
* Kalimat yang berarti kegiatannya (mis. "hasil pendataan sampel") tidak diubah.

## UI.6 — Monitoring jadi menu sidebar
* Halaman baru `(main)/monitoring` memakai `kegiatan/MonitoringTab.tsx`; menu di `AppShell.tsx` (+ judul halaman).
* Hapus sakelar "Daftar | Monitoring" di `KegiatanProgresClient.tsx`.
* Cakupan data tetap aturan RL.2 (`filterCakupanDesktop`); USER tanpa hak desktop tidak bisa membuka.
* `kegiatan/[id]/monitoring/` tetap ada. Perbarui PETA_FILE (file bertambah).

## UI.3 — SPD "sama untuk semua"
* Pilihan nomor & tanggal SPD seragam, di samping pola `{n}` (`SpdPanel.tsx`, `api/kegiatan/[id]/perjadin`).
* Penolakan nomor SPD ganda dilonggarkan untuk mode seragam, di UI dan API. Mode pola tetap harus unik.
* `schema.sql` tidak menunjukkan batasan unik `no_spd`.

## UI.4 — Template Daftar Hadir
* Judul HURUF BESAR (kode), tanda tangan selang-seling (ganjil kiri, genap kanan), header tabel berulang.
* File: template Google Docs, `lib/docgen.ts`, `api/kegiatan/[id]/daftar-hadir`.
* Urutan baris tetap sesuai aturan terkunci di INDEX.

## UI.7 — Desktop responsif untuk petugas
* Lebarkan kerangka mobile di layar besar (mis. daftar dua kolom, navigasi samping).
* `(mobile)/layout.tsx`, `MobileShell.tsx`, halaman petugas/pengawas. Aturan hak tampilan tidak berubah.

## UI.7b — Rombak desktop (permintaan 22 Des 2026)
* Laporan: semua kegiatan sebagai tabel + saringan status. Formulir: langkah & ringkasan di kiri. Kegiatan & sampel: baris lebar.
* Pengawas: monitoring per kegiatan (tabel + rincian), verifikasi laporan, penilaian. `VerifikasiPanel`/`PenilaianPanel` pakai prop `lebar` (dashboard Tahap 4/5 tidak berubah).
* HP tidak berubah; hak tampilan tidak berubah. Status: selesai kode, menunggu uji manual.

## Dipindahkan
UI.5 (alokasi sampel lewat UI) → backlog 05_ALOKASI. Salin butir ini saat backlog 05 dibuka:
alokasi sampel tanpa impor ulang (`SampelPanel.tsx`, `SampelTugasPanel.tsx`, `api/.../sampel`, `lib/sampel-*.ts`).
