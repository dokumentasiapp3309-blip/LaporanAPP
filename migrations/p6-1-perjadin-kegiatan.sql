-- P6.1: tabel perjadin_kegiatan (butir kegiatan berjam per laporan perjalanan dinas).
-- Idempotent. Jalankan sekali di Supabase SQL Editor SEBELUM memakai formulir laporan.
CREATE TABLE IF NOT EXISTS perjadin_kegiatan (
  kegiatan_perjadin_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  perjadin_id UUID NOT NULL REFERENCES laporan_perjadin(perjadin_id) ON DELETE CASCADE,
  urutan INT NOT NULL CHECK (urutan >= 1),
  jam_mulai TIME NOT NULL,
  jam_selesai TIME NOT NULL,
  uraian TEXT NOT NULL,
  CONSTRAINT perjadin_kegiatan_urutan_uniq UNIQUE (perjadin_id, urutan),
  CONSTRAINT perjadin_kegiatan_jam_check CHECK (jam_selesai > jam_mulai)
);
CREATE INDEX IF NOT EXISTS idx_perjadin_kegiatan_perjadin ON perjadin_kegiatan (perjadin_id, urutan);
