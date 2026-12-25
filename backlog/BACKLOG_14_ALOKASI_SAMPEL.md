# BACKLOG 14 — Alokasi/realokasi sampel lewat UI (tanpa impor ulang)
Aturan: jangan kirim id_pegawai ke browser. Sampel yang sudah dikerjakan (bukan BELUM) tidak dipindah.

| Langkah | Kerjakan | Baca hanya | Selesai bila | Status |
|---|---|---|---|---|
| 14.1 | Route baru api/kegiatan/[id]/sampel/alokasi: daftar + pindahkan banyak sampel | lib/sampel-import.ts, lib/perjadin-akses.ts, app/api/kegiatan/[id]/sampel/route.ts (bagian GET) | hanya pengelola; Viewer ditolak | selesai, lulus uji manual |
| 14.2 | Modal: saring (belum dialokasikan / per petugas / SLS), centang, pilih petugas | SampelPanel.tsx | alokasi dan realokasi jalan | selesai, lulus uji manual |

## Catatan 14.1 (dipakai 14.2)
* Route `/api/kegiatan/[id]/sampel/alokasi`: GET -> {kegiatan, arsip, maks_pindah 2000, total, items[], petugas[]}; POST {tugas_id, sampel_ids[]} -> {ok, dipindah, sudah_di_tujuan, terkunci, tidak_ditemukan}.
* `items[].alasan_kunci` != null = tidak bisa dicentang: status bukan BELUM, dipakai sebagai pengganti, atau titipan pengalihan.
* `petugas[].bisa_menerima` = true hanya untuk PENDATAAN (Pencacah). "Belum dialokasikan" = `tugas_id` null.
* Saring dilakukan di browser. ARSIP: GET boleh, POST 409.
* Belum ada: saring petugas nonaktif, pelepasan alokasi (kembali ke belum dialokasikan).
* 14.2: modal di AlokasiSampelModal.tsx (tombol "Alokasikan sampel" di SampelPanel.tsx). Ganti saringan mengosongkan pilihan; progres dimuat ulang saat modal ditutup.
* (2026-12-25) Sampel hanya dialokasikan ke Pencacah. Saringan bertingkat Kecamatan > Desa > SLS, urut kode, format "(kode) nama".
