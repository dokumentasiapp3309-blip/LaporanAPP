# BACKLOG 12 — Updating SLS (hanya bila "Ada updating"; bila tidak, langsung sampel)
Keputusan: hanya monitoring status per SLS: Belum / Sedang didata / Selesai; tanpa angka. Petugas updating = petugas sampelnya.
Alur: SLS dibagi ke petugas -> update -> Selesai -> sampel SLS itu diimpor -> otomatis ke petugas SLS itu. Tidak menunggu SLS lain.
Butuh 10.1 dan 14 selesai.

| Langkah | Kerjakan | Baca hanya | Selesai bila | Status |
|---|---|---|---|---|
| 12.1 | Migrasi updating_sls; API bagi SLS dan ubah status | lib/sampel-import.ts (cara mengenali Sub SLS), lib/perjadin-akses.ts | hanya petugas pemilik/pengelola bisa ubah | berkode, belum uji manual |
| 12.2 | Pengelola: bagi SLS + monitoring di tab Persiapan | KegiatanDetailClient.tsx, SampelPanel.tsx | terlihat mana yang selesai | berkode, belum uji manual |
| 12.3 | Petugas (HP): tombol status SLS | app/(mobile)/petugas/[id]/page.tsx | status berubah | belum |
| 12.4 | Impor sampel: tolak SLS belum Selesai; isi petugas otomatis | lib/sampel-import.ts, app/api/kegiatan/[id]/sampel/route.ts (bagian impor) | sampel jatuh ke petugas SLS | belum |

## Catatan 12.1 (2026-12-25)
* Migrasi p8-8-updating-sls.sql (jalankan SEBELUM deploy kode): tabel updating_sls, satu SLS satu petugas per kegiatan.
* API /api/kegiatan/[id]/updating: GET, POST (bagi), DELETE (batal, hanya status Belum), PATCH (status).
* Petugas updating hanya Pencacah. Ganti petugas mempertahankan status. Status boleh diubah bolak-balik.
* Mematikan Updating ditolak bila sudah ada pembagian SLS (app/api/kegiatan/[id]/route.ts). Duplikasi tidak menyalin pembagian SLS.
* 12.2: GET belum mengirim daftar SLS dari master yang belum dibagi; perlu pemilih SLS. Teks "monitoringnya belum tersedia" di DashboardClient.tsx diganti bila berkasnya dibuka.
* 12.4: putuskan apakah status Selesai masih boleh dikembalikan setelah sampel SLS itu diimpor.

## Catatan 12.2 (2026-12-25)
* UpdatingPanel.tsx di Tahap 2, di atas SampelPanel, hanya bila Updating = Ada. Viewer hanya-lihat.
* Pembagian lewat kecamatan -> desa -> SLS aktif (GET ?master=...). Bisa pindah petugas dan batalkan (hanya status Belum).
* Status belum bisa diubah dari layar (12.3 untuk petugas; pengelola lewat API). Monitoring tidak masuk persentase progres.
* page.tsx meneruskan adaUpdating; teks pertanyaan Updating di DashboardClient.tsx dirapikan.
