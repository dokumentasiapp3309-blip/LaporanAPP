# BACKLOG 14 — Alokasi/realokasi sampel lewat UI (tanpa impor ulang)
Aturan: jangan kirim id_pegawai ke browser. Sampel yang sudah dikerjakan (bukan BELUM) tidak dipindah.

| Langkah | Kerjakan | Baca hanya | Selesai bila | Status |
|---|---|---|---|---|
| 14.1 | Route baru api/kegiatan/[id]/sampel/alokasi: daftar + pindahkan banyak sampel | lib/sampel-import.ts, lib/perjadin-akses.ts, app/api/kegiatan/[id]/sampel/route.ts (bagian GET) | hanya pengelola; Viewer ditolak | belum |
| 14.2 | Modal: saring (belum dialokasikan / per petugas / SLS), centang, pilih petugas | SampelPanel.tsx | alokasi dan realokasi jalan | belum |
