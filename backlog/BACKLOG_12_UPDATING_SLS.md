# BACKLOG 12 — Updating SLS (hanya bila "Ada updating"; bila tidak, langsung sampel)
Keputusan: hanya monitoring status per SLS: Belum / Sedang didata / Selesai; tanpa angka. Petugas updating = petugas sampelnya.
Alur: SLS dibagi ke petugas -> update -> Selesai -> sampel SLS itu diimpor -> otomatis ke petugas SLS itu. Tidak menunggu SLS lain.
Butuh 10.1 dan 14 selesai.

| Langkah | Kerjakan | Baca hanya | Selesai bila | Status |
|---|---|---|---|---|
| 12.1 | Migrasi updating_sls; API bagi SLS dan ubah status | lib/sampel-import.ts (cara mengenali Sub SLS), lib/perjadin-akses.ts | hanya petugas pemilik/pengelola bisa ubah | lulus uji manual |
| 12.2 | Pengelola: bagi SLS + monitoring di tab Persiapan | KegiatanDetailClient.tsx, SampelPanel.tsx | terlihat mana yang selesai | lulus uji manual |
| 12.2b | Bagi SLS di tab Alokasi: ketik/tempel, template Excel, pratinjau | KegiatanDetailClient.tsx, UpdatingPanel.tsx, api updating | pembagian massal jalan | lulus uji manual |
| 12.2c | Halaman monitoring updating seperti monitoring lapangan | kegiatan/[id]/monitoring, MonitoringKegiatanClient.tsx, MonitoringChart.tsx | tab Updating SLS tampil | lulus uji manual |
| 12.3 | Petugas (HP): tombol status SLS | app/(mobile)/petugas/[id]/page.tsx | status berubah | berkode, belum uji manual |
| 12.4 | Impor sampel: tolak SLS belum Selesai; isi petugas otomatis | lib/sampel-import.ts, app/api/kegiatan/[id]/sampel/route.ts (bagian impor) | sampel jatuh ke petugas SLS | berkode, belum uji manual |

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

## Keputusan 2026-12-25 (disetujui pengelola)
* Pembagian SLS dilakukan di tab Alokasi (setelah petugas); tab Persiapan hanya monitoring.
* ID SLS selalu ditulis lengkap 16 digit (tanpa singkatan).
* 12.4: pada kegiatan ber-updating, id_sub_sls wajib saat impor sampel; hanya SLS Selesai (per SLS, tidak menunggu yang lain); petugas mengikuti pemilik SLS walau file menulis lain.
* 12.4: setelah sampel masuk, pengelola tetap boleh memindahkan sampel ke Pencacah lain.

## Catatan 12.2b
* API baru /updating/massal (GET template; POST pratinjau/simpan). SLS milik orang lain hanya dipindah bila dicentang. Ada ID bermasalah = tidak ada yang disimpan.
* Template tidak membatalkan SLS yang dihapus dari daftar. Berkas baru: BagiSlsMassal.tsx, lib/updating-akses.ts, lib/updating-excel.ts.

## Catatan 12.2c (permintaan pengelola, 2026-12-25)
* /kegiatan/[id]/monitoring: bila Updating = Ada, ada tab Pendataan lapangan (bawaan) dan Updating SLS (?tab=updating).
* Tanpa badge tempo/target (updating tidak punya jadwal sendiri). Daftar /monitoring tetap menampilkan progres sampel saja.
* MonitoringChart.tsx: tambah prop namaTengah & satuan; bawaan tetap.

## Catatan 12.3
* Blok "SLS Updating" di /petugas/[id] (PetugasUpdating.tsx), hanya SLS milik sendiri (GET updating menambah `milik`).
* Konfirmasi saat menandai Selesai dan saat membatalkan Selesai. Kartu di daftar /petugas belum menampilkan progres updating.
* Masih terbuka untuk 12.4: apakah Selesai boleh dibatalkan setelah sampel SLS itu diimpor (saran: petugas tidak boleh, pengelola boleh).

## Catatan 12.4
* Impor sampel kegiatan ber-updating: id_sub_sls wajib; SLS harus dibagi, Selesai, punya petugas aktif; petugas file diabaikan (ada peringatan). Satu baris gagal = seluruh file ditolak.
* Setelah sampel SLS masuk, petugas tidak bisa membatalkan Selesai; pengelola bisa (saran dipakai karena belum ada keputusan lain).
* Memindah SLS setelah impor tidak memindahkan sampelnya; pakai "Alokasikan sampel".
* Belum ditangani: duplikasi dengan "Salin sampel" (10.4) tetap menyalin sampel kegiatan ber-updating walau SLS-nya belum dibagi di kegiatan baru.
