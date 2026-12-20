-- P5.3b — Peran VIEWER: users.role_global menerima ADMIN | USER | VIEWER.
-- Idempotent. Nama constraint CHECK lama DICARI lewat pg_constraint (bukan ditebak),
-- di-drop, lalu dibuat ulang. Aman dijalankan berulang di Supabase SQL Editor.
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
    CHECK (role_global IN ('ADMIN', 'USER', 'VIEWER'));
END $$;

-- Cek hasil:
-- SELECT conname, pg_get_constraintdef(oid) FROM pg_constraint
--  WHERE conrelid = 'public.users'::regclass AND contype = 'c';
