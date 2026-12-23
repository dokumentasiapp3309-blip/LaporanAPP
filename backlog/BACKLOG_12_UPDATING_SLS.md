# BACKLOG 12 — Updating SLS (hanya bila "Ada updating"; bila tidak, langsung sampel)
Keputusan: hanya monitoring status per SLS: Belum / Sedang didata / Selesai; tanpa angka. Petugas updating = petugas sampelnya.
Alur: SLS dibagi ke petugas -> update -> Selesai -> sampel SLS itu diimpor -> otomatis ke petugas SLS itu. Tidak menunggu SLS lain.
Butuh 10.1 dan 14 selesai.

| Langkah | Kerjakan | Baca hanya | Selesai bila | Status |
|---|---|---|---|---|
| 12.1 | Migrasi updating_sls; API bagi SLS dan ubah status | lib/sampel-import.ts (cara mengenali Sub SLS), lib/perjadin-akses.ts | hanya petugas pemilik/pengelola bisa ubah | belum |
| 12.2 | Pengelola: bagi SLS + monitoring di tab Persiapan | KegiatanDetailClient.tsx, SampelPanel.tsx | terlihat mana yang selesai | belum |
| 12.3 | Petugas (HP): tombol status SLS | app/(mobile)/petugas/[id]/page.tsx | status berubah | belum |
| 12.4 | Impor sampel: tolak SLS belum Selesai; isi petugas otomatis | lib/sampel-import.ts, app/api/kegiatan/[id]/sampel/route.ts (bagian impor) | sampel jatuh ke petugas SLS | belum |
