# KONTEKS_RINGKAS (untuk task kecil; detail penuh ada di ROADMAP_MASTER.md)
* Stack: Next.js 16.5.3 App Router TS+Tailwind, `cacheComponents: true` (JANGAN `export const dynamic`; halaman dinamis dibungkus `<Suspense>`), Supabase PostgreSQL via service_role di server saja (RLS aktif 37 tabel tanpa policy), Google Drive/Docs (OAuth refresh token), `jose` sesi cookie 90 hari, `bcryptjs`, `xlsx`, `browser-image-compression`.
* Pola: `page.tsx` server (verifySession, `must_change_password`, `getKegiatanHak`, null→404) → `*Client/*Panel.tsx` → `api/**/route.ts` → `lib/*.ts`. `proxy.ts` (pengganti middleware) tidak boleh import `lib/auth.ts`.
* Peran: Admin, Ketua Tim, Operator (per kegiatan), Pengawas, Petugas, Supervisi (`status_tugas='SUPERVISI'`), Viewer (`role_global='VIEWER'`, read-only: semua POST/PUT/PATCH/DELETE 403 di proxy & `requireSession`).
* Tampilan: `(main)` desktop + AppShell; `(mobile)` petugas/pengawas/tampilan + MobileShell; cookie `app_tampilan`.
* Jangan ekspos `id_pegawai`/service_role ke browser; password awal `123456`; refresh otomatis = 10 menit (`INTERVAL_REFRESH_MS`).
* Migrasi urut: schema → p2-2 → p3-4 → p4-3b → p5-3 → p5-4 → p6-1 → p6-1b → p7-1 → p7-2 → p7-3 → p8-1…p8-12 → p8-14 → p8-15 → p8-16 → p8-17 → p8-18 → p8-19 → p8-20 → p8-21 → p8-22 → p8-23 (urut ANGKA, bukan abjad). Jangan ubah `schema.sql`.
* Upload Vercel ≤4 MB (kompres klien); `maxDuration` 60; tarik data besar pakai paging `.range` (`lib/supabase-util.ts`).
* Aturan pengiriman: tulis ulang hanya file berubah, zip, `npx tsc --noEmit` bersih, blok [UPDATE ROADMAP] & [PROMPT CHAT BERIKUTNYA].
* `penugasan_petugas` unik per (kegiatan_id, user_id) sejak p8-20; insert harus menangani galat 23505.
* Surat tugas disimpan lewat RPC `simpan_surat_tugas` (p8-21, per kegiatan antre); kolom `surat_tugas.jenis_lampiran`; Lampiran = satu kelompok per permintaan.
* Ubah laporan perjadin & nomor SPD lewat RPC (p8-22); nomor SPD kembar sah hanya di mode seragam. Tarif/total dilihat menurut `lihatNominal`.
* SPJ: satu baris `dokumen_spj` per (perjadin_id, kode_template); `surat_tugas.diubah_at` dipakai penanda usang (p8-23).
