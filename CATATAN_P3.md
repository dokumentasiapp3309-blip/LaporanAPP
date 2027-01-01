# CATATAN P3 (diperbarui tiap akhir sesi, lampirkan di chat berikutnya)
| Sesi | Status | Berkas yang dibuat/diubah | Catatan untuk sesi berikutnya |
|---|---|---|---|
| A | selesai, belum dijalankan di Supabase | sql/04_serah.sql | B: nama fungsi, parameter, dan galat di catatan sesi |
| B | selesai, belum diuji di aplikasi | lib/persediaan/serah.ts, api/persediaan/serah/route.ts, serah/[id]/route.ts, lib/audit-aksi.ts, proxy.ts | C: kontrak API sesuai RENCANA |
| C | selesai, belum diuji di aplikasi | persediaan/antrean/page.tsx, AntreanClient.tsx, persediaan/layout.tsx | D: tautan Stok ditaruh di layout setelah Antrean |
| D | belum | | |
| E | belum | | |
| F | selesai, belum diuji di aplikasi | riwayat/RiwayatClient.tsx, cetak/[id]/CetakClient.tsx | D dan E masih belum |

## Bawaan dari P2
- P2 sukses (dikonfirmasi pemilik, 1 Januari 2027). Tabel dan kode P2 jadi dasar P3.
- Status permintaan sudah mengenal DISERAHKAN; permintaan_item.jumlah_diserahkan sudah ada.
- Ubah dan Batalkan oleh pemohon hanya untuk DIAJUKAN.
- proxy.ts memblokir tulisan Viewer; pengecualian yang ada hanya /api/persediaan/permintaan. Pengelola berperan Viewer perlu dicek di sesi B dan D.
- Untuk P4: batalkan serah setelah opname harus dibatasi.

## Catatan sesi
### Sesi A
- RPC: serahkan_permintaan(p_id,p_oleh,p_tanggal,p_items), batal_serah(p_id), tandai_rusak(p_stok_id,p_jenis,p_jumlah,p_tanggal,p_ket,p_oleh) -> uuid, batal_rusak(p_rusak_id). Galat = pesan exception sesuai RENCANA.
- tandai_rusak: stok_id tidak ada juga memberi STOK_KURANG.
- Batalkan pengajuan (status BATAL) tidak punya fungsi SQL: di API, update dengan syarat status DIAJUKAN.
- Sesi D: urutan baru = max(urutan)+1.
- Sudah diuji di Postgres lokal (bukan Supabase): serah, batal serah, rusak, batal rusak, file dijalankan dua kali.
### Sesi B
- proxy.ts: /api/persediaan/serah dikecualikan dari blokir Viewer (pengelola berperan Viewer bisa serah). Sesi D: tambahkan juga /api/persediaan/stok.
- Pakai wajibPengelola() dari lib/persediaan/serah.ts (juga untuk API stok).
- `menunggu` sudah termasuk pengajuan yang sedang dibuka. `kurang` hanya dihitung untuk DIAJUKAN.
- Belum ada build/cek tipe; bila build Vercel galat, kirim pesannya.
### Sesi C
- Jumlah serah bawaan = yang lebih kecil antara diminta dan stok.
- Layar sesi D/E bisa meniru pola AntreanClient.tsx (ambil(), muat ulang saat 409).
### Sesi F
- Cetak: Ket berisi "Diserahkan: n" hanya bila status DISERAHKAN dan berbeda dari jumlah diminta.
- Riwayat: rincian menampilkan tanggal serah dan memakai status terbaru dari server. Tanpa perubahan API/SQL.
- Tanggal di formulir tetap tanggal pengajuan.
- Dikerjakan sebelum D dan E.
