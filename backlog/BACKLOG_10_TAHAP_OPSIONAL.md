# BACKLOG 10 — Tahap opsional & duplikasi
Keputusan: modal buat kegiatan punya centang "Ada pelatihan" (default aktif), "Ada translok" (aktif), "Ada updating" (mati).
Tanpa translok: tidak ada laporan sama sekali, tab Perjadin & SPJ dan menu laporan hilang. Opsi boleh diubah selama tahapnya belum berisi data.

| Langkah | Kerjakan | Baca hanya | Selesai bila | Status |
|---|---|---|---|---|
| 10.1 | Migrasi kolom ada_pelatihan, ada_translok, ada_updating; simpan/ubah lewat API (tolak mematikan tahap berisi data) | lib/kegiatan-baru.ts, app/api/kegiatan/route.ts, app/api/kegiatan/[id]/route.ts, bagian "P3.1 Kegiatan" di lib/validators.ts | nilai tersimpan; data lama tetap sama | belum |
| 10.2 | Centang di modal buat/ubah kegiatan | DashboardClient.tsx (bagian form kegiatan saja) | centang tersimpan | belum |
| 10.3 | Sembunyikan tab/menu dan keluarkan dari progres | KegiatanDetailClient.tsx, app/(main)/kegiatan/[id]/page.tsx, lib/progres.ts, lib/progres-data.ts, api perjadin (tolak bila tanpa translok) | progres bisa 100% tanpa tahap mati | belum |
| 10.4 | Duplikasi: pilihan "Salin petugas" dan "Salin sampel" (boleh tanpa petugas: petugas kosong; status direset) | app/api/kegiatan/[id]/duplikasi/route.ts, lib/kegiatan-duplikasi.ts, lib/sampel-import.ts | keempat kombinasi jalan. Butuh 14 selesai | belum |
