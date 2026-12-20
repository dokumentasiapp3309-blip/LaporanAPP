-- P6.1b (Aturan 20, roadmap v5.3/v5.4): revisi laporan perjalanan dinas. Idempotent; jalankan sekali di Supabase SQL Editor
-- SEBELUM memakai route perjadin versi P6.1b. Prasyarat: migrations/p6-1-perjadin-kegiatan.sql sudah dijalankan.

-- 1) Desa tujuan (Aturan 20a). Nullable: laporan lama P6.1 tidak punya desa.
ALTER TABLE laporan_perjadin ADD COLUMN IF NOT EXISTS desa_tujuan_id UUID REFERENCES master_desa(desa_id);
CREATE INDEX IF NOT EXISTS idx_laporan_perjadin_desa ON laporan_perjadin (desa_tujuan_id);

-- 2) Nomor SPD & tanggal diisi pengelola, bukan petugas (Aturan 20c) -> nullable.
ALTER TABLE laporan_perjadin ALTER COLUMN no_spd DROP NOT NULL;
ALTER TABLE laporan_perjadin ALTER COLUMN tgl_spd DROP NOT NULL;
ALTER TABLE laporan_perjadin ALTER COLUMN tgl_kwitansi DROP NOT NULL;

-- 3) Kolom lama tidak diisi petugas lagi (Aturan 20a/20e): dibiarkan ada, tidak dipakai (DROP NOT NULL di kolom yang
--    sudah nullable tidak berefek). lokasi_spesifik tetap diisi server sebagai salinan nama desa.
ALTER TABLE laporan_perjadin ALTER COLUMN uraian_kegiatan DROP NOT NULL;
ALTER TABLE laporan_perjadin ALTER COLUMN lokasi_spesifik DROP NOT NULL;

-- 4) Tanpa kendaraan dinas (Aturan 20d): kolom tidak dipakai, default false.
ALTER TABLE laporan_perjadin ALTER COLUMN kendaraan_dinas SET DEFAULT false;

-- 5) Satu orang satu transport per hari, lintas kegiatan (Aturan 20g). Diisi saat AJUKAN.
CREATE TABLE IF NOT EXISTS perjadin_hari (
  user_id UUID NOT NULL REFERENCES users(user_id),
  tanggal DATE NOT NULL,
  perjadin_id UUID NOT NULL REFERENCES laporan_perjadin(perjadin_id) ON DELETE CASCADE,
  PRIMARY KEY (user_id, tanggal)
);
CREATE INDEX IF NOT EXISTS idx_perjadin_hari_perjadin ON perjadin_hari (perjadin_id);

-- 6) Backfill dari laporan yang sudah DIAJUKAN/DISETUJUI/REVISI (tanggal bentrok antar laporan lama dilewati:
--    baris pertama menurut urutan DIAJUKAN/DISETUJUI dulu, lalu REVISI, lalu created_at, yang tersimpan).
INSERT INTO perjadin_hari (user_id, tanggal, perjadin_id)
SELECT l.user_id, g.d::date, l.perjadin_id
FROM laporan_perjadin l
CROSS JOIN LATERAL generate_series(l.tgl_berangkat::timestamp, l.tgl_kembali::timestamp, interval '1 day') AS g(d)
WHERE l.status_laporan IN ('DIAJUKAN', 'DISETUJUI', 'REVISI')
ORDER BY (l.status_laporan = 'REVISI'), l.created_at, l.perjadin_id
ON CONFLICT (user_id, tanggal) DO NOTHING;
