# BACKLOG 10 — Tahap opsional & duplikasi
Keputusan: modal buat kegiatan punya pertanyaan tahap pelatihan, translok, updating (lihat bagian Tambahan).
Tanpa translok: tidak ada laporan sama sekali, tab Perjadin & SPJ dan menu laporan hilang. Opsi boleh diubah selama tahapnya belum berisi data.

| Langkah | Kerjakan | Baca hanya | Selesai bila | Status |
|---|---|---|---|---|
| 10.1 | Migrasi kolom ada_pelatihan, ada_translok, ada_updating; simpan/ubah lewat API (tolak mematikan tahap berisi data) | lib/kegiatan-baru.ts, app/api/kegiatan/route.ts, app/api/kegiatan/[id]/route.ts, bagian "P3.1 Kegiatan" di lib/validators.ts | nilai tersimpan; data lama tetap sama | selesai, lulus uji manual |
| 10.2 | Centang di modal buat/ubah kegiatan | DashboardClient.tsx (bagian form kegiatan saja) | centang tersimpan | selesai, lulus uji manual |
| 10.2b | Lokasi pelatihan pindah ke Langkah Tahap Kegiatan; Lapangan: tampil dan wajib hanya bila pelatihan Ada; Rapat tetap | DashboardClient.tsx (bagian form kegiatan), bagian "P3.1 Kegiatan" di lib/validators.ts, app/api/kegiatan/[id]/duplikasi/route.ts (baca saja) | simpan tanpa lokasi berhasil bila tanpa pelatihan; duplikasi tetap jalan | selesai, lulus uji manual |
| 10.3 | Sembunyikan tab/menu dan keluarkan dari progres | KegiatanDetailClient.tsx, app/(main)/kegiatan/[id]/page.tsx, lib/progres.ts, lib/progres-data.ts, api perjadin (tolak bila tanpa translok), PenugasanPanel.tsx | progres bisa 100% tanpa tahap mati | lulus uji manual; 10.3b lulus uji manual |
| 10.4 | Duplikasi: pilihan "Salin petugas" dan "Salin sampel" (boleh tanpa petugas: petugas kosong; status direset) | app/api/kegiatan/[id]/duplikasi/route.ts, lib/kegiatan-duplikasi.ts, lib/sampel-import.ts | keempat kombinasi jalan. Butuh 14 selesai | lulus uji manual |

## Catatan 10.1
* Migrasi p8-7-tahap-opsional.sql (jalankan SEBELUM deploy kode). Kolom: ada_pelatihan (true), ada_translok (true), ada_updating (false).
* Kolom ikut di GET daftar & detail kegiatan; POST/PUT menerima boolean. RAPAT_RUTIN selalu nilai default.
* Mematikan ditolak 409 bila: pelatihan = dokumen tahap 1 atau bukti pulsa pelatihan; translok = dokumen tahap 4, laporan perjadin, atau dokumen SPJ.
* Backlog 12: tambahkan pemeriksaan data untuk ada_updating.
* 10.4: duplikasi belum menyalin ketiga kolom (hasil duplikat memakai default); salin di langkah itu.

## Tambahan (permintaan pengelola)
* 10.2: aktif/nonaktif Pelatihan dan Translok hanya di modal Ubah Kegiatan. Usulan: konfirmasi sebelum mematikan; penolakan server ditampilkan apa adanya.
* 10.3: bila translok nonaktif, jumlah transport di Alokasi ikut nonaktif. Usulan: disembunyikan dengan satu keterangan; nilai max_perjadin di database tidak dihapus.
* 10.3: usulan, pengelola melihat keterangan di halaman detail: "Translok nonaktif. Aktifkan lewat Ubah Kegiatan."
* 10.2 selesai dikodekan: fieldset "Tahap kegiatan" di Langkah 1 modal (hanya Lapangan); tanpa pelatihan, pulsa_pelatihan dikirim false.
* 10.3: PulsaPengaturan.tsx masih menampilkan opsi pulsa pelatihan saat pelatihan nonaktif (hanya diberi keterangan); sembunyikan bila berkasnya dibuka.
* (2026-12-25) Mengganti keputusan centang bawaan: modal punya Langkah "Tahap Kegiatan" (hanya Lapangan), tiap pertanyaan Ada/Tidak, kegiatan baru tanpa pilihan bawaan dan wajib dijawab; saat Ubah terisi nilai tersimpan. Bawaan API tidak berubah.
* (2026-12-25) Disetujui: lokasi dikerjakan di 10.2b. Multi-lokasi per kelas dibahas di backlog 11.
* Awas 10.2b: duplikasi belum menyalin ada_pelatihan (validator menganggap true), jadi kegiatan tanpa pelatihan dengan lokasi kosong bisa gagal diduplikasi. Tangani di 10.2b.
* Migrasi p8-7-tahap-opsional.sql sudah dijalankan (10.1 lulus uji).

* 10.2b selesai dikodekan: Lapangan mengisi lokasi di Langkah Tahap Kegiatan (tampil bila pelatihan Ada); Rapat tetap di Langkah 1. Lokasi lama tidak dihapus saat pelatihan dimatikan.
* 10.2b: duplikasi/route.ts diubah 2 baris (menyalin ada_pelatihan) walau tertulis baca saja, agar duplikat tanpa lokasi berhasil. Di 10.4 tinggal salin ada_translok dan ada_updating.
* 10.3: KegiatanProgresClient.tsx (baris info) masih menyisakan pemisah "·" bila lokasi kosong; rapikan bila berkasnya dibuka.
* (2026-12-25) Keputusan: rapat evaluasi bersifat insidental, bukan bagian dari Pelatihan. Bisa ditambahkan kapan saja (backlog 11, dengan tanggal dan lokasi sendiri).
* 10.3: Pelatihan = Tidak jangan menyembunyikan Daftar Hadir atau menu yang dibutuhkan rapat evaluasi.

* 10.3 berkode: tab & progres Tahap 4, progres Tahap 1 (tab dan Daftar Hadir tetap), kolom Perjadin di tabel Alokasi, keterangan di halaman detail, API perjadin lewat lib/perjadin-akses.ts.
* 10.3b (sisa, perlu dibuka): kegiatan/[id]/isian-tugas.tsx (input jumlah transport masih tampil); api spj & rekap-translok (belum menolak); CetakPanel.tsx (dokumen SPJ); menu Laporan/Monitoring mobile & desktop; PulsaPengaturan.tsx.
* 10.3b berkode: input maks. perjadin, tab Cetak Dokumen, API spj & rekap-translok, daftar Laporan petugas/pengawas, pilihan pulsa pelatihan, pemisah lokasi di halaman /kegiatan. Menu bawah "Laporan" tetap ada (berlaku per orang, bukan per kegiatan).
* (2026-12-25) Di luar 10.x: wilayah penugasan (kecamatan/desa) disembunyikan karena petugas lintas desa/kecamatan; tanpa migrasi, berkode, belum uji manual.

* (2026-12-25) 10.4 berkode: modal Duplikasi punya "Salin petugas" (bawaan centang, seperti semula) dan "Salin sampel" (bawaan kosong), hanya Lapangan. ada_translok dan ada_updating ikut disalin. Tanpa migrasi.
* 10.4: sampel disalin dengan status BELUM; pengganti, pengalihan, alasan non-respon, catatan petugas, dan foto tidak ikut. Pemilik ikut hanya bila petugasnya ikut disalin; selain itu kosong.
* 10.4: DashboardClient.tsx (modal Duplikasi) ikut diubah walau di luar kolom "Baca hanya", karena pilihan ada di sana.
