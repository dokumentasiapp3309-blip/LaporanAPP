-- P4.3b: Dasar Surat Tugas (Menimbang) per kegiatan. Jalankan sekali di Supabase SQL Editor (idempotent).
ALTER TABLE kegiatan
  ADD COLUMN IF NOT EXISTS dasar_surat_pengirim TEXT,
  ADD COLUMN IF NOT EXISTS dasar_surat_nomor TEXT,
  ADD COLUMN IF NOT EXISTS dasar_surat_tanggal DATE,
  ADD COLUMN IF NOT EXISTS dasar_surat_perihal TEXT,
  ADD COLUMN IF NOT EXISTS sebutan_tugas TEXT;
