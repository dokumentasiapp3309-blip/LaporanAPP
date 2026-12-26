-- P8.12 (C2 / 18.1): catatan aktivitas penting.
-- Jalankan di Supabase SQL Editor SEBELUM deploy kode. Aman dijalankan ulang.
-- user_id dan kegiatan_id sengaja tanpa foreign key: log harus bertahan walau datanya dihapus.
CREATE TABLE IF NOT EXISTS public.audit_log (
  audit_id    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  user_id     UUID,
  nama_user   TEXT NOT NULL DEFAULT '',
  aksi        TEXT NOT NULL,
  entitas     TEXT NOT NULL,
  entitas_id  TEXT,
  kegiatan_id UUID,
  ringkasan   TEXT NOT NULL DEFAULT '',
  metadata    JSONB,
  ip_hash     TEXT
);
CREATE INDEX IF NOT EXISTS idx_audit_waktu    ON public.audit_log (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_user     ON public.audit_log (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_kegiatan ON public.audit_log (kegiatan_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_aksi     ON public.audit_log (aksi, created_at DESC);
ALTER TABLE public.audit_log ENABLE ROW LEVEL SECURITY;
NOTIFY pgrst, 'reload schema';
