# REVIEW LaporanAPP: panduan & progres

File ini adalah "ingatan" antar chat dan antar akun. Simpan versi terbarunya, lampirkan di setiap sesi.

## Cara pakai (satu sesi = satu chat baru)
1. Di folder proyek: `node buat-paket.mjs S01` menghasilkan `review-paket/S01.txt`.
2. Chat baru: lampirkan `KONTEKS_RINGKAS.md`, file ini, dan paketnya.
3. Kirim prompt di bawah.
4. Unduh `REVIEW_PROGRES.md` baru dari jawaban, lalu timpa yang lama. Tidak perlu menyalin baris manual.
5. Kuota habis di tengah jalan: tunggu reset atau pindah akun, lalu mulai lagi sesi yang sama.

## Perintah wajib: perbarui file ini (berlaku di SEMUA sesi: review, perbaikan, performa, UX)
1. Sebelum mulai, cocokkan file ini dengan permintaan pemilik (nomor sesi, nomor temuan awal). Bila file tertinggal, katakan dulu apa yang kurang; jangan mengarang isinya.
2. Di akhir sesi, serahkan `REVIEW_PROGRES.md` LENGKAP sebagai file unduhan (bukan hanya potongan baris).
3. Yang diperbarui: baris temuan baru, kolom Status temuan, tabel Status sesi, dan bagian "Posisi terakhir".
4. Status temuan: `Belum` -> `Dipasang, uji belum dicatat` (kode sudah dikirim) -> `Selesai diperbaiki` (hanya bila pemilik mengonfirmasi).
5. Jangan menghapus atau menomori ulang temuan lama.
6. Bila stack, pola, atau migrasi berubah, serahkan juga `KONTEKS_RINGKAS.md` yang baru.
7. Setiap temuan baru dimasukkan ke "Kelompok perbaikan" (A-E, risiko, usaha). Temuan yang sudah diperbaiki dikeluarkan dari daftar terbuka.

## Kelompok perbaikan (dasar memilih yang mau dikerjakan)
| Kelompok | Artinya |
|---|---|
| A. Wajib | Data bisa rusak/bocor, atau fitur gagal dipakai. Kerjakan dulu. |
| B. Disarankan | Terasa oleh pengguna (salah paham, lambat, repot), perbaikannya aman. |
| C. Perlu rencana | Bermanfaat, tetapi memperbaikinya berisiko merusak. Backup dan uji di data uji. |
| D. Cek dulu | Masih dugaan atau perlu diuji. Jangan diubah sebelum terbukti. |
| E. Boleh diabaikan | Kerapian atau dampak sangat kecil. |

Risiko = kemungkinan merusak hal lain saat diperbaiki. Risiko dan usaha adalah perkiraan.

### Temuan terbuka (per 2026-12-27)
| Kelompok | No | Ringkasnya | Risiko | Usaha |
|---|---|---|---|---|
| B | 147 | Opsi form perjadin masih dikirim di setiap muat (klien, cek S10/S11) | Rendah | Kecil |
| D | 8 | Akun masih ber-password awal (cek daftarnya) | Rendah | Kecil |
| D | 43 | Menu terpotong di tabel (uji tampilan) | Rendah | Kecil |
| D | 127 | Ukur durasi satu lampiran besar | Sedang | Kecil |
| D | 128 | Ukur durasi 3 surat per permintaan | Rendah | Kecil |
| D | 129 | Konfirmasi: nomor harus unik antar kegiatan? (kini hanya peringatan) | Rendah | Kecil |
| E | 9 | Catatan urutan migrasi; uji restore tetap baik dilakukan | Rendah | Kecil |
| E | 11 | SVG bawaan Next.js | Rendah | Kecil |
| E | 107 | Prop mati sudah dihapus; sisa: aturan PML/PPL ditulis dua kali | Sedang | Kecil |

## Prompt sesi kode (ganti Sxx)
```
Ini sesi review Sxx. Baca KONTEKS_RINGKAS, REVIEW_PROGRES, dan paket kode terlampir.
Review HANYA paket ini, jangan ubah kode. Periksa berurutan:
1. Bug & kasus tepi  2. Hak akses di tiap route (siapa bisa baca/ubah data milik orang lain)
3. Performa & load data (query berulang, tanpa paging, data berlebih, fetch ganda)
4. UX & tampilan (loading, pesan gagal, konfirmasi, layar HP)
5. Kode mati/duplikat  6. Fitur yang layak di-upgrade
Maksimal 20 temuan, yang paling berdampak dulu. Jika perlu file di luar paket, sebutkan, jangan menebak.
Keluaran: baris tabel Temuan (kolom sama) + 1 baris status sesi, LALU file REVIEW_PROGRES.md lengkap
yang sudah diperbarui (ikuti bagian "Perintah wajib").
Kelompokkan tiap temuan (A-E) beserta risiko dan usaha memperbaikinya.
Bedakan yang pasti terbukti di kode dan yang masih dugaan.
```

## Prompt sesi perbaikan (setelah review, di chat terpisah)
```
Perbaiki temuan nomor [..] dari REVIEW_PROGRES. Lampiran: KONTEKS_RINGKAS, file ini, paket Sxx terbaru.
Tulis ulang hanya file yang berubah, dan jelaskan cara mengujinya.
Terakhir, serahkan REVIEW_PROGRES.md lengkap dengan status terbaru (ikuti bagian "Perintah wajib").
```

## Urutan
- **Tahap 0, persiapan:** commit/backup dulu (git). Pakai database atau kegiatan uji, bukan data asli.
- **Tahap 1, kode (S01-S27):** kerjakan berurutan. S01-S03 jadi dasar, lalu fitur.
  Temuan Kritis diperbaiki langsung, sisanya dikumpulkan.
- **Tahap 2, database (D1):** lampirkan semua file SQL + hasil Security & Performance Advisor Supabase.
  Cek indeks, constraint, RLS, backup.
- **Tahap 3, performa nyata (P1-P2):** ukur dulu, baru analisis. P1: Lighthouse (mode HP) untuk login, dashboard,
  detail kegiatan, petugas. P2: tab Network (waktu & ukuran tiap request) + log Vercel untuk halaman lambat.
- **Tahap 4, tampilan & kemudahan (U1-U4):** U1 Admin, U2 Ketua Tim/Operator, U3 Petugas (HP), U4 Pengawas/Viewer.
  Jalankan 3-5 tugas nyata per peran, catat jumlah klik dan titik bingung, lampirkan screenshot
  (samarkan nama, NIK, nomor HP, rekening). Kalau bisa, minta 1 pengguna asli mencoba tanpa dibantu.
- **Tahap 5, rangkuman (F1):** lampirkan file ini saja. Minta digabung, dibuang yang ganda, diurutkan per dampak vs usaha.

Jangan pernah melampirkan `.env*`, kunci service_role, atau token Google.

## Keputusan yang sudah dibuat (jangan diusulkan lagi)
- Data harus real-time, tanpa cache di sisi klien.
- Password awal tidak acak; perlindungan lewat pembatasan percobaan login.
- Notifikasi dalam aplikasi dilewati.
- Temuan 60 (nol di depan NKS/no urut saat tempel) tidak diperbaiki.
- Temuan 41, 51, dan 63 tidak diperbaiki.
- Temuan 102 bagian B (transaksi) diabaikan.
- Temuan 154: Kwitansi/DP Riil tetap boleh dicetak saat Diajukan. Temuan 160: tidak ada aturan urutan tanggal.

## Status sesi
| Sesi | Isi | Status | Tanggal |
|---|---|---|---|
| S00 | Pindai otomatis kode mati | Selesai | 2026-12-27 |
| S01 | Fondasi: login, sesi, hak akses | Selesai | 2026-12-27 |
| S02 | Kerangka tampilan & komponen bersama | Selesai | 2026-12-27 |
| S03 | Validasi & Excel (dipakai lintas fitur) | Selesai | 2026-12-27 |
| S04 | Dashboard | Selesai | 2026-12-27 |
| S05 | Daftar kegiatan & progres | Selesai | 2026-12-27 |
| S06 | Detail kegiatan & duplikasi | Selesai | 2026-12-27 |
| S07 | Penugasan & alokasi | Selesai | 2026-12-27 |
| S08 | Surat tugas | Selesai | 2026-12-27 |
| S09 | Perjadin: server | Selesai | 2026-12-27 |
| S10 | SPD, verifikasi & SPJ |Selesai | 2026-12-28 |
| S11 | Laporan petugas (mobile) | | |
| S12 | Dokumen, template & Google Drive | | |
| S13 | Daftar hadir, sesi, jenis pertemuan | | |
| S14 | Sampel: server & aturan | | |
| S15 | Sampel: layar desktop | | |
| S16 | Sampel: impor & foto | | |
| S17 | Layar petugas (mobile) | | |
| S18 | Layar pengawas (mobile) | | |
| S19 | Monitoring & grafik | | |
| S20 | Updating SLS | | |
| S21 | Penilaian & galeri | | |
| S22 | Translok & pulsa | | |
| S23 | Admin: pengguna | | |
| S24 | Mitra & impor mitra | | |
| S25 | Admin: template & instansi | | |
| S26 | Admin: anggaran, indikator, tarif | | |
| S27 | Admin: sub-SLS, audit, arsip | | |
| D1 | Database + Advisor Supabase | Selesai | 2026-12-27 |
| P1 | Performa: Lighthouse | | |
| P2 | Performa: Network & log | | |
| U1 | UX Admin | | |
| U2 | UX Ketua Tim/Operator | | |
| U3 | UX Petugas (HP) | | |
| U4 | UX Pengawas/Viewer | | |
| F1 | Rangkuman akhir | | |

## Temuan
Tingkat: Kritis (data bocor/rusak), Tinggi (fitur salah/sangat lambat), Sedang (mengganggu), Rendah (kerapian).

| No | Sesi | Tingkat | Jenis | File:baris | Masalah | Saran | Status |
|---|---|---|---|---|---|---|---|
| 1 | S00 | Rendah | Sampah | components/KonfirmasiDialog.tsx | Tidak diimpor file mana pun (8,8 KB); fungsinya tampaknya sudah ada di umpan-balik.tsx | Hapus, lalu jalankan build | Dipasang, uji belum dicatat |
| 2 | S00 | Rendah | Sampah | lib/auth.ts | `setSessionCookie`, `clearSessionCookie`, `PeranKegiatan` tidak dipakai | Terkonfirmasi di S01 (login/logout memasang cookie sendiri, opsi ditulis 3x); satukan atau hapus. Juga alias `supabase` di lib/supabase.ts | Dipasang, uji belum dicatat |
| 3 | S00 | Rendah | Sampah | lib/perjadin.ts | `labelJam`, `MAKS_NO_SPD` tidak dipakai (cek apakah batas No SPD seharusnya divalidasi) | Cek di S09 | Dipasang, uji belum dicatat |
| 4 | S00 | Rendah | Sampah | lib/validators.ts, lib/sampel-status.ts | `STATUS_KEGIATAN_SEMUA`, `NAMA_MODE_CADANGAN`, `StatusSampel` tidak dipakai | Cek di S14 (`StatusSampel`) | Dipasang, uji belum dicatat |
| 5 | S00 | Rendah | Sampah/dugaan bug | MonitoringTab, AlokasiForm, KegiatanDetailClient, MonitoringKegiatanClient, MonitoringUpdatingClient, PenilaianPanel, PenugasanPanel | Variabel tidak terpakai: `LegendaDonut`, `setWilayah`, `jenisId`, `input`, `INPUT`, `setKec`, `cariPengawas`. Setter/pencarian yang tidak dipakai bisa berarti ada filter yang belum tersambung | Cek di sesi masing-masing | Dipasang, uji belum dicatat |
| 6 | D1 | Tinggi | Bug | schema.sql (master_template_doc), api/admin/template | CHECK database hanya menerima 10 kode, aplikasi menerima kode baru; tambah kode baru akan gagal "kesalahan server" (bila database asli sama dengan file) | Jalankan p8-15 | Selesai diperbaiki |
| 7 | D1 | Sedang | Performa | database | Banyak foreign key tanpa indeks; 10 yang paling relevan ada di p8-15 (dampak kecil selama data masih sedikit) | Jalankan p8-15 | Selesai diperbaiki |
| 8 | D1 | Sedang | Keamanan | users, login_percobaan | Batas login tidak melindungi akun yang masih ber-password awal (tebakan pertama sudah benar) | Cek daftar akun must_change_password; nonaktifkan yang tidak dipakai | Belum |
| 9 | D1 | Sedang | Pemulihan | migrations | Urutan hanya tercatat di catatan; urutan abjad salah (p8-10 sebelum p8-2); schema.sql gagal jika diulang setelah p7-2; p5-3 jangan diulang setelah p8-1 | Simpan daftar urutan; uji restore | Belum |
| 10 | D1 | Rendah | Sampah | tabel nama_rapi, fungsi nama_proper/kapital_kata | Sisa sekali-jalan p8-6-nama-proper bila LANGKAH 2 belum dijalankan | Cek di Supabase, hapus setelah nama benar | Selesai (tidak ada lagi menurut Advisor) |
| 11 | D1 | Rendah | Sampah | public/*.svg (5 file) | Bawaan Next.js, tidak dirujuk kode | Hapus | Belum (folder public tidak ada di zip) |
| 12 | D1 | Rendah | Upgrade | public, src/app | Tidak ada manifest, jadi belum bisa dipasang sebagai aplikasi (PWA) | Tambah app/manifest.ts + ikon | Dipasang, uji belum dicatat |
| 13 | D1 | Rendah | Keamanan | fungsi naikkan_sesi_versi, login_coba | Security Advisor WARN: search_path tidak dikunci | Jalankan p8-15 (sudah termasuk) | Selesai diperbaiki |
| 14 | S01 | Tinggi | Keamanan | lib/auth.ts:152 | Batas login per ID+IP saja: satu IP bisa mencoba 123456 ke banyak NIP tanpa pernah terkunci | Tambah batas per IP khusus login gagal (mis. 30/15 menit, jangan 5 karena satu kantor bisa satu IP) | Dipasang, lolos uji lokal; cek setelah deploy belum dicatat |
| 15 | S01 | Sedang | Bug | middleware.ts:693, (main)/layout.tsx:22, trigger p8-11 | Ganti role tidak mencabut sesi. Bekas Viewer tetap ditolak menyimpan sampai logout (maks 90 hari); menu Admin juga memakai role lama | Trigger naikkan_sesi_versi juga saat role_global berubah (tetap sertakan set search_path) | Dipasang, lolos uji lokal; cek setelah deploy belum dicatat |
| 16 | S01 | Sedang | Keamanan | lib/auth.ts:180 | Hash tiruan 62 karakter sehingga bcrypt langsung selesai (0,2 ms vs 77 ms, sudah diuji): ID terdaftar bisa ditebak dari waktu respons | Ganti dengan hash bcrypt asli (60 karakter) | Dipasang, lolos uji lokal; cek setelah deploy belum dicatat |
| 17 | S01 | Sedang | Sampah | lib/auth.ts:285, lib/supabase.ts:7 | checkKegiatanAccess() tidak pernah dipanggil, padahal komentar menyebutnya penjaga akses | Hapus, arahkan komentar ke getKegiatanHak | Dipasang, lolos uji lokal; cek setelah deploy belum dicatat |
| 18 | S01 | Rendah | Performa | lib/auth.ts:107-124, 345, 357 | Baris users yang sama dibaca 2x per tulis, 3x di route admin | Pakai ulang hasil verifySession | Dipasang, lolos uji lokal; cek setelah deploy belum dicatat |
| 19 | S01 | Rendah | Keamanan | lib/auth.ts:115 | Bila query versi sesi gagal, sesi tetap diterima (termasuk yang sudah dicabut) | Tolak, atau terima hanya untuk GET | Dipasang, lolos uji lokal; cek setelah deploy belum dicatat |
| 20 | S01 | Rendah | UX | lib/auth.ts:256 | Reset password oleh Admin tidak membuka kunci login; pengguna masih terkunci s.d. 15 menit | Hapus login_percobaan akun itu saat reset | Dipasang, lolos uji lokal; cek setelah deploy belum dicatat |
| 21 | S01 | Rendah | Upgrade | lib/auth.ts:250 | Password baru boleh sama dengan NIP / ID Sobat | Tolak di validatePasswordBaru | Dipasang, lolos uji lokal; cek setelah deploy belum dicatat |
| 22 | S01 | Rendah | Upgrade | src/middleware.ts | Next 16 mengganti konvensi middleware menjadi proxy (nama lama deprecated) | Ganti ke proxy.ts, uji ulang redirect | Dipasang, lolos uji lokal; cek setelah deploy belum dicatat |
| 23 | S01 | Rendah | Performa | api/berkas/route.ts:382-384 | Dua panggilan Drive berurutan untuk tiap file (terasa di galeri; dugaan, ukur di P2) | Jalankan paralel; cek di S21 | Dipasang, lolos uji lokal; cek setelah deploy belum dicatat |
| 24 | S02 | Rendah | Bug | (mobile)/tampilan/page.tsx, proxy.ts | Terbukti: POST tampilan oleh Viewer ditolak 403 bila /tampilan dibuka manual | Untuk satu pilihan, langsung pindah | Dipasang, uji belum dicatat |
| 25 | S02 | Sedang | UX | (mobile)/tampilan/page.tsx | Gagal muat/POST tanpa tombol apa pun | Coba lagi + tautan | Dipasang, uji belum dicatat |
| 26 | S02 | Sedang | Keamanan | AppShell, MobileShell | Pindah ke /login walau logout gagal | Cek res.ok | Dipasang, uji belum dicatat |
| 27 | S02 | Rendah | Keamanan | (auth)/login/page.tsx | Data akun lama di memori: tidak terbukti (login muat penuh) | - | Ditutup |
| 28 | S02 | Sedang | Bug | MobileShell.tsx | Pengawas di /profil mendapat menu Pencacah | Tentukan mode dari pilihan | Dipasang, uji belum dicatat |
| 29 | S02 | Sedang | Bug | lib/uploadXhr.ts | Unggahan tanpa timeout | Batas diam;  tombol Batal belum ada | Dipasang, uji belum dicatat |
| 30 | S02 | Sedang | UX | ProfilForm.tsx | Galat parser berbahasa Inggris | Pesan sendiri | Dipasang, uji belum dicatat |
| 31 | S02 | Sedang | UX | ProfilForm.tsx | Wilayah gagal dimuat: harus muat ulang, isian hilang | Tombol coba lagi | Dipasang, uji belum dicatat |
| 32 | S02 | Sedang | Performa | AppShell.tsx | Peran diambil ulang lewat /api/petugas/tampilan | Kirim pilihan sebagai prop | Dipasang, uji belum dicatat |
| 33 | S02 | Sedang | Performa | usePulsa.ts, api/petugas/pulsa | Query berurutan tiap pindah halaman hanya untuk angka menu | Gabungkan permintaan, paralel | Dipasang, uji belum dicatat |
| 34 | S02 | Rendah | Performa | useRevisiSaya.ts | Fetch ganda bila dipakai dua tempat | Reset di tingkat modul | Dipasang, uji belum dicatat |
| 35 | S02 | Rendah | Performa | (main) & (mobile) layout | Cek peran dan mitra berurutan | Promise.all | Dipasang, uji belum dicatat |
| 36 | S02 | Rendah | Hak akses | lib/auth.ts | Aman: verifySession menolak akun nonaktif | - | Ditutup |
| 37 | S02 | Rendah | Bug | lib/tampilan.ts | Galat database dianggap tidak punya tugas (dampak: dugaan) | Bedakan galat dan kosong | Dipasang, uji belum dicatat |
| 38 | S02 | Sedang | Performa | api/kegiatan/[id]/dokumentasi-umum | Semua foto dikirim sekaligus | Paging server | Dipasang, uji belum dicatat |
| 39 | S02 | Rendah | UX | DokumentasiUmumPanel.tsx | Tombol Hapus tanpa status proses | Nonaktifkan saat proses | Dipasang, uji belum dicatat |
| 40 | S02 | Rendah | UX | DokumentasiUmumPanel.tsx | Contoh keterangan menimpa ketikan | Isi bila kosong | Dipasang, uji belum dicatat |
| 41 | S02 | Rendah | Bug | components/tombolKembali.ts | Dugaan: entri riwayat tersisa / dua lapisan tertutup | Uji di HP | Tidak diperbaiki (keputusan pemilik) |
| 42 | S02 | Rendah | UX | AppShell, MobileShell | Fokus tidak dikunci pada drawer/lembar Akun | dialog.showModal | Dipasang, uji belum dicatat |
| 43 | S02 | Rendah | UX | MenuAksi.tsx | Dugaan: menu terpotong di tabel | Uji | Belum (uji tampilan) |
| 44 | S02 | Rendah | UX | MenuAksi.tsx (klikBaris) | Dugaan: baris tidak bisa dibuka lewat keyboard | Tombol di kolom nama | Dipasang, uji belum dicatat |
| 45 | S02 | Rendah | Performa | PilihCari.tsx | Semua opsi dirender | Batasi hasil | Dipasang, uji belum dicatat |
| 46 | S02 | Rendah | Bug | lib/nama.ts | III jadi Iii, SE jadi Se | Daftar pengecualian, samakan dengan SQL | Dipasang, uji belum dicatat |
| 47 | S02 | Rendah | UX | globals.css | Label .ui-kartu dikunci ke tabel Laporan | Pakai data-label | Dipasang, uji belum dicatat |
| 48 | S02 | Rendah | UX | ProfilForm.tsx | Boyolali ditulis tetap | Ambil dari instansi | Dipasang, uji belum dicatat |
| 49 | S02 | Rendah | UX | lib/unduh-drive.ts | Gagal unduh tidak dilaporkan | Pesan gagal | Dipasang, uji belum dicatat |
| 50 | S02 | Rendah | Sampah | AppShell, ProfilForm | Cabang soon dan setPesan(null) tidak berguna | Hapus | Dipasang, uji belum dicatat |
| 51 | S02 | Rendah | Duplikat | AppShell, MobileShell, ProfilForm, tampilan | Ganti tampilan, tipe, Spinner, Icon, bulan berulang | Satu sumber | Tidak diperbaiki (keputusan pemilik) |
| 52 | S02 | Rendah | Sampah | lib/tampilan.ts | Komentar masih menyebut middleware.ts (pilihTampilanDefault dipakai) | Perbarui komentar | Dipasang, uji belum dicatat |
| 53 | S02 | Sedang | Bug | (mobile)/layout.tsx | Database gangguan: putaran redirect (dari alur kode) | Halaman coba lagi | Dipasang, uji belum dicatat |
| 54 | S03 | Tinggi | Bug | lib/excel.ts, api/admin/users/import | Impor perbarui menimpa data lama dengan - | Abaikan nilai kosong | Dipasang, uji belum dicatat |
| 55 | S03 | Sedang | Bug | lib/excel.ts | Kolom opsional salah tulis diabaikan diam-diam | Tolak | Dipasang, uji belum dicatat |
| 56 | S03 | Sedang | Bug | api/kegiatan/[id]/sampel/import | Mode GANTI bisa terhapus sebagian | Satu transaksi (p8-19) | Dipasang, uji belum dicatat |
| 57 | S03 | Sedang | Bug | lib/validators.ts | Pencarian nama berapostrof gagal | Pertahankan apostrof | Dipasang, uji belum dicatat |
| 58 | S03 | Sedang | Keamanan | api/mitra/unduh | Unduhan data pribadi tidak dicatat | catatAudit | Dipasang, uji belum dicatat |
| 59 | S03 | Rendah | Bug | api/admin/users/import | Impor tanpa batas panjang | Samakan dengan form | Dipasang, uji belum dicatat |
| 60 | S03 | Rendah | Bug | lib/excel.ts | NKS/no urut berupa angka kehilangan nol di depan, bisa jadi sampel ganda | Tidak diperbaiki (keputusan pemilik) | Tidak diperbaiki |
| 61 | S03 | Rendah | UX | lib/excel.ts | Baris kosong berformat dihitung | Hitung baris berisi | Dipasang, uji belum dicatat |
| 62 | S03 | Rendah | Performa | lib/excel.ts | Seluruh file dibaca ke memori | sheetRows | Dipasang, uji belum dicatat |
| 63 | S03 | Rendah | Bug | api/admin/sub-sls/import | Simpan bertahap tanpa transaksi | Fungsi database | Diabaikan (keputusan pemilik) |
| 64 | S03 | Rendah | Keamanan | lib/validators.ts, 5 route unggah | Jenis file dari ekstensi saja | Cek byte awal | Dipasang, uji belum dicatat |
| 65 | S03 | Rendah | Performa | api/mitra/unduh | Membaca semua mitra_profil | Hanya hasil filter | Dipasang, uji belum dicatat |
| 66 | S03 | Rendah | Duplikat | lib/validators.ts | Validasi tanggal ditulis ulang | tanggalValid | Dipasang, uji belum dicatat |
| 67 | S03 | Rendah | Sampah | lib/excel.ts | Komentar xlsx 0.18.x usang | Perbarui | Dipasang, uji belum dicatat |
| 68 | S04 | Sedang | Bug | dashboard/DashboardClient.tsx | panggil() tidak menangkap galat jaringan | - | Dipasang, uji belum dicatat |
| 69 | S04 | Sedang | Bug | dashboard/DashboardClient.tsx | Respons lama menimpa daftar baru | - | Dipasang, uji belum dicatat |
| 70 | S04 | Sedang | Bug | dashboard/DashboardClient.tsx | Pulsa tanpa penerima (server sudah menolak; kini dicek di klien) | - | Dipasang, uji belum dicatat |
| 71 | S04 | Sedang | UX | dashboard/DashboardClient.tsx | Galat form tidak terlihat | - | Dipasang, uji belum dicatat |
| 72 | S04 | Sedang | UX | dashboard/DashboardClient.tsx | Opsi gagal tanpa coba lagi | - | Dipasang, uji belum dicatat |
| 73 | S04 | Sedang | Bug | dashboard/DashboardClient.tsx | Modal duplikasi: daftar tidak segar, tanggal setengah jadi | - | Dipasang, uji belum dicatat |
| 74 | S04 | Sedang | Bug | dashboard/DashboardClient.tsx | Halaman kosong setelah hapus/arsip | - | Dipasang, uji belum dicatat |
| 75 | S04 | Rendah | Bug | dashboard/DashboardClient.tsx | Ringkasan nilai menyesatkan/usang | - | Dipasang, uji belum dicatat |
| 76 | S04 | Rendah | Upgrade | dashboard/DashboardClient.tsx | Simpan hanya di langkah terakhir | - | Dipasang, uji belum dicatat |
| 77 | S04 | Rendah | Sampah | dashboard/DashboardClient.tsx | setPesan kosong, komentar salah | - | Dipasang, uji belum dicatat |
| 78 | S05 | Sedang | Bug | lib/progres-data.ts:196-198, lib/progres.ts:286 | Terbukti: pengawas ASN ditambahkan sebagai baris tugas tiruan, satu untuk tiap binaannya. Akibatnya angka "N penugasan" di tahap 2 membengkak (30 petugas berpengawas ASN tampil 60). | Kirim daftar ID ASN terpisah, jangan digabung ke tugas. | Selesai diperbaiki |
| 79 | S05 | Sedang | Bug | lib/progres.ts:346-352 | Terbukti: bila semua petugas ASN (tidak dinilai), target "Dinilai Ketua Tim" menjadi 0. Tahap 5 tidak pernah bisa lengkap dan muncul catatan keliru "Belum ada penugasan". | Jangan buat item ini bila ada penugasan tetapi tidak ada yang perlu dinilai. | Selesai diperbaiki |
| 80 | S05 | Sedang | Bug | (main)/kegiatan/KegiatanProgresClient.tsx:92-124 | Terbukti: respons lama bisa menimpa yang baru saat mencari, ganti tab, atau ganti halaman (sejenis temuan 69). Progres halaman lama juga bisa menimpa, sehingga kartu baru terus berkedip. | Pakai nomor urut permintaan atau AbortController, untuk daftar dan progres. | Selesai diperbaiki |
| 81 | S05 | Sedang | UX | KegiatanProgresClient.tsx:50-61, 269-271 | Terbukti: galat jaringan tidak ditangkap, sehingga kerangka muat berputar terus tanpa pesan (sejenis temuan 68). Bila progres gagal, kotak tahap tetap berkedip. Galat daftar tidak punya tombol coba lagi. | try/catch di panggil, tombol "Coba lagi", dan hentikan animasi saat gagal. | Selesai diperbaiki |
| 82 | S05 | Sedang | Bug | lib/progres.ts:156-179, lib/progres-data.ts | Terbukti: ada_translok tidak ikut dihitung, padahal hitungMenunggu memakainya; ada_pelatihan hanya dipakai untuk sesi. Dugaan: kegiatan tanpa translok atau pelatihan tetap ditagih dan tidak bisa 100%. | Lewati item terkait bila penandanya false. Uji dengan satu kegiatan tanpa translok. | Selesai diperbaiki |
| 83 | S05 | Sedang | Keamanan | api/kegiatan/opsi/route.ts:10-42 | Terbukti: semua akun yang login, termasuk Petugas/mitra, bisa mengambil daftar seluruh pengguna aktif (nama, jabatan, status) dan daftar anggaran. | Batasi ke Admin, Ketua Tim, dan Operator. Cek dulu layar pemakai route ini. | Selesai diperbaiki |
| 84 | S05 | Sedang | Performa | api/kegiatan/progres/route.ts:51-54, lib/progres-data.ts:147-182 | Terbukti: getKegiatanHak dipanggil per kegiatan (sampai 20), dan query ASN, sesi, peran, serta foto berjalan berurutan. Dugaan: ini membuat /kegiatan lambat. | Cek hak secara massal dan paralelkan query. Ukur di P2. | Selesai diperbaiki |
| 85 | S05 | Rendah | Upgrade | KegiatanProgresClient.tsx:64-67 | Terbukti: tab, pencarian, dan halaman tidak tersimpan di URL, jadi hilang saat kembali dari detail. Arsip tidak punya pilihan tahun walau API mendukung. | Simpan di query URL dan tambah pilihan tahun. | Selesai diperbaiki |
| 86 | S05 | Rendah | Bug | lib/progres-data.ts:177, api/kegiatan/route.ts:84-94 | Terbukti: query foto tanpa paging, dan galat query peran/tugas dianggap data kosong. Dugaan: bila foto lebih dari 1.000 baris per 100 sampel, sebagian dianggap belum ada. | Pakai ambilSemua dan teruskan galatnya. | Selesai diperbaiki |
| 87 | S05 | Rendah | Sampah/Duplikat | lib/progres.ts:60-75, KegiatanProgresClient.tsx:342-344, api/kegiatan/nilai/route.ts:59-62 | Terbukti: semua MODUL_TERSEDIA bernilai true, jadi cabang "Menyusul" mati. Komponen pembungkus tidak berguna. Tahun aktif dibaca dengan cara berbeda; rekap nilai bisa kosong bila tahun belum diatur. | Hapus cabang mati dan pembungkus, pakai ambilTahunAktif(). | Selesai diperbaiki |
| 88 | S06 | Sedang | Bug | api/kegiatan/[id]/duplikasi/route.ts:154-175, 217-240 | Terbukti: enam kolom pulsa_* tidak ikut disalin, jadi pengaturan pulsa hilang di kegiatan hasil duplikasi tanpa peringatan. | Sertakan di validasi dan insert. | Selesai diperbaiki |
| 89 | S06 | Sedang | Bug | api/kegiatan/[id]/route.ts:32-44, 146-179 | Terbukti: galat saat membaca dasar surat dan Operator diabaikan. Bila query gagal, simpan bisa menimpa dasar surat, mode cadangan, dan ada_* dengan nilai bawaan, serta melewati pengecekan isiTahap. | Pakai h.kegiatan (sudah select *), dan lempar galat query Operator. | Selesai diperbaiki |
| 90 | S06 | Sedang | UX | [id]/KegiatanDetailClient.tsx:64-75, 396-413 | Terbukti: adaPelatihan tidak diterima layar detail, sehingga kegiatan tanpa pelatihan tetap menampilkan sesi pelatihan. Sejak perbaikan S05, tahap 1 juga tampil "✓ Lengkap". | Kirim adaPelatihan, lalu perlakukan seperti adaTranslok. | Selesai diperbaiki |
| 91 | S06 | Sedang | Bug | api/kegiatan/[id]/route.ts:350-392 | Terbukti: peran dihapus sebelum kegiatan, dan sesi tidak ada di daftar data turunan. Dugaan: bila penghapusan ditolak foreign key, Operator sudah telanjur hilang; bila cascade, sesi ikut terhapus diam-diam. | Tambahkan sesi ke daftar turunan. Cek foreign key di database. | Selesai diperbaiki |
| 92 | S06 | Sedang | Keamanan | api/kegiatan/[id]/route.ts:77-117 | Terbukti: API tidak memakai bolehKegiatanDesktop, sehingga Petugas yang terlibat bisa mengambil semua kolom kegiatan (termasuk folder_drive_id) dan nama Operator. | Cek pemakai route, lalu batasi kolom menurut peran. | Selesai diperbaiki |
| 93 | S06 | Sedang | Performa | [id]/KegiatanDetailClient.tsx:242-246, 456-481 | Terbukti: semua bagian dalam satu tahap dipasang sekaligus walau tersembunyi. Dugaan: tiap panel langsung mengambil data (tahap 4 bisa 6 bagian). | Pasang bagian saat pertama kali dibuka, lalu biarkan terpasang. | Selesai diperbaiki |
| 94 | S06 | Sedang | UX | [id]/page.tsx:83-85 | Terbukti: "← Kembali" selalu ke /dashboard, juga bila datang dari /kegiatan. Posisi daftar (temuan 85) hanya bertahan lewat tombol kembali browser. | Kembali lewat riwayat, dengan /kegiatan sebagai cadangan. | Selesai diperbaiki |
| 95 | S06 | Rendah | UX | [id]/KegiatanDetailClient.tsx:394-395 | Terbukti: pindah tahap melepas seluruh panel, jadi isian yang belum disimpan hilang. Dugaan: unggahan yang sedang berjalan tidak lagi terlihat progresnya. | Peringatkan sebelum pindah, atau pertahankan tahap yang sudah dibuka. | Selesai diperbaiki |
| 96 | S06 | Rendah | Upgrade | api/kegiatan/[id]/route.ts:302-346 | Terbukti: route ini hanya bisa mengarsipkan, tidak bisa membatalkan arsip. | Tambah aksi batal arsip khusus Admin. | Selesai diperbaiki |
| 97 | S06 | Rendah | Bug | api/kegiatan/[id]/duplikasi/route.ts:355 | Terbukti: catatan audit duplikasi mengisi entitasId dengan null. | Isi dengan ID kegiatan baru. | Selesai diperbaiki |
| 98 | S07 | Tinggi | Bug | api/kegiatan/[id]/penugasan/route.ts (PUT) | Terbukti: status Pencacah bisa diubah ke Pengawas/Supervisi walau sudah punya sampel atau laporan perjadin (DELETE memeriksanya, PUT tidak). Dugaan: data itu jadi yatim di layar petugas/pengawas. | Tolak ganti status bila ada data turunan. | Selesai diperbaiki |
| 99 | S07 | Sedang | Hak akses | penugasan/route.ts:297 (GET) | Terbukti: "Viewer" diizinkan saat salin pasangan, tetapi tidak masuk lihatSemua. Terbukti (lib/auth.ts:495): peranSaya Viewer hanya "Viewer", jadi ia tidak melihat penugasan orang lain. | Masukkan Viewer ke lihatSemua, tetap tanpa bisaUbah. | Selesai diperbaiki |
| 100 | S07 | Sedang | Bug | penugasan/route.ts:513-517 (PUT) | Terbukti: pengawas atau kecamatan lama yang sudah nonaktif membuat penugasan tidak bisa diubah, walau kolom itu tidak diganti. | Periksa hanya bila nilainya berubah. | Selesai diperbaiki |
| 101 | S07 | Sedang | Performa | penugasan/route.ts:76, 297-360; PenugasanPanel muat() | Terbukti: tiap muat dan sesudah tiap simpan mengirim semua pengguna aktif, domisili, dan semua desa; query berurutan, domisili per 100. Dugaan: terasa lambat (Vercel AS, Supabase Irlandia). | Promise.all; ambil opsi hanya saat form dibuka. | Selesai diperbaiki |
| 102 | S07 | Sedang | Bug/Upgrade | penugasan/route.ts (alokasi, PUT, PATCH) | Terbukti: simpan bertahap tanpa transaksi, bisa tersimpan sebagian. Dugaan: dua pengguna bersamaan membuat penugasan ganda (schema.sql dan migrations tidak punya unique kegiatan_id+user_id). | Fungsi database (RPC) + indeks unik setelah data ganda dibersihkan. | Dipasang (A: p8-20 + pesan 23505), uji belum dicatat; B (transaksi) tidak diperbaiki |
| 103 | S07 | Sedang | UX | PenugasanPanel.tsx (centang "Semua") | Terbukti: "Semua" ikut mencentang PML/Supervisor sehingga Terapkan mati; filter pencarian juga diabaikan. | Centang hanya Pencacah yang tampil. | Selesai diperbaiki |
| 104 | S07 | Sedang | UX | PenugasanPanel.tsx:225 (Tambah) | Terbukti: daftar dipotong 150 tanpa keterangan; karena ASN di urutan atas, sebagian Mitra hanya muncul lewat pencarian. | Tampilkan "n lainnya, ketik untuk mempersempit". | Selesai diperbaiki |
| 105 | S07 | Sedang | Bug/UX | AlokasiForm.tsx, penugasan/route.ts:260-266 | Terbukti: Pencacah tanpa PML yang dipilih hanya diisi pengawasnya; isian tanggal, uraian, dan maks. perjadin diabaikan tanpa pemberitahuan. | Beri label "hanya pasang PML" dan hitung terpisah. | Selesai diperbaiki |
| 106 | S07 | Rendah | UX | penugasan/route.ts (PATCH) | Terbukti: pindah PML massal tidak memberi peringatan surat tugas sudah dibuat (PUT dan alokasi memberi). | Kirim peringatan yang sama. | Selesai diperbaiki |
| 107 | S07 | Rendah | Sampah/Duplikat | AlokasiForm.tsx:23, 47; PenugasanPanel | Terbukti: prop kecamatan/desa tidak dipakai, wilayah selalu kosong; aturan PML/PPL dan daftar centang petugas ditulis dua kali. | Hapus prop; satukan aturan dan daftar. | Sebagian, uji belum dicatat |
| 108 | S08 | Tinggi | Bug | api/kegiatan/[id]/surat-tugas/route.ts:104, 279 | Terbukti: centang "Gabungkan" pada status yang anggotanya hanya ASN atau hanya Mitra: surat tersimpan tetapi jenisnya terbaca ASN/Mitra, bukan SEMUA. Layar gabung menampilkan "Belum dibuat", kelompok terkunci (konflik), dan tidak bisa dibuat ulang. | Tentukan gabung/pisah dari data surat (bukan komposisi anggota), atau anggap satu jenis cocok dengan mode gabung. | Dipasang, uji belum dicatat |
| 109 | S08 | Sedang | Bug | api/kegiatan/[id]/surat-tugas/route.ts:738 | Terbukti: saat Lampiran dibuat ulang, orang yang sudah pindah status tetap menunjuk st_id itu walau namanya hilang dari dokumen baru. Layar petugas dan SPD memakai surat yang tidak memuat dirinya. | Kosongkan st_id penugasan yang bukan anggota lagi. | Dipasang, uji belum dicatat |
| 110 | S08 | Sedang | Bug | api/kegiatan/[id]/surat-tugas/route.ts:279, 628 | Terbukti: surat yang tidak lagi punya anggota tertaut (mis. semua pindah status lalu dibuatkan surat baru) tidak tampil di mana pun, tidak bisa dihapus, dan nomornya tetap dianggap terpakai. | Tampilkan daftar "surat tanpa anggota" dengan tombol Hapus. | Dipasang, uji belum dicatat |
| 111 | S08 | Sedang | Bug | SuratTugasPanel.tsx:279; api/kegiatan/[id]/surat-tugas/route.ts:411 | Terbukti: membuat ulang lebih dari 5 surat dengan nomor digeser (mis. mulai dari 2) ditolak, karena nomor baru batch 1 masih dipegang surat lama di batch 2. | Cek seluruh nomor sekali di awal dengan daftar semua surat yang akan diganti. | Dipasang, uji belum dicatat |
| 112 | S08 | Sedang | Hak akses | api/kegiatan/[id]/surat-tugas/route.ts:220 | Terbukti: Viewer tidak masuk PERAN_LIHAT_SEMUA (peranSaya hanya "Viewer"), sehingga panel kosong/hilang (sejenis temuan 99). | Tambahkan akses lihat untuk Viewer, tetap tanpa bisaUbah. | Dipasang, uji belum dicatat |
| 113 | S08 | Sedang | Bug | KegiatanDetailClient.tsx:491; CetakPanel.tsx | Terbukti: CetakPanel hanya memuat saat dipasang dan tidak diberi key versi, jadi sesudah verifikasi (atau surat tugas berubah) daftarnya basi sampai halaman dimuat ulang. | Muat ulang saat versiVerifikasi/versiSt berubah. | Dipasang, uji belum dicatat |
| 114 | S08 | Sedang | UX | SuratTugasPanel.tsx:491 | Terbukti: "Pilih semua" mengabaikan kolom Cari, sehingga petugas tersembunyi ikut dibuat ulang (sejenis temuan 103). | Pakai daftar yang terlihat. | Dipasang, uji belum dicatat |
| 115 | S08 | Sedang | UX | SuratTugasPanel.tsx:279 | Terbukti: konfirmasi buat ulang hanya menyebut file lama, tidak memperingatkan SPD/SPJ yang sudah dicetak dengan nomor lama (dialog hapus menyebutnya). | Samakan peringatan. | Dipasang, uji belum dicatat |
| 116 | S08 | Sedang | UX | SuratTugasPanel.tsx:154 | Terbukti: gagal muat (juga sesudah berhasil membuat) mengganti seluruh panel dengan pesan, tanpa tombol coba lagi; hasil dan isian tidak terlihat. | Pertahankan data lama, tambah "Coba lagi". | Dipasang, uji belum dicatat |
| 117 | S08 | Rendah | UX | SuratTugasPanel.tsx:279; api/kegiatan/[id]/surat-tugas/route.ts | Terbukti: Dasar Surat Tugas yang belum lengkap baru diberitahukan (409) sesudah tombol diklik. | GET kirim dasar_lengkap; tampilkan peringatan dan matikan tombol. | Dipasang, uji belum dicatat |
| 118 | S08 | Rendah | UX | SuratTugasPanel.tsx:673 | Terbukti: pesan galat dan daftar gagal berada di bawah tombol lengket. Dugaan: pada daftar panjang tidak terlihat. | Tampilkan di dalam bilah tombol atau gulir otomatis. | Dipasang, uji belum dicatat |
| 119 | S08 | Rendah | Bug | SuratTugasPanel.tsx:128 | Terbukti: isian nomor hanya diisi bila belum ada; bila pengguna lain mengganti nomor, layar tetap memegang nomor lama dan buat ulang menimpanya. | Perbarui isian yang belum disunting pengguna. | Dipasang, uji belum dicatat |
| 120 | S08 | Rendah | UX | SuratTugasPanel.tsx:279 | Terbukti: tidak ada peringatan bila tab ditutup/dimuat ulang saat proses bertahap berjalan. | Pasang beforeunload selama proses. | Dipasang, uji belum dicatat |
| 121 | S08 | Rendah | UX | SuratTugasSaya.tsx; CetakPanel.tsx | Terbukti: pesan gagal muat tanpa tombol coba lagi. | Tambah "Coba lagi". | Dipasang, uji belum dicatat |
| 122 | S08 | Rendah | Bug | CetakPanel.tsx | Terbukti: dikelompokkan menurut nama, sehingga dua petugas bernama sama tergabung. | Kirim user_id dari API spj dan kelompokkan dengannya (cek S10). | Dipasang, uji belum dicatat |
| 123 | S08 | Rendah | Performa | api/kegiatan/[id]/surat-tugas/route.ts:215, 322 | Terbukti: GET berurutan, baris kegiatan dibaca dua kali (sudah ada di akses.kegiatan), template dibaca satu per satu. Dugaan: terasa lambat. | Promise.all dan pakai akses.kegiatan. | Dipasang, uji belum dicatat |
| 124 | S08 | Rendah | Performa | SuratTugasPanel.tsx:188 | Terbukti: ganti tab Per orang/Lampiran memuat ulang seluruh data dari server, termasuk semua ASN. | Cukup setel ulang centang. | Dipasang, uji belum dicatat |
| 125 | S08 | Sedang | Bug | api/kegiatan/[id]/surat-tugas/route.ts:415 | Dugaan: tanpa kunci/indeks unik, dua operator atau dua tab dapat membuat surat ganda untuk orang/kelompok sama atau nomor sama; satu surat menjadi tanpa anggota. | Cek data ganda, lalu indeks unik (kegiatan_id, lower(no_surat)) dan kunci proses. | Dipasang, uji belum dicatat |
| 126 | S08 | Sedang | Bug | api/kegiatan/[id]/surat-tugas/route.ts:463, 738 | Terbukti: simpan surat dan tautan penugasan adalah langkah terpisah. Dugaan: bila fungsi berhenti di tengah, tersisa surat tanpa anggota dan file yatim di Drive. | Fungsi database (RPC). | Dipasang, uji belum dicatat |
| 127 | S08 | Tinggi | Performa | api/kegiatan/[id]/surat-tugas/route.ts:554; SuratTugasPanel.tsx:320 | Terbukti: Lampiran mengirim sampai 6 dokumen dalam satu permintaan (tidak dipecah), batas 60 detik. Dugaan: bisa habis waktu; hasil hilang dan tersisa file sementara. | Ukur lamanya; bila perlu kirim satu kelompok per permintaan. | Dipasang (satu kelompok per permintaan), durasi belum diukur |
| 128 | S08 | Sedang | Performa | api/kegiatan/[id]/surat-tugas/route.ts:463 | Terbukti: per orang: 5 dokumen dibuat berurutan per permintaan. Dugaan: mendekati 60 detik. | Ukur di P2; turunkan MAKS_ST_SEKALI bila perlu. | Dipasang (maks 3 per permintaan), durasi belum diukur |
| 129 | S08 | Rendah | Bug | api/kegiatan/[id]/surat-tugas/route.ts:415 | Terbukti: keunikan nomor hanya diperiksa dalam satu kegiatan. Dugaan: aturan kantor mengharuskan unik lintas kegiatan. | Konfirmasi aturan; bila ya, beri peringatan. | Dipasang (peringatan saja), aturan belum dikonfirmasi |
| 130 | S08 | Rendah | Bug | api/kegiatan/[id]/surat-tugas/route.ts (defaultPejabat) | Terbukti: pilihan pejabat hanya ASN aktif, tetapi server tidak memeriksa ASN. Dugaan: default non-ASN/nonaktif tampil kosong di form; galat baca default diabaikan. | Samakan syarat dan teruskan galat. | Dipasang, uji belum dicatat |
| 131 | S08 | Rendah | Upgrade | SuratTugasPanel.tsx | Terbukti: tanggal surat tidak dibandingkan dengan tanggal mulai tugas. | Peringatan lunak bila tanggal surat sesudahnya; konfirmasi aturan. | Dipasang, uji belum dicatat |
| 132 | S08 | Rendah | Upgrade | api/kegiatan/[id]/surat-tugas/route.ts:542; DELETE | Terbukti: audit tidak mencatat nomor/st_id yang terbit; audit hapus tidak menyebut nomor. | Masukkan ke metadata. | Dipasang, uji belum dicatat |
| 133 | S08 | Rendah | Upgrade | lib/progres.ts:269 | Terbukti: progres "Surat tugas dibuat" lengkap walau baru satu surat. | Hitung petugas bersurat dari total (cek S19). | Dipasang, uji belum dicatat |
| 134 | S08 | Rendah | Upgrade | SuratTugasPanel.tsx | Terbukti: menghapus satu orang dari lampiran harus menghapus seluruh surat; {n} tidak bisa diberi nol di depan dan hanya diganti sekali. | Dukung {nnn} dan ganti semua {n}. | Dipasang, uji belum dicatat |
| 135 | S08 | Rendah | UX | SuratTugasPanel.tsx | Terbukti: centang dan isian nomor Lampiran tanpa aria-label, centang kecil; nama anggota hanya 4, sisanya lewat title (tidak ada di HP). | Label, h-5 w-5, dan daftar yang bisa dibuka. | Dipasang, uji belum dicatat |
| 136 | S08 | Rendah | Duplikat | api/kegiatan/[id]/surat-tugas/route.ts | Terbukti: alur per orang dan Lampiran (pejabat, folder, wilayah, simpan, bersih-bersih) ditulis dua kali. | Satukan bertahap. | Dipasang, uji belum dicatat |
| 137 | S08 | Rendah | Sampah | api/kegiatan/[id]/surat-tugas/route.ts:48; SuratTugasPanel.tsx | Terbukti: KOLOM_TUGAS hanya dipakai Lampiran (dua tempat lain menulis ulang); variabel "gabung" di selesai/buat menutupi state "gabung". | Pakai konstanta; ganti nama variabel. | Dipasang, uji belum dicatat |
| 138 | S08 | Rendah | Performa | api/petugas/surat-tugas/route.ts | Terbukti: akun dibaca lagi sesudah requireSession dan semua surat diambil sebelum disaring 3 bulan. | Saring di query. | Dipasang, uji belum dicatat |
| 139 | S09 | Tinggi | Bug | api/kegiatan/[id]/perjadin/route.ts:213, 232 | Terbukti: daftar dipotong .limit(500) tanpa pemberitahuan; butir dibaca per 100 laporan tanpa paging, sehingga lewat 1.000 baris terpotong. Dugaan: kegiatan besar kehilangan laporan lama di verifikasi/SPD dan butir tidak lengkap. | Pakai ambilSemua untuk laporan dan butir. | Selesai, lancar (konfirmasi pemilik) |
| 140 | S09 | Sedang | Bug | api/kegiatan/[id]/perjadin/route.ts:444; lib/perjadin-akses.ts | Terbukti: galat query diabaikan (cek kuota, penugasan saya, tarif, desa, bentrok). Bila gagal, kuota dianggap kosong atau muncul pesan keliru ("tidak punya penugasan", "tarif belum ada"). | Teruskan galat sebagai 500; jangan anggap data kosong. | Selesai, lancar (konfirmasi pemilik) |
| 141 | S09 | Tinggi | Bug | api/kegiatan/[id]/perjadin/route.ts:124 | Terbukti: tarif dipilih menurut hari ini, bukan tanggal berangkat; setiap simpan ulang (termasuk revisi) menghitung ulang. Dugaan: biaya berubah bila tarif berganti sesudah perjalanan. | Konfirmasi aturan; bila perlu pakai tgl_berangkat sebagai acuan tarif. | Selesai, lancar (konfirmasi pemilik) |
| 142 | S09 | Sedang | Bug | api/kegiatan/[id]/perjadin/route.ts:428, 509 | Terbukti: tanggal perjalanan tidak dibandingkan dengan masa tugas penugasan atau hari ini, jadi bisa diajukan untuk tanggal di luar tugas atau masa depan. | Konfirmasi aturan; lalu tolak atau beri peringatan. | Selesai, lancar (konfirmasi pemilik) |
| 143 | S09 | Sedang | Hak akses | lib/perjadin-akses.ts:73 | Terbukti: pengelola mensyaratkan bisaUbah, yang selalu false pada kegiatan arsip; Admin/Ketua Tim tidak lagi melihat tarif dan total di arsip. | Pisahkan hak lihat nominal dari hak ubah (Viewer tetap tidak). | Selesai, lancar (konfirmasi pemilik) |
| 144 | S09 | Sedang | Bug | api/kegiatan/[id]/perjadin/route.ts:591 | Terbukti: nomor SPD disimpan satu per satu, sehingga gagal di tengah menyisakan sebagian. Dugaan: di mode pola (bukan seragam), dua pengelola bersamaan bisa memberi nomor sama. Nomor sama di mode seragam memang fitur. | Fungsi database seperti p8-21 (antre per kegiatan). | Selesai, lancar (konfirmasi pemilik) |
| 145 | S09 | Sedang | Bug | api/kegiatan/[id]/perjadin/route.ts:560 | Terbukti: PUT menghapus lalu menyisip butir, dan tukar tanggal terpakai, tanpa transaksi. Bila sisip gagal, butir lama hilang. | Fungsi database untuk simpan laporan + butir + tanggal. | Selesai, lancar (konfirmasi pemilik) |
| 146 | S09 | Rendah | UX | lib/perjadin.ts:129 | Terbukti: pesan tutup sisa menyuruh "ajukan atau hapus" laporan Draf/Revisi, padahal pemilik tidak boleh menghapus laporan Revisi. | Sebut "ajukan ulang" untuk Revisi. | Selesai, lancar (konfirmasi pemilik) |
| 147 | S09 | Rendah | Performa | api/kegiatan/[id]/perjadin/route.ts:213, 365 | Terbukti: GET berurutan, rekap membaca ulang semua laporan, dan opsi form (desa, tarif, tanggal) dikirim di setiap muat. Dugaan: terasa lambat; ukur di P2. | Paralelkan; pakai ulang data; opsi hanya saat form dibuka (cek pemakai di S10/S11). | Sebagian (server diparalelkan; opsi form masih dikirim tiap muat) |
| 148 | S09 | Rendah | Sampah/Upgrade | api/kegiatan/[id]/perjadin/route.ts:65; perjadin/foto/route.ts; lib/perjadin-akses.ts | Terbukti: ada sisa kode (hariIniWibIso, void req, cast hakX, URL foto ditulis dua kali); galat Drive foto tidak dicatat ke log; audit hapus tidak memuat nomor SPD. | Rapikan, tambah console.error dan metadata no_spd. | Selesai, lancar (konfirmasi pemilik) |
| 149 | S10 | Tinggi | Bug | SpdPanel.tsx (cetak); api/kegiatan/[id]/spj/route.ts | Terbukti: bila semua dokumen dalam satu paket gagal, server membalas ok:false tanpa error, lalu panel membuang daftar gagal dan hanya menulis "Gagal mencetak ...". Alasan (mis. PPK belum diatur) hilang. | Tampilkan json.gagal walau ok:false. | Dipasang, uji belum dicatat |
| 150 | S10 | Tinggi | Bug | api/kegiatan/[id]/spj/route.ts (POST) | Terbukti: galat query butir, foto, surat tugas, pejabat, anggaran, dan wilayah diabaikan. Dugaan: saat database gangguan, dokumen tercetak tanpa foto/isian dan menggantikan file lama yang benar. | Teruskan galat sebagai 500 sebelum membuat dokumen. | Dipasang, uji belum dicatat |
| 151 | S10 | Tinggi | Bug | SpdPanel.tsx | Terbukti: penanda "usang" dari server tidak dipakai; tautan "Terakhir" dan "Unduh semua" memuat dokumen lama, termasuk laporan berstatus Revisi. | Tandai dokumen usang dan keluarkan dari unduh semua. | Dipasang, uji belum dicatat |
| 152 | S10 | Sedang | Bug | api/kegiatan/[id]/spj/route.ts (usang) | Terbukti: usang hanya dibandingkan dengan laporan.updated_at; surat tugas yang dibuat ulang (nomor baru) tidak membuat SPD belakang/pernyataan ditandai usang. | Bandingkan juga waktu surat tugas (cek kolom waktunya). | Dipasang (perlu p8-23), uji belum dicatat |
| 153 | S10 | Sedang | Hak akses | api/kegiatan/[id]/spj/route.ts (cakupan, kirimPdf) | Terbukti: di kegiatan arsip bisaUbah=false, sehingga Admin/Ketua Tim tidak mendapat tautan Kwitansi/DP Riil (tidak konsisten dengan perbaikan 143), dan pratinjau PDF ditolak untuk semua walau tautan Drive tetap diberikan. | Pakai hak lihat nominal terpisah dari hak cetak; izinkan pratinjau arsip. | Dipasang, uji belum dicatat |
| 154 | S10 | Sedang | Bug | lib/spj.ts (STATUS_BOLEH_CETAK) | Terbukti: Kwitansi dan DP Riil boleh dicetak saat laporan masih DIAJUKAN, sebelum diverifikasi (keputusan lama dibuat saat verifikasi belum ada). | Konfirmasi aturan; bila perlu dokumen uang mensyaratkan DISETUJUI. | Tidak diperbaiki (keputusan pemilik: tidak usah) |
| 155 | S10 | Sedang | Bug | SpdPanel.tsx (simpan, key di KegiatanDetailClient:485) | Terbukti: isian nomor yang belum tersimpan ditimpa data server saat penyimpanan bertahap gagal di tengah, dan hilang saat panel dipasang ulang sesudah verifikasi di tab yang sama. | Pertahankan isian yang disunting; segarkan tanpa mengganti key. | Dipasang, uji belum dicatat |
| 156 | S10 | Sedang | Bug | SpdPanel.tsx (simpan) | Terbukti: menggeser nomor lebih dari 20 laporan ditolak "sudah dipakai", karena batch pertama bentrok dengan nomor lama di batch berikutnya (sejenis temuan 111). | Naikkan batas dan kirim sekali (fungsi p8-22 sudah satu transaksi). | Dipasang, uji belum dicatat |
| 157 | S10 | Sedang | Bug | api/kegiatan/[id]/spj/route.ts (dokumen_spj) | Dugaan: dua cetak bersamaan membuat baris ganda; cetak berikutnya hanya memperbarui satu baris tetapi membuang file semua baris, sehingga ada tautan mati. | Cek data ganda, lalu indeks unik (perjadin_id, kode_template) dan upsert. | Dipasang, uji belum dicatat |
| 158 | S10 | Rendah | UX | SpdPanel.tsx | Terbukti: tombol Cetak aktif walau nomor SPD, surat tugas, PPK, atau template belum siap; data "terkunci" dari GET spj tidak dipakai. | Tampilkan alasan terkunci dan cetak hanya yang siap. | Dipasang, uji belum dicatat |
| 159 | S10 | Rendah | UX | SpdPanel.tsx; VerifikasiPanel.tsx | Terbukti: gagal muat tidak punya tombol coba lagi (SPD mengganti seluruh panel); pesan galat Verifikasi tetap menempel walau muat ulang berhasil. | Tambah "Coba lagi" dan hapus galat saat muat berhasil. | Dipasang, uji belum dicatat |
| 160 | S10 | Rendah | Upgrade | SpdPanel.tsx; api/kegiatan/[id]/perjadin | Terbukti: tanggal SPD, kwitansi, dan surat tugas tidak dibandingkan dengan tanggal perjalanan. | Konfirmasi aturan; minimal peringatan. | Tidak diperbaiki (pemilik: tidak ada aturan) |
| 161 | S10 | Rendah | Performa | api/kegiatan/[id]/spj/route.ts (GET); SpdPanel.tsx | Terbukti: GET spj berurutan, mengambil semua laporan lalu menyaring di server, membaca 6 template satu per satu; panel SPD juga memuat GET perjadin lengkap (butir, foto) yang tidak dipakai. | Paralelkan, saring di query, dan beri mode ringkas. | Dipasang, uji belum dicatat |
| 162 | S10 | Rendah | Upgrade | SpdPanel.tsx | Terbukti: cetak hanya satu laporan sekali klik. | Tombol "Cetak semua yang siap" berurutan dengan progres. | Dipasang, uji belum dicatat |
| 163 | S10 | Rendah | Upgrade | SpdPanel.tsx (isiNomor) | Terbukti: pola hanya mengganti {n} pertama, tanpa nol di depan, dan nomor awal tidak melihat nomor yang sudah dipakai. | Samakan dengan pola {nnn} di surat tugas. | Dipasang, uji belum dicatat |
| 164 | S10 | Rendah | Sampah/Duplikat | lib/spj.ts; api/kegiatan/[id]/spj/route.ts | Terbukti: KODE_SPJ_MENYUSUL kosong; format rupiah ganda dengan docgen; audit cetak tidak mencatat kode dokumen. | Buang yang kosong; tambah kode ke metadata audit. | Dipasang (format rupiah ganda dibiarkan), uji belum dicatat |

Catatan S01: route tulis yang tidak memakai requireSession (perjadin, updating, sampel/alokasi, penilaian, mitra) perlu dipastikan memeriksa Viewer dari database di sesinya masing-masing (S09, S14, S20, S21, S24).

Tambahan S01: halaman Admin > Keamanan Akun (kunci sementara & permanen, daftar password awal). Migrasi p8-17. middleware.ts diganti proxy.ts. Blokir IP permanen: p8-18 (tabel ip_diblokir).

## Posisi terakhir (2026-12-27)
- S01-S04: sudah dipasang (`perbaikan-S02.zip`, `perbaikan-S03.zip`, `perbaikan-semua.zip`); status per temuan ada di tabel.
- S05 dan S06 (temuan 78-97): sudah diperbaiki, dikonfirmasi pemilik.
- S07: 98-101 dan 103-106 selesai diperbaiki dan lolos uji pemilik; 107 sebagian; 102A dipasang, 102B diabaikan.
- Temuan 1-77 sudah dicek ada di kode, kecuali yang menyangkut isi database, folder public, atau uji layar (6-13, 41, 43).
- `p8-15` sudah dijalankan (indeks `idx_penugasan_user` ada di database).
- S08: temuan 108-138 dipasang (`perbaikan-S08.zip`), uji belum dicatat. tsc bersih; fungsi p8-21 lolos uji di PostgreSQL 16 dengan tabel tiruan.
- p8-20 dan p8-21 sudah dijalankan di Supabase (konfirmasi pemilik). Uji 102A dan 108-138 belum dicatat.
- S09: selesai dan lancar (konfirmasi pemilik), termasuk p8-22; 147 sebagian.
- Keputusan 141: tarif menurut tanggal berangkat (tarif diubah di tempat, jadi riwayat nominal tidak ada). 142: tanggal di luar masa tugas/masa depan ditolak.
- S10: 149-153, 155-159, 161-164 dipasang (`perbaikan-S10.zip`), uji belum dicatat; 154 dan 160 ditutup tanpa perubahan. Jalankan `p8-23-spj.sql` sebelum deploy.
- Mulai S10: maksimal 20 temuan per sesi review.
- Sesi berikutnya: review S11. Nomor temuan baru mulai 165.

## Catatan Advisor (jangan diulang)
- "RLS Enabled No Policy" (36 tabel, INFO): disengaja, jangan tambah policy.
- "Unindexed foreign keys" (INFO): yang penting ada di p8-15; sisanya dibiarkan.
- "Unused index" (8, INFO): jangan dihapus dulu; tinjau lagi setelah dipakai satu siklus kegiatan penuh.

## Ringkasan database
- 36 tabel aplikasi, semua RLS aktif tanpa policy. Akses hanya lewat server (service_role).
- Urutan migrasi: schema, p2-2, p3-4, p4-3b, p5-3, p5-4, p6-1, p6-1b, p7-1, p7-2, p7-3, p8-1, p8-2, p8-3, p8-4, p8-5, p8-6-nama-proper, p8-6-sisa, p8-7, p8-8, p8-9, p8-10, p8-11, p8-12, p8-14, p8-15, p8-16, p8-17, p8-18, p8-19, p8-20, p8-21, p8-22, p8-23. (p8-13 tidak ada di zip.)
- Sudah diuji di PostgreSQL 16 kosong (sampai p8-14): semua lolos. p8-19 dan p8-20 belum diuji; p8-21 diuji dengan tabel tiruan saja. Kolom pada select/filter di kode cocok (insert/update belum dicek).
- Hapus kegiatan dan penugasan sudah dijaga: ditolak bila ada data turunan.
