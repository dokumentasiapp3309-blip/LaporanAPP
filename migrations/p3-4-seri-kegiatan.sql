-- P3.4 — Pengelompokan kegiatan berulang (Duplikasi kegiatan). Jalankan sekali di Supabase SQL Editor (idempotent).
ALTER TABLE kegiatan ADD COLUMN IF NOT EXISTS seri_id UUID;
CREATE INDEX IF NOT EXISTS idx_kegiatan_seri_id ON kegiatan (seri_id) WHERE seri_id IS NOT NULL;
