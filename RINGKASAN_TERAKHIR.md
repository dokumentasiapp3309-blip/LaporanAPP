# Ringkasan terakhir (30 Desember 2026)

## Status
- Semua perbaikan terpasang sampai nomor 361 sudah diuji pemilik dan berhasil.
- Uji per peran (U8) dan rangkuman akhir (F1) selesai.
- Lighthouse: beranda petugas, detail kegiatan petugas, Dashboard, dan detail kegiatan desktop mendapat skor 100.
- Region fungsi Vercel sudah `dub1`.

## Keputusan terakhir
- Akun ber-password awal dibiarkan (aplikasi internal).
- Backup lewat `pg_dump` manual; tidak ada menu backup/restore di Admin.

## Perubahan pola
- `verifySession` (lib/auth.ts) memanggil `await connection()` sebelum membaca database.
- Perbarui juga KONTEKS_RINGKAS dengan butir ini.

## Belum selesai
1. Temuan 9: backup pertama, uji pulih ke proyek kosong, dan simpan urutan migrasi.
2. Sesi Isi.
3. P2: baru Dashboard dan detail kegiatan yang diperiksa.
4. Temuan terbuka lain: lihat tabel di REVIEW_AKTIF.

## Backup
1. `pg_dump "ALAMAT_SESSION_POOLER" -Fc -n public -f backup-TANGGAL.dump`
2. Uji pulih ke proyek kosong: `pg_restore --no-owner -d "ALAMAT_PROYEK_UJI" backup-TANGGAL.dump`
3. File di Google Drive tidak ikut. Simpan file backup di tempat aman.

## Selanjutnya
Uji coba pada satu kegiatan nyata, pantau Vercel Logs, dan backup mingguan serta sebelum impor besar atau migrasi.

## Untuk chat baru
Lampirkan REVIEW_AKTIF, PETA_KODE, src.zip terbaru, dan file ini. Nomor temuan baru mulai 362.
