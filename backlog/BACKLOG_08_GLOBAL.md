# BACKLOG 08 — Kolom petugas global di semua template

Dasar: zip `LaporanAPP_UI3_UI4.zip` terakhir (UI.3, UI.4, label Pencacah/Pengawas/Supervisor,
placeholder kapital, `lib/kolom-petugas.ts`) SUDAH harus disalin ke proyek.

## Status
| Task | Isi | Status |
|---|---|---|
| G.1 | SPJ (Lap. Perjadin, Pernyataan, SPD, Kwitansi, DP Riil) | selesai kode, menunggu uji manual |
| G.2 | Rekap Translok (tabel PDF/DOCX; XLSX tidak pakai template) | selesai kode, menunggu uji manual |
| G.3 | Daftar placeholder di `lib/validators.ts`, PETA_FILE, uji tsc | selesai kode, menunggu uji manual |

## Aturan
* Kolom: nama, nip_id, pangkat_gol, jabatan, status_pegawai, status_tugas, uraian_kegiatan, periode, lokasi.
* Sumber tunggal: `lib/kolom-petugas.ts` (`kolomPetugas`). Jangan menyusun ulang di route.
* `periode`/`lokasi` = PENUGASAN (sama dengan Surat Tugas). Data perjalanan tetap `jadwal`, `lokasi_tujuan`.
* Placeholder lama tetap berfungsi; bila nama bentrok, nilai lama menang.
* Kapital (`{{NAMA}}`) sudah otomatis dari `lib/docgen.ts`.
* Kolom yang tidak dipakai template TIDAK boleh memunculkan peringatan "placeholder tidak ditemukan".
* Jangan ubah `schema.sql`; tanpa migrasi.

## File
`lib/spj.ts`, `api/kegiatan/[id]/spj/route.ts`, `lib/rekap-translok.ts`,
`api/kegiatan/[id]/rekap-translok/route.ts`, `lib/docgen.ts`, `lib/kolom-petugas.ts`, `lib/data-kolom-petugas.ts` (baru), `lib/validators.ts`.
