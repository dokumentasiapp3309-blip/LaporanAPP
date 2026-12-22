-- P8.1 (RL.1) — Peran KETUA_TIM: users.role_global menerima ADMIN | USER | VIEWER | KETUA_TIM.
-- Idempotent. Jalankan di Supabase SQL Editor setelah p7-3.
-- Data lama: user berperan USER yang menjadi kegiatan.ketua_tim_id dinaikkan ke KETUA_TIM.
-- ADMIN dan VIEWER tidak diubah.
-- Catatan:
--  * Dijalankan ulang = user USER yang (masih/baru) menjadi ketua_tim_id dinaikkan lagi,
--    termasuk yang sengaja diturunkan Admin.
--  * Jangan jalankan ulang p5-3-viewer.sql setelah ini (CHECK lamanya menolak KETUA_TIM).
BEGIN;

DO $$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT c.conname
    FROM pg_constraint c
    WHERE c.conrelid = 'public.users'::regclass
      AND c.contype = 'c'
      AND array_length(c.conkey, 1) = 1
      AND pg_get_constraintdef(c.oid) ILIKE '%role_global%'
  LOOP
    EXECUTE format('ALTER TABLE public.users DROP CONSTRAINT %I', r.conname);
  END LOOP;

  ALTER TABLE public.users
    ADD CONSTRAINT users_role_global_check
    CHECK (role_global IN ('ADMIN', 'USER', 'VIEWER', 'KETUA_TIM'));
END $$;

UPDATE public.users u
   SET role_global = 'KETUA_TIM',
       updated_at = NOW()
 WHERE u.role_global = 'USER'
   AND EXISTS (SELECT 1 FROM public.kegiatan k WHERE k.ketua_tim_id = u.user_id);

COMMIT;
