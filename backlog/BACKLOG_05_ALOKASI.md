# BACKLOG 05 — Alokasi PML–PPL (penugasan dilakukan SEBELUM Tahap 1)
Lampirkan: `PenugasanPanel.tsx`, `api/kegiatan/[id]/penugasan/route.ts`, `lib/validators.ts`, `KegiatanDetailClient.tsx`.
* **AL.1 Form alokasi:** tombol/tab "Alokasi" tersendiri: pilih Pengawas (PML) lalu tambah banyak Pendata (PPL) sekaligus; `pengawas_id` otomatis; tombol cepat (pilih semua Mitra/ASN, salin dari kegiatan lain, auto-bagi rata). Aturan satu petugas satu penugasan per kegiatan tetap.
* **AL.2 Penempatan di alur:** tampil sebelum Tahap 1 dan tidak mengubah rumus progres (kecuali diputuskan di 07).
Catatan: status "Pendataan"→"Pencacah" (03 UI.2) sebaiknya selesai dulu.

---
## Hasil uji AL.1 + AL.2: LULUS. Perbaikan berikut BELUM dikerjakan.

### AL.3 Satu orang satu peran per kegiatan
Masalah: Pencacah masih bisa dipilih sebagai PML, dan orang yang sudah menjadi PML (pengawas_id) tetapi belum punya baris penugasan masih bisa dijadikan Pencacah.
* PML hanya boleh: berstatus Pengawas, atau belum bertugas. Pencacah dan Supervisor tidak muncul di pilihan PML.
* Orang yang sudah menjadi PML tidak bisa dijadikan Pencacah/Supervisor.
* Dijaga di API (POST biasa, alokasi, salin, PUT, PATCH), bukan hanya disembunyikan di UI.
* Data lama yang melanggar TIDAK diubah otomatis; tandai peringatan di daftar penugasan.
* Menambah Aturan 19a (sekarang hanya melarang pengawas = petugas dan petugas + Supervisi).
* File: `lib/monitoring.ts` (`periksaPeranGanda`), `penugasan/route.ts`, `AlokasiForm.tsx`, `PenugasanPanel.tsx`.

### AL.4 Isian terpisah untuk Pencacah dan Pengawas (form Alokasi)
* Dua blok: uraian, tanggal mulai/selesai, maks. perjadin masing-masing.
* Blok Pengawas tampil hanya bila ada PML yang akan dibuatkan penugasan baru.
* Wilayah hanya untuk Pencacah (tetap).
* File: `AlokasiForm.tsx`, `penugasan/route.ts`.

### AL.5 Maks. perjadin default 0
* Di form Alokasi, form Tambah, dan `validatePenugasanInput` (isian kosong = 0).
* Data yang sudah ada tidak berubah.
* Dampak: dengan 0, kegiatan tidak muncul di wizard laporan perjadin petugas (`lib/perjadin-akses.ts`). Beri keterangan di form.
* File: `AlokasiForm.tsx`, `PenugasanPanel.tsx`, `lib/validators.ts`.

### AL.6 Isian Pengawas mengikuti status
* Pengawas/Supervisor: isian pengawas disembunyikan, API menyimpan pengawas_id = null.
* Pencacah: pengawas wajib (UI dan API, tambah maupun ubah).
* "Atur pengawas" massal: hanya untuk Pencacah; opsi "tanpa pengawas" dihapus.
* Pengawas yang masih punya PPL tidak bisa dihapus atau diganti statusnya (pindahkan PPL dulu).
* File: `PenugasanPanel.tsx`, `penugasan/route.ts`, `lib/validators.ts`.

### Keputusan (disepakati)
* Supervisor tidak boleh menjadi PML.
* Isian TIDAK dikunci; diisi otomatis, tetap bisa diedit.

### AL.7 Isi otomatis dan sinkron antarpenugasan (melengkapi AL.4–AL.6)
* Form Tambah dan Alokasi, untuk Pencacah/Pengawas/Supervisor: uraian, tanggal, maks. perjadin diisi dari nilai terbanyak pada status yang sama di kegiatan itu. Belum ada: uraian kosong, tanggal kegiatan, perjadin 0. Wilayah tidak disalin.
* Ganti status di form = isian otomatis mengikuti status baru; kolom yang sudah diketik manual tidak ditimpa.
* Tambah Pencacah: pilihan pengawas = Pengawas + yang belum bertugas (tanpa Pencacah dan Supervisor). Bila belum bertugas, otomatis dibuatkan penugasan Pengawas dengan blok isian kecil (terisi otomatis). Keduanya disimpan sekaligus.
* Tambah status Pengawas lewat "+ Tambah penugasan" tetap bisa.
* Daftar: label "beda" bila isian berbeda dari mayoritas statusnya.
* Ubah: centang "Terapkan juga ke semua <status>" (default mati), hanya kolom yang diubah. Peringatan bila ST sudah dibuat; maks. perjadin tidak boleh di bawah jumlah laporan yang sudah ada.

### AL.8 Daftar dikelompokkan per PML
* Nama PML lalu PPL di bawahnya; Supervisor dan Pencacah tanpa PML di kelompok terpisah.

### AL.9 Kartu PML di form Alokasi menampilkan PPL yang sudah ada
* Contoh: "2 sudah + 3 baru", beserta namanya (lama dan baru dibedakan). Sekarang hanya menghitung yang baru dicentang.
* "Bagi rata" memperhitungkan PPL yang sudah ada agar TOTAL per PML seimbang (hanya yang baru dipindah-pindah).
* File: `AlokasiForm.tsx`.

Urutan kerja: (1) AL.9, AL.3, AL.6; (2) AL.4, AL.5, AL.7; (3) AL.8. Tanpa migrasi.

### Status akhir
* AL.1–AL.9 lulus uji manual. AL.8 direvisi: baris PML menjadi judul kelompok, kolom Pengawas dihapus.
* Alokasi sampel UI: ditutup, tidak diperlukan. BACKLOG 05 TUNTAS.