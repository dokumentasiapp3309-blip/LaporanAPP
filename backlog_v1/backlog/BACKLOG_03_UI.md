# BACKLOG 03 — UI kecil (gabungkan 2–3 butir per chat)
* **UI.1** Hijau/warna tombol & status (bila belum selesai di 01).
* **UI.2 Rename "Pendataan"→"Pencacah"** (label; tentukan apakah nilai DB ikut berubah. Usul: ubah label UI saja dulu, DB tetap `PENDATAAN`; jika nilai DB diganti perlu migrasi CHECK + `lib/validators.ts`, `PenugasanPanel`, `SuratTugasPanel`, `lib/monitoring.ts`, `lib/sampel-*.ts`, template ST).
* **UI.3 SPD:** opsi "nomor/tanggal sama untuk semua" selain pola `{n}` (`SpdPanel.tsx`, `api/.../perjadin`).
* **UI.4 Template Daftar Hadir:** judul HURUF BESAR, baris tanda tangan selang-seling, header berulang (template Docs + `lib/docgen.ts`, `api/.../daftar-hadir`).
* **UI.5 Alokasi sampel lewat UI** tanpa impor ulang (`SampelPanel.tsx`, `SampelTugasPanel.tsx`, `api/.../sampel`, `lib/sampel-*.ts`).
* **UI.6 Monitoring jadi menu sidebar sendiri** (`AppShell.tsx`, `MonitoringTab.tsx`, `kegiatan/[id]/monitoring/`).
* **UI.7 Layout desktop responsif untuk petugas** (`(mobile)/layout.tsx`, `MobileShell.tsx`; hati-hati Aturan tampilan).
