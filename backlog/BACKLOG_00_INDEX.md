# BACKLOG 00 — INDEX (selalu lampirkan file ini)
Pasangan ROADMAP_MASTER.md v7.0 + PETA_FILE.md + KONTEKS_RINGKAS.md. Satu task = satu chat. B10 uji manual = OK.

## Urutan & status (ubah kolom Status tiap selesai)
| # | File | Isi | Status |
|---|---|---|---|
| 1 | 01_BUG | P7.3b bug (a)–(g) + tambahan T1, T2 | selesai, lulus uji manual |
| 2 | 02_ROLE | Role Ketua Tim, gerbang menu, Operator | selesai, lulus uji manual |
| 3 | 03_UI | UI kecil, rename Pencacah, menu Monitoring | selesai, lulus uji manual |
| 4 | 04_PULSA | Bukti transfer pulsa (PL.1–PL.6) | selesai, lulus uji manual |
| 5 | 05_ALOKASI | Form alokasi PML–PPL, alokasi sampel UI (termasuk ex-UI.5) | selesai, lulus uji manual |
| 6 | 06_MITRA | Daftar Mitra + Profil Saya | selesai, lulus uji manual |
| 7 | 07_PENILAIAN | Verifikasi/penilaian/tahap opsional | PN.1–PN.4 lulus uji manual; tahap opsional pindah ke backlog 10 |
| 8 | 08_GLOBAL | Kolom petugas global di semua template (tambahan setelah 03 chat B) | selesai, lulus uji manual |
| 9 | 09_FIELD | Field terpadu semua template, katalog UI, periksa template, cetak dokumen sendiri oleh petugas | FD.1–FD.4, FD.6, FD.7 lulus uji manual; FD.5 dibatalkan |
| 10 | 10_TAHAP_OPSIONAL | Tahap opsional & duplikasi | 10.1, 10.2, 10.2b, 10.3 lulus uji manual; 10.3b lulus uji manual; 10.4 lulus uji manual |
| 11 | 11_SESI_PERTEMUAN | Kelas pelatihan & rapat evaluasi | 11.1, 11.2a, 11.2b, 11.3 (+ jabatan manual), 11.4 lulus uji manual |
| 12 | 12_UPDATING_SLS | Monitoring updating (opsional) | 12.1–12.4 lulus uji manual |
| 13 | 13_SISA_PERJADIN | Sisa perjalanan tidak terealisasi | 13.1, 13.2 lulus uji manual; 13.3 lulus uji manual |
| 14 | 14_ALOKASI_SAMPEL | Alokasi sampel lewat UI (dibuka lagi) | selesai, lulus uji manual |
| 15 | 15_RAPIKAN | Foto 429, warna baris | selesai, lulus uji manual |
| 16 | 16_FOTO_LAPANGAN | Foto opsional, tab Lapangan bertingkat, galeri & unduh | selesai, lulus uji manual |

## Urutan pengerjaan fase 2
15 -> 16 -> 13 -> 14 -> 10 -> 12 -> 11. Satu LANGKAH = satu chat.

## Hemat token (Claude gratis)
* Lampirkan: file ini, satu file backlog, KONTEKS_RINGKAS.md, package.json, tsconfig.json, dan zip src utuh (tanpa node_modules, .next, .env*).
* Claude membuka HANYA file di kolom "Baca hanya" (dan bagian terkait bila file besar), lalu menjalankan tsc.
* Aktifkan "Code execution and file creation" di Settings > Capabilities.
* Bila butuh file lain, Claude menyebut nama file itu dan berhenti; jangan menebak isinya.
* Migrasi: nama meneruskan nomor migrasi terakhir di proyek; jangan ubah schema.sql.

## Keputusan terkunci (berlaku semua file)
* Kegiatan tanpa pulsa = default; semua fitur baru default MATI/tak berubah.
* `users.status_pegawai` = ASN|MITRA (sudah ada). `role_global` kini ADMIN|USER|VIEWER (+KETUA_TIM di task 02).
* Ketua Tim global = hak: buat kegiatan, dashboard, Cari Mitra. Status per kegiatan (`kegiatan.ketua_tim_id`) tetap. Ketua Tim hanya melihat kegiatan miliknya; Admin & Viewer semua.
* Operator = per kegiatan (opsi A): user yang Operator di suatu kegiatan boleh desktop untuk kegiatan itu. USER biasa langsung ke mobile.
* SPD (UI.3): nomor boleh kembar hanya lewat mode "Sama untuk semua"; mode pola tetap unik (dicek API).
* Label status tugas: Pencacah, Pengawas, Supervisor (nilai DB tetap). Daftar Hadir tanpa penugasan: "Ketua Tim" (Ketua Tim), "Panitia" (Operator).
* Pulsa (04): penerima per termin = status tugas x pegawai (MITRA/ASN) + pengecualian per orang, hanya dari penugasan. Unggah aktif setelah pengelola menekan "Pulsa sudah dikirim". Petugas tidak bisa menghapus setelah Kirim. Duplikasi kegiatan tidak menyalin pengaturan pulsa. Migrasi terakhir p8-5.
* Jangan ubah Aturan 1–20 tanpa keputusan tercatat di sini.
* (2026-12-23) Mengubah Aturan 11/17: verifikasi laporan hanya pengelola (Operator, Admin, Ketua Tim); hanya Mitra dinilai; Supervisi boleh menilai Pendata dan Pengawas Mitra. Rincian di backlog 07.
* (2026-12-22) Mengubah Aturan 20f: petugas boleh mencetak dokumen miliknya sendiri, yaitu ST (per orang dan lampiran), SPD depan/belakang, Laporan Perjalanan, Kwitansi, Pernyataan Kendaraan Dinas, DP Riil; Daftar Hadir dan Rekap Translok tetap internal pengelola (FD.4, lulus uji manual); nominal di template tidak dibatasi untuk pengelola saja.
* Setiap task: tulis ulang hanya file yang berubah; zip; akhiri dengan [UPDATE ROADMAP] (+ update PETA_FILE bila file bertambah) dan [PROMPT CHAT BERIKUTNYA]; centang Status di INDEX.
* (2026-12-24) Kiriman tiap task = SATU zip berisi `src/` (hanya file kode yang berubah) dan `backlog/` (file backlog terbaru) sejajar; jangan dikirim terpisah.

* Surat Tugas Lampiran = bentuk A: default satu surat per status tugas per Mitra/ASN; pilihan gabung = satu surat per status tugas.
* Urutan Daftar Hadir: Pendataan, Pengawasan, Supervisi; lalu Mitra, ASN; lalu nama.
* (2026-12-24) Foto sampel selalu bisa diunggah; "wajib foto" hanya syarat sebelum Berhasil. Sakelarnya juga ada di tab Lapangan (modal). Rincian di backlog 16.

* (2026-12-25) 11.3: Daftar Hadir per sesi (dicetak dari baris sesi; peserta hanya diatur di sesi; file baru kegiatan/[id]/DaftarHadir.tsx); {{gelombang}} dan {{kelas}} khusus DAFTAR_HADIR; lokasi sesi dipilih lewat dropdown. Tanpa migrasi baru.

## Template prompt chat baru
```
Kerjakan langkah <15.1> dari BACKLOG_<15>. Lampiran: BACKLOG_00_INDEX.md, file backlog itu,
KONTEKS_RINGKAS.md, package.json, tsconfig.json, dan zip src. Buka hanya file di kolom "Baca hanya". Hanya langkah itu; jangan ubah aturan terkunci.
Akhiri: satu zip (src/ berubah + backlog/ sejajar), cara uji, status backlog, prompt langkah berikutnya.
```

* (2026-12-25) Alokasi sampel lewat UI hanya ke Pencacah (PENDATAAN). Rincian di backlog 14.

* (2026-12-25) Rapat evaluasi insidental, terpisah dari pilihan Pelatihan; ditambahkan kapan saja dengan tanggal dan lokasi sendiri (salin ke backlog 11 saat dikerjakan). Pelatihan = Tidak tidak menyembunyikan Daftar Hadir.
* (2026-12-25) Kecamatan/desa penugasan disembunyikan dari form Alokasi, tabel Alokasi, dan filter Penilaian; kolom database dan data lama tetap.
* (2026-12-25) Alokasi: domisili singkat mitra (desa, kecamatan; kabupaten bila luar Boyolali), tanda "nama sama", cari lewat desa/kecamatan. Alamat detail dan data pribadi lain tidak ditampilkan. Lulus uji manual. File baru: src/lib/domisili.ts. Penyembunyian wilayah penugasan lulus uji manual.
* (2026-12-25) Alokasi: PML/pengawas dipilih lewat ketik-cari; daftar dikelompokkan ASN di atas, Mitra di bawah. Lulus uji manual. File baru: kegiatan/[id]/PilihOrang.tsx. Domisili di Alokasi lulus uji manual.
* (2026-12-25) 11.1: migrasi terakhir p8-9-sesi-pertemuan.sql. File baru: api/admin/jenis-pertemuan/route.ts, admin/jenis-pertemuan/{page,JenisPertemuanClient}.tsx.
* (2026-12-25) 11.2a: migrasi terakhir p8-10-sesi-gelombang.sql. File baru: api/kegiatan/[id]/sesi/route.ts, kegiatan/[id]/SesiPanel.tsx.

* (2026-12-25) 11.4: unggah per sesi. Dokumen wajib tahap 1 diminta di tiap sesi pelatihan bila sesi > 1; opsional diabaikan. Dokumen tahap 3 per rapat evaluasi tidak menambah kewajiban progres. Jabatan peserta tambahan Daftar Hadir bisa diisi manual (mengganti {{status_tugas}}, tidak disimpan). Tanpa migrasi, tanpa file baru.