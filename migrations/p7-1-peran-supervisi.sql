-- P7.1b — penilaian_header.peran_penilai menerima KETUA_TIM | PENGAWAS | SUPERVISI.
-- Idempotent. Jalankan di Supabase SQL Editor SEBELUM memasang kode P7.1b.
DO $$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT c.conname
    FROM pg_constraint c
    WHERE c.conrelid = 'public.penilaian_header'::regclass
      AND c.contype = 'c'
      AND pg_get_constraintdef(c.oid) ILIKE '%peran_penilai%'
  LOOP
    EXECUTE format('ALTER TABLE public.penilaian_header DROP CONSTRAINT %I', r.conname);
  END LOOP;

  ALTER TABLE public.penilaian_header
    ADD CONSTRAINT penilaian_header_peran_penilai_check
    CHECK (peran_penilai IN ('KETUA_TIM', 'PENGAWAS', 'SUPERVISI'));
END $$;

-- Perbaiki nilai supervisi yang sempat tersimpan sebagai PENGAWAS oleh kode P7.1.
UPDATE public.penilaian_header
SET peran_penilai = 'SUPERVISI'
WHERE kategori = 'SUPERVISI' AND peran_penilai = 'PENGAWAS';
