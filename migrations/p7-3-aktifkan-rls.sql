-- P7.3: aktifkan Row Level Security (RLS) pada semua tabel aplikasi.
-- Aman diulang (idempotent). Jalankan di Supabase SQL Editor.
--
-- Aplikasi hanya mengakses database dari server dengan service_role, yang melewati RLS.
-- Karena itu TIDAK dibuat policy apa pun: role anon dan authenticated tidak mendapat baris.
-- Delapan tabel master_* adalah temuan P7.2; tabel lain ikut dicantumkan sebagai pengaman.

DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'master_kecamatan', 'master_desa', 'master_sub_sls', 'master_tarif_transport',
    'master_anggaran', 'master_jenis_upload', 'master_template_doc', 'master_indikator_nilai',
    'pengaturan_instansi', 'users', 'kegiatan', 'kegiatan_role', 'dokumen_kegiatan',
    'surat_tugas', 'penugasan_petugas', 'sampel_lapangan', 'sampel_foto',
    'laporan_perjadin', 'perjadin_foto', 'perjadin_kegiatan', 'perjadin_hari',
    'dokumen_spj', 'penilaian_header', 'penilaian_detail'
  ]
  LOOP
    IF to_regclass('public.' || t) IS NULL THEN
      RAISE NOTICE 'Tabel public.% tidak ada, dilewati', t;
    ELSE
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    END IF;
  END LOOP;
END $$;

-- Pemeriksaan 1: semua tabel aplikasi harus rls_aktif = true.
SELECT c.relname AS tabel, c.relrowsecurity AS rls_aktif
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p')
ORDER BY c.relrowsecurity, c.relname;

-- Pemeriksaan 2: harus kosong. Bila ada baris, policy itu masih membuka akses.
-- (SQL Editor bisa hanya menampilkan hasil query terakhir; itu memang query ini.
--  Jalankan Pemeriksaan 1 sendiri untuk melihat daftar tabel.)
SELECT tablename, policyname, roles, cmd
FROM pg_policies
WHERE schemaname = 'public'
ORDER BY tablename, policyname;
