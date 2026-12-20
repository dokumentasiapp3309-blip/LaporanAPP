-- P5.4a — Mode cadangan sampel per kegiatan + penanda pengalihan slot antar petugas (Aturan 15).
-- Jalankan sekali di Supabase SQL Editor (idempotent). Perilaku baru baru aktif di P5.4b.
ALTER TABLE kegiatan
  ADD COLUMN IF NOT EXISTS mode_cadangan TEXT NOT NULL DEFAULT 'PER_PETUGAS';
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'kegiatan_mode_cadangan_check') THEN
    ALTER TABLE kegiatan
      ADD CONSTRAINT kegiatan_mode_cadangan_check CHECK (mode_cadangan IN ('PER_PETUGAS', 'GLOBAL_KAB'));
  END IF;
END $$;

ALTER TABLE sampel_lapangan
  ADD COLUMN IF NOT EXISTS dialihkan_dari_tugas_id UUID NULL REFERENCES penugasan_petugas(tugas_id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_sampel_dialihkan_dari
  ON sampel_lapangan (dialihkan_dari_tugas_id) WHERE dialihkan_dari_tugas_id IS NOT NULL;
