# BACKLOG 09 — Field terpadu untuk semua template

Tujuan: template apa pun boleh memakai field apa pun, selama datanya ada.

## Status
| Task | Isi | Status |
|---|---|---|
| FD.1 | Satu sumber field + dipakai semua route cetak | belum |
| FD.2 | UI katalog field (Admin > Template) | belum (butuh FD.1) |
| FD.3 | Tombol "Periksa template" | belum (butuh FD.1) |
| FD.4 | Petugas mencetak dokumen miliknya sendiri | belum (tidak bergantung FD.1–FD.3) |
| FD.5 | Field buatan sendiri lewat UI | ditunda; butuh tabel + migrasi |

Urutan saran: FD.1 → FD.2 → FD.3. FD.4 bisa kapan saja. Sebelum FD.1, uji manual G.1–G.3 (backlog 08).

## Aturan
* Placeholder lama tetap berfungsi; bila nama bentrok, nilai lama menang.
* Field petugas tetap dari `lib/kolom-petugas.ts`; jangan disusun ulang.
* Field yang tidak dipakai template tidak boleh memunculkan peringatan.
* Data tidak tersedia = dikosongkan, bukan tertinggal `{{...}}`.
* Dokumen berisi banyak orang (ST Lampiran, Daftar Hadir, Rekap): field petugas hanya di baris tabel.
* Nominal biaya TIDAK dibatasi untuk pengelola saja (keputusan 2026-12-22).
* Huruf kapital (`{{NAMA}}`) tetap otomatis dari `lib/docgen.ts`.
* FD.1–FD.4 tanpa migrasi; jangan ubah `schema.sql`.

## FD.1 — Satu sumber field
* Baru: `lib/field-dokumen.ts` (daftar field: kunci, label, grup, contoh; grup: instansi, pejabat, kegiatan, anggaran, surat tugas, perjalanan, kwitansi, petugas) + `lib/data-field-dokumen.ts` (server, pengambil data).
* Ubah: route `surat-tugas`, `daftar-hadir`, `spj`, `rekap-translok`; `lib/spj.ts`; `lib/validators.ts`; PETA_FILE.
* Lampirkan: file di atas + `lib/docgen.ts`, `lib/kolom-petugas.ts`, `lib/data-kolom-petugas.ts`, `lib/rekap-translok.ts`, `lib/format-tanggal.ts`.
* Selesai bila: `{{nama_kegiatan}}`, `{{nama_instansi}}`, `{{no_spd}}` terisi di semua template yang punya datanya; hasil template lama tidak berubah; tsc bersih.

## FD.2 — UI katalog
* Daftar field dari `lib/field-dokumen.ts`: cari, contoh isi, tombol salin `{{field}}`, keterangan berlaku di template mana.
* Lampirkan: `app/(main)/admin/template/{page,TemplateClient}.tsx`, `lib/field-dokumen.ts`.

## FD.3 — Periksa template
* Baca isi Google Doc, tampilkan placeholder yang salah ketik / tidak tersedia untuk kode template itu (termasuk `foto_1..5` dan penanda tabel).
* Lampirkan: `lib/docgen.ts`, `lib/drive.ts`, `lib/field-dokumen.ts`, `api/admin/template/route.ts`, `TemplateClient.tsx`.

## FD.4 — Petugas cetak dokumen miliknya sendiri
* Keputusan (2026-12-22, mengubah Aturan 20f): petugas boleh mencetak dokumen di daftar bawah, KHUSUS miliknya sendiri.
* SPJ (termasuk Kwitansi dan DP Riil): petugas pemilik laporan sudah boleh cetak SPJ; yang menahan hanya `KODE_HANYA_PENGELOLA` di `lib/spj.ts`, dipakai `spj/route.ts` untuk cetak dan menyembunyikan tautan.
* Yang boleh dicetak petugas: Surat Tugas (per orang dan lampiran), SPD Depan, SPD Belakang, Laporan Perjalanan, Kwitansi, Pernyataan Kendaraan Dinas, DP Riil.
* Surat Tugas: cek dulu akses petugas di `surat-tugas/route.ts`. Hanya surat yang memuat dirinya (lampiran utuh, termasuk baris petugas lain). Petugas hanya mencetak surat yang sudah dibuat pengelola: nomor, tanggal, dan anggota surat tidak boleh berubah.
* Daftar Hadir dan Rekap Translok: internal pengelola, petugas tidak bisa mencetak.
* Tetap: petugas lain ditolak di API (bukan hanya disembunyikan di UI); Viewer hanya lihat; syarat nomor/tanggal SPD dan kwitansi serta status DIAJUKAN/DISETUJUI berlaku.
* Lampirkan: `lib/spj.ts`, `api/kegiatan/[id]/spj/route.ts`, `api/kegiatan/[id]/surat-tugas/route.ts`, `lib/auth.ts`, `(mobile)/petugas/laporan/LaporanKegiatan.tsx`, `kegiatan/[id]/SpdPanel.tsx`.

## FD.5 — Field buatan sendiri (ditunda)
* Teks tetap, alias, atau gabungan field. Putuskan setelah FD.1–FD.3 dipakai.

## Prompt chat baru
```
Kerjakan task <FD.x> dari BACKLOG_09_FIELD.md. Lampiran: BACKLOG_00_INDEX.md, BACKLOG_09_FIELD.md,
KONTEKS_RINGKAS.md, PETA_FILE.md, package.json, tsconfig.json, dan zip src terbaru.
Baca hanya file yang disebut di task (hemat token). Jangan ubah aturan terkunci.
Akhiri: zip file berubah, tsc, cara uji, [UPDATE ROADMAP], [PROMPT CHAT BERIKUTNYA].
```