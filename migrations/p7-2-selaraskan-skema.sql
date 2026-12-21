-- P7.2 — Selaraskan schema.sql awal dengan kode. Idempotent; aman bila database sudah sesuai.
-- Jalankan di Supabase SQL Editor.

-- 1) Kode memakai master_jenis_upload.tahap berupa angka 1..5, schema.sql membuatnya TEXT.
DO $$
DECLARE r record;
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'master_jenis_upload'
      AND column_name = 'tahap' AND data_type IN ('text', 'character varying', 'character')
  ) THEN
    FOR r IN
      SELECT conname FROM pg_constraint
      WHERE conrelid = 'public.master_jenis_upload'::regclass AND contype = 'c'
        AND pg_get_constraintdef(oid) ~* '\mtahap\M'
    LOOP
      EXECUTE format('ALTER TABLE public.master_jenis_upload DROP CONSTRAINT %I', r.conname);
    END LOOP;

    -- Nilai tak dikenal menjadi NULL -> ditolak NOT NULL, seluruh blok batal (tidak ada data hilang).
    ALTER TABLE public.master_jenis_upload
      ALTER COLUMN tahap TYPE INT USING (
        CASE upper(btrim(tahap))
          WHEN 'PELATIHAN' THEN 1 WHEN 'PERSIAPAN' THEN 2 WHEN 'LAPANGAN' THEN 3 WHEN 'LAPORAN' THEN 4
          WHEN '1' THEN 1 WHEN '2' THEN 2 WHEN '3' THEN 3 WHEN '4' THEN 4 WHEN '5' THEN 5
        END
      );
    ALTER TABLE public.master_jenis_upload
      ADD CONSTRAINT master_jenis_upload_tahap_check CHECK (tahap BETWEEN 1 AND 5);
  END IF;
END $$;

-- 2) Sampel boleh belum punya petugas (impor tanpa id_pegawai_petugas, cadangan tanpa pemilik).
ALTER TABLE public.sampel_lapangan ALTER COLUMN tugas_id DROP NOT NULL;
