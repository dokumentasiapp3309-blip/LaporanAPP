-- ============================================================================
-- SCHEMA.SQL — Aplikasi Perkantoran & Manajemen Kegiatan Lapangan (Supabase)
-- Sesuai dengan ROADMAP_MASTER.md v1.1-final
-- ============================================================================
-- Cara pakai:
-- 1. Buka Supabase Dashboard -> SQL Editor -> New Query
-- 2. Paste seluruh isi file ini -> klik Run
-- 3. Password awal akun Admin default: ID = 'admin', Password = '123456'
--    (wajib diganti saat login pertama).
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ============================================================================
-- 1. MASTER & KONFIGURASI
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.users (
  user_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  id_pegawai TEXT NOT NULL UNIQUE,                  -- NIP (ASN) atau ID Sobat (Mitra) untuk login
  nik TEXT NOT NULL DEFAULT '-',                    -- Opsional (diisi NIK untuk Mitra/SPJ)
  password_hash TEXT NOT NULL,                      -- Hash bcryptjs ($2a$/$2b$)
  must_change_password BOOLEAN NOT NULL DEFAULT TRUE,
  nama_lengkap TEXT NOT NULL,
  status_pegawai TEXT NOT NULL DEFAULT 'ASN'
    CHECK (status_pegawai IN ('ASN', 'MITRA')),
  pangkat TEXT NOT NULL DEFAULT '-',                -- '-' untuk Mitra
  golongan TEXT NOT NULL DEFAULT '-',               -- '-' untuk Mitra
  jabatan TEXT NOT NULL DEFAULT '-',
  role_global TEXT NOT NULL DEFAULT 'USER'
    CHECK (role_global IN ('ADMIN', 'USER')),
  is_aktif BOOLEAN NOT NULL DEFAULT TRUE,           -- Soft delete
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.master_kecamatan (
  kec_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kode_kec CHAR(3) NOT NULL UNIQUE,                 -- contoh: '010'
  nama_kec TEXT NOT NULL,                           -- contoh: 'Mojosongo'
  is_aktif BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.master_desa (
  desa_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kec_id UUID NOT NULL REFERENCES public.master_kecamatan(kec_id) ON DELETE RESTRICT,
  kode_desa CHAR(3) NOT NULL,                       -- contoh: '001'
  nama_desa TEXT NOT NULL,
  is_aktif BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (kec_id, kode_desa)
);

CREATE TABLE IF NOT EXISTS public.master_sub_sls (
  id_sub_sls CHAR(16) PRIMARY KEY,                  -- contoh: '3309010001000400'
  kode_prov CHAR(2) NOT NULL,
  kode_kab CHAR(2) NOT NULL,
  kode_kec CHAR(3) NOT NULL,
  kode_desa CHAR(3) NOT NULL,
  kode_sls CHAR(4) NOT NULL,
  kode_sub_sls CHAR(2) NOT NULL,
  kec_id UUID NOT NULL REFERENCES public.master_kecamatan(kec_id) ON DELETE RESTRICT,
  desa_id UUID NOT NULL REFERENCES public.master_desa(desa_id) ON DELETE RESTRICT,
  nama_sls TEXT,
  is_aktif BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (id_sub_sls ~ '^[0-9]{16}$')
);

CREATE TABLE IF NOT EXISTS public.pengaturan_instansi (
  id INT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  nama_instansi TEXT NOT NULL DEFAULT 'Nama Instansi',
  kode_prov CHAR(2) NOT NULL DEFAULT '33',
  kode_kab CHAR(2) NOT NULL DEFAULT '09',
  nama_kabupaten TEXT NOT NULL DEFAULT 'Boyolali',
  tahun_aktif INT NOT NULL DEFAULT 2026,
  bendahara_id UUID REFERENCES public.users(user_id) ON DELETE SET NULL,
  ppk_id UUID REFERENCES public.users(user_id) ON DELETE SET NULL,
  default_kec_asal_id UUID REFERENCES public.master_kecamatan(kec_id) ON DELETE SET NULL,
  default_pejabat_ttd_st_id UUID REFERENCES public.users(user_id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.master_tarif_transport (
  tarif_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kec_asal_id UUID NOT NULL REFERENCES public.master_kecamatan(kec_id) ON DELETE RESTRICT,
  kec_tujuan_id UUID NOT NULL REFERENCES public.master_kecamatan(kec_id) ON DELETE RESTRICT,
  tarif_rp NUMERIC(14, 0) NOT NULL DEFAULT 100000 CHECK (tarif_rp >= 0),
  berlaku_mulai DATE NOT NULL DEFAULT CURRENT_DATE,
  is_aktif BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.master_anggaran (
  anggaran_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  program TEXT NOT NULL,
  kegiatan_anggaran TEXT NOT NULL,
  output TEXT NOT NULL,
  komponen TEXT NOT NULL,
  akun TEXT NOT NULL,                               -- mata anggaran
  label_ringkas TEXT NOT NULL,                      -- teks tampil di dropdown
  created_by UUID REFERENCES public.users(user_id) ON DELETE SET NULL,
  is_aktif BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.master_jenis_upload (
  jenis_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tipe_kegiatan TEXT NOT NULL DEFAULT 'SEMUA'
    CHECK (tipe_kegiatan IN ('RAPAT_RUTIN', 'LAPANGAN', 'SEMUA')),
  tahap TEXT NOT NULL
    CHECK (tahap IN ('PELATIHAN', 'PERSIAPAN', 'LAPANGAN', 'LAPORAN')),
  nama_dokumen TEXT NOT NULL,
  is_wajib BOOLEAN NOT NULL DEFAULT FALSE,
  format_izin TEXT NOT NULL DEFAULT 'pdf,jpg,jpeg,png,docx',
  urutan INT NOT NULL DEFAULT 1,
  is_aktif BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS public.master_template_doc (
  template_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kode_template TEXT NOT NULL UNIQUE CHECK (
    kode_template IN (
      'DAFTAR_HADIR',
      'ST_INDIVIDU',
      'ST_LAMPIRAN',
      'LAP_PERJADIN',
      'SPD_DEPAN',
      'SPD_BELAKANG',
      'KWITANSI',
      'DP_RIIL',
      'PERNYATAAN_KENDARAAN',
      'REKAP_TRANSLOK'
    )
  ),
  nama_template TEXT NOT NULL,
  google_doc_id TEXT NOT NULL DEFAULT '',
  daftar_placeholder JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_aktif BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 2. KEGIATAN & TAHAP 1 (PELATIHAN / BRIFING / RAPAT)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.kegiatan (
  kegiatan_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kode_kegiatan TEXT NOT NULL DEFAULT '',
  nama_kegiatan TEXT NOT NULL,
  tahun_anggaran INT NOT NULL DEFAULT 2026,
  tipe_kegiatan TEXT NOT NULL
    CHECK (tipe_kegiatan IN ('RAPAT_RUTIN', 'LAPANGAN')),
  ketua_tim_id UUID NOT NULL REFERENCES public.users(user_id) ON DELETE RESTRICT,
  created_by UUID NOT NULL REFERENCES public.users(user_id) ON DELETE RESTRICT,
  anggaran_id UUID REFERENCES public.master_anggaran(anggaran_id) ON DELETE RESTRICT,
  tgl_mulai DATE,
  tgl_selesai DATE,
  lokasi_pelatihan TEXT NOT NULL DEFAULT '',
  wajib_foto_sampel BOOLEAN NOT NULL DEFAULT FALSE,
  folder_drive_id TEXT,
  status_kegiatan TEXT NOT NULL DEFAULT 'AKTIF'
    CHECK (status_kegiatan IN ('DRAFT', 'AKTIF', 'SELESAI', 'ARSIP')),
  archived_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.kegiatan_role (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kegiatan_id UUID NOT NULL REFERENCES public.kegiatan(kegiatan_id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.users(user_id) ON DELETE RESTRICT,
  peran TEXT NOT NULL
    CHECK (peran IN ('KETUA_TIM', 'OPERATOR', 'PENGAWAS', 'PETUGAS')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (kegiatan_id, user_id, peran)
);

CREATE TABLE IF NOT EXISTS public.dokumen_kegiatan (
  doc_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kegiatan_id UUID NOT NULL REFERENCES public.kegiatan(kegiatan_id) ON DELETE CASCADE,
  jenis_id UUID REFERENCES public.master_jenis_upload(jenis_id) ON DELETE RESTRICT,
  judul_file TEXT NOT NULL,
  drive_file_id TEXT NOT NULL,
  drive_url TEXT NOT NULL,
  mime_type TEXT,
  uploaded_by UUID NOT NULL REFERENCES public.users(user_id) ON DELETE RESTRICT,
  uploaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 3. TAHAP 2 (PERSIAPAN LAPANGAN & SURAT TUGAS)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.surat_tugas (
  st_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kegiatan_id UUID NOT NULL REFERENCES public.kegiatan(kegiatan_id) ON DELETE CASCADE,
  no_surat TEXT NOT NULL,
  tgl_surat DATE NOT NULL,
  mode_cetak TEXT NOT NULL CHECK (mode_cetak IN ('PER_ORANG', 'LAMPIRAN')),
  status_tugas_group TEXT
    CHECK (status_tugas_group IS NULL OR status_tugas_group IN ('PENGAWASAN', 'PENDATAAN', 'SUPERVISI')),
  pejabat_ttd_id UUID REFERENCES public.users(user_id) ON DELETE RESTRICT,
  template_id UUID REFERENCES public.master_template_doc(template_id) ON DELETE RESTRICT,
  drive_pdf_id TEXT,
  drive_docx_id TEXT,
  status_st TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status_st IN ('DRAFT', 'TERBIT')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.penugasan_petugas (
  tugas_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kegiatan_id UUID NOT NULL REFERENCES public.kegiatan(kegiatan_id) ON DELETE CASCADE,
  st_id UUID REFERENCES public.surat_tugas(st_id) ON DELETE SET NULL,
  user_id UUID NOT NULL REFERENCES public.users(user_id) ON DELETE RESTRICT,
  pengawas_id UUID REFERENCES public.users(user_id) ON DELETE SET NULL,
  status_tugas TEXT NOT NULL CHECK (status_tugas IN ('PENDATAAN', 'PENGAWASAN', 'SUPERVISI')),
  uraian_kegiatan TEXT NOT NULL,
  tgl_mulai_tugas DATE NOT NULL,
  tgl_selesai_tugas DATE NOT NULL,
  kec_id UUID REFERENCES public.master_kecamatan(kec_id) ON DELETE SET NULL,
  desa_id UUID REFERENCES public.master_desa(desa_id) ON DELETE SET NULL,
  max_perjadin INT NOT NULL DEFAULT 1 CHECK (max_perjadin >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (tgl_selesai_tugas >= tgl_mulai_tugas)
);

-- ============================================================================
-- 4. TAHAP 3 (SAMPEL & PELAKSANAAN LAPANGAN)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.sampel_lapangan (
  sampel_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kegiatan_id UUID NOT NULL REFERENCES public.kegiatan(kegiatan_id) ON DELETE CASCADE,
  tugas_id UUID NOT NULL REFERENCES public.penugasan_petugas(tugas_id) ON DELETE CASCADE,
  jenis_sampel TEXT NOT NULL CHECK (jenis_sampel IN ('UTAMA', 'CADANGAN')),
  menggantikan_sampel_id UUID REFERENCES public.sampel_lapangan(sampel_id) ON DELETE SET NULL,
  id_sub_sls CHAR(16) REFERENCES public.master_sub_sls(id_sub_sls) ON DELETE RESTRICT,
  kec_id UUID NOT NULL REFERENCES public.master_kecamatan(kec_id) ON DELETE RESTRICT,
  desa_id UUID NOT NULL REFERENCES public.master_desa(desa_id) ON DELETE RESTRICT,
  nks TEXT,
  no_urut_ruta TEXT,
  nama_responden TEXT NOT NULL,
  alamat TEXT,
  keterangan TEXT,
  status_sampel TEXT NOT NULL DEFAULT 'BELUM'
    CHECK (status_sampel IN ('BELUM', 'BERHASIL', 'NON_RESPON', 'DIGANTI', 'TIDAK_DIGUNAKAN')),
  alasan_non_respon TEXT,
  catatan_petugas TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.sampel_foto (
  foto_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sampel_id UUID NOT NULL REFERENCES public.sampel_lapangan(sampel_id) ON DELETE CASCADE,
  drive_file_id TEXT NOT NULL,
  drive_url TEXT NOT NULL,
  uploaded_by UUID NOT NULL REFERENCES public.users(user_id) ON DELETE RESTRICT,
  uploaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 5. TAHAP 4 (LAPORAN PERJALANAN DINAS & PAKET SPJ)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.laporan_perjadin (
  perjadin_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kegiatan_id UUID NOT NULL REFERENCES public.kegiatan(kegiatan_id) ON DELETE CASCADE,
  tugas_id UUID NOT NULL REFERENCES public.penugasan_petugas(tugas_id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.users(user_id) ON DELETE RESTRICT,
  perjadin_ke INT NOT NULL CHECK (perjadin_ke >= 1),
  no_spd TEXT NOT NULL,                             -- manual
  tgl_spd DATE NOT NULL,                            -- manual
  tgl_kwitansi DATE NOT NULL,                       -- manual
  tgl_berangkat DATE NOT NULL,
  tgl_kembali DATE NOT NULL,
  lama_hari INT NOT NULL CHECK (lama_hari >= 1),    -- (tgl_kembali - tgl_berangkat) + 1
  kec_asal_id UUID NOT NULL REFERENCES public.master_kecamatan(kec_id) ON DELETE RESTRICT,
  kec_tujuan_id UUID NOT NULL REFERENCES public.master_kecamatan(kec_id) ON DELETE RESTRICT,
  tarif_rp NUMERIC(14, 0) NOT NULL DEFAULT 100000 CHECK (tarif_rp >= 0),
  total_biaya NUMERIC(14, 0) NOT NULL CHECK (total_biaya >= 0), -- lama_hari * tarif_rp
  lokasi_spesifik TEXT NOT NULL DEFAULT '',
  nama_dikunjungi TEXT NOT NULL,
  uraian_kegiatan TEXT NOT NULL,
  kendaraan_dinas BOOLEAN NOT NULL DEFAULT FALSE,
  status_laporan TEXT NOT NULL DEFAULT 'DRAFT'
    CHECK (status_laporan IN ('DRAFT', 'DIAJUKAN', 'DISETUJUI', 'REVISI')),
  catatan_verifikasi TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (tgl_kembali >= tgl_berangkat),
  UNIQUE (tugas_id, perjadin_ke)
);

CREATE TABLE IF NOT EXISTS public.perjadin_foto (
  foto_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  perjadin_id UUID NOT NULL REFERENCES public.laporan_perjadin(perjadin_id) ON DELETE CASCADE,
  drive_file_id TEXT NOT NULL,
  drive_url TEXT NOT NULL,
  caption_foto TEXT NOT NULL DEFAULT '',
  urutan INT NOT NULL CHECK (urutan BETWEEN 1 AND 5),
  uploaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (perjadin_id, urutan)
);

CREATE TABLE IF NOT EXISTS public.dokumen_spj (
  spj_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kegiatan_id UUID NOT NULL REFERENCES public.kegiatan(kegiatan_id) ON DELETE CASCADE,
  perjadin_id UUID REFERENCES public.laporan_perjadin(perjadin_id) ON DELETE CASCADE, -- NULL untuk REKAP_TRANSLOK
  kode_template TEXT NOT NULL,
  pembuat_daftar_id UUID REFERENCES public.users(user_id) ON DELETE SET NULL,
  drive_pdf_id TEXT,
  drive_docx_id TEXT,
  generated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 6. TAHAP 5 (SUPERVISI & PENILAIAN SKALA 1-10, BOBOT SAMA)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.master_indikator_nilai (
  indikator_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kegiatan_id UUID REFERENCES public.kegiatan(kegiatan_id) ON DELETE CASCADE, -- NULL = global default
  target_peran TEXT NOT NULL CHECK (target_peran IN ('PETUGAS', 'PENGAWAS')),
  kategori TEXT NOT NULL CHECK (kategori IN ('PENILAIAN', 'SUPERVISI')),
  pertanyaan TEXT NOT NULL,
  skala_min INT NOT NULL DEFAULT 1,
  skala_max INT NOT NULL DEFAULT 10,
  urutan INT NOT NULL DEFAULT 1,
  is_aktif BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.penilaian_header (
  nilai_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kegiatan_id UUID NOT NULL REFERENCES public.kegiatan(kegiatan_id) ON DELETE CASCADE,
  penilai_id UUID NOT NULL REFERENCES public.users(user_id) ON DELETE RESTRICT,
  dinilai_id UUID NOT NULL REFERENCES public.users(user_id) ON DELETE RESTRICT,
  peran_penilai TEXT NOT NULL CHECK (peran_penilai IN ('KETUA_TIM', 'PENGAWAS')),
  kategori TEXT NOT NULL CHECK (kategori IN ('PENILAIAN', 'SUPERVISI')),
  tgl_nilai DATE NOT NULL DEFAULT CURRENT_DATE,
  catatan_umum TEXT,
  skor_rata_rata NUMERIC(4, 2) NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.penilaian_detail (
  detail_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nilai_id UUID NOT NULL REFERENCES public.penilaian_header(nilai_id) ON DELETE CASCADE,
  indikator_id UUID NOT NULL REFERENCES public.master_indikator_nilai(indikator_id) ON DELETE RESTRICT,
  skor INT NOT NULL CHECK (skor BETWEEN 1 AND 10),
  catatan_item TEXT,
  UNIQUE (nilai_id, indikator_id)
);

-- ============================================================================
-- 7. INDEX PERFORMA (SCOPING, MONITORING & ARSIP)
-- ============================================================================

CREATE INDEX IF NOT EXISTS idx_kegiatan_tahun_status ON public.kegiatan (tahun_anggaran, status_kegiatan);
CREATE INDEX IF NOT EXISTS idx_kegiatan_ketua_tim ON public.kegiatan (ketua_tim_id);
CREATE INDEX IF NOT EXISTS idx_kegiatan_created_by ON public.kegiatan (created_by);
CREATE INDEX IF NOT EXISTS idx_kegiatan_role_user ON public.kegiatan_role (user_id, kegiatan_id);
CREATE INDEX IF NOT EXISTS idx_penugasan_kegiatan ON public.penugasan_petugas (kegiatan_id, user_id);
CREATE INDEX IF NOT EXISTS idx_penugasan_pengawas ON public.penugasan_petugas (kegiatan_id, pengawas_id);
CREATE INDEX IF NOT EXISTS idx_sampel_kegiatan_tugas ON public.sampel_lapangan (kegiatan_id, tugas_id, jenis_sampel);
CREATE INDEX IF NOT EXISTS idx_sampel_menggantikan ON public.sampel_lapangan (menggantikan_sampel_id);
CREATE INDEX IF NOT EXISTS idx_perjadin_kegiatan_user ON public.laporan_perjadin (kegiatan_id, user_id);
CREATE INDEX IF NOT EXISTS idx_tarif_rute ON public.master_tarif_transport (kec_asal_id, kec_tujuan_id, is_aktif);

-- ============================================================================
-- 8. SEED AWAL (AMAN DIJALANKAN ULANG)
-- ============================================================================

-- 8.1 Akun Admin default (ID: 'admin', Password awal: '123456')
INSERT INTO public.users (id_pegawai, nik, password_hash, must_change_password, nama_lengkap, status_pegawai, jabatan, role_global)
VALUES (
  'admin',
  '-',
  crypt('123456', gen_salt('bf', 10)),
  TRUE,
  'Administrator',
  'ASN',
  'Admin Sistem',
  'ADMIN'
)
ON CONFLICT (id_pegawai) DO NOTHING;

-- 8.2 Pengaturan instansi default
INSERT INTO public.pengaturan_instansi (id, nama_instansi, kode_prov, kode_kab, nama_kabupaten, tahun_aktif)
VALUES (1, 'BPS Kabupaten Boyolali', '33', '09', 'Boyolali', 2026)
ON CONFLICT (id) DO NOTHING;

-- 8.3 Daftar jenis upload default Pelatihan / Brifing / Rapat
INSERT INTO public.master_jenis_upload (tipe_kegiatan, tahap, nama_dokumen, is_wajib, format_izin, urutan)
SELECT v.tipe_kegiatan, v.tahap, v.nama_dokumen, v.is_wajib, v.format_izin, v.urutan
FROM (VALUES
  ('SEMUA', 'PELATIHAN', 'Daftar Hadir', TRUE, 'pdf,jpg,jpeg,png', 1),
  ('SEMUA', 'PELATIHAN', 'Notulen / Laporan Rapat', TRUE, 'pdf,docx', 2),
  ('SEMUA', 'PELATIHAN', 'Dokumentasi Foto', TRUE, 'jpg,jpeg,png,pdf', 3),
  ('SEMUA', 'PELATIHAN', 'Materi / Bahan Tayang', FALSE, 'pdf,pptx,docx', 4)
) AS v(tipe_kegiatan, tahap, nama_dokumen, is_wajib, format_izin, urutan)
WHERE NOT EXISTS (SELECT 1 FROM public.master_jenis_upload);

-- 8.4 Master 10 kode template Google Docs (Admin tinggal isi google_doc_id)
INSERT INTO public.master_template_doc (kode_template, nama_template, daftar_placeholder)
VALUES
  ('DAFTAR_HADIR', 'Daftar Hadir', '["nama_kegiatan","tgl_kegiatan","lokasi_pelatihan"]'::jsonb),
  ('ST_INDIVIDU', 'Surat Tugas Per Orang', '["no_surat_tugas","tgl_surat_tugas","nama_kegiatan","nama_pejabat_ttd"]'::jsonb),
  ('ST_LAMPIRAN', 'Surat Tugas dengan Lampiran', '["no_surat_tugas","tgl_surat_tugas","nama_kegiatan","nama_pejabat_ttd"]'::jsonb),
  ('LAP_PERJADIN', 'Laporan Perjalanan Dinas', '["nama_pelaksana","tgl_berangkat","tgl_kembali","lokasi_tujuan","nama_dikunjungi","uraian_kegiatan"]'::jsonb),
  ('SPD_DEPAN', 'SPD Halaman Depan', '["no_spd","nama_instansi","nama_pelaksana","maksud_perjadin","tempat_berangkat","tempat_tujuan","lama_perjadin","tgl_berangkat","tgl_kembali","program","kegiatan_anggaran","komponen","mata_anggaran"]'::jsonb),
  ('SPD_BELAKANG', 'SPD Halaman Belakang', '["no_surat_tugas","tgl_surat_tugas","nama_kegiatan"]'::jsonb),
  ('KWITANSI', 'Kwitansi', '["nominal_angka","nominal_terbilang","untuk_pembayaran","kec_asal","kec_tujuan","tgl_kwitansi","nama_bendahara","nip_bendahara","nama_ppk","nip_ppk","nama_pelaksana","nip_nik_pelaksana"]'::jsonb),
  ('DP_RIIL', 'Daftar Pengeluaran Riil (DP Riil)', '["nama_pelaksana","nip_nik_pelaksana","tgl_spd","no_spd","nominal_angka","nominal_terbilang","nama_ppk","nip_ppk"]'::jsonb),
  ('PERNYATAAN_KENDARAAN', 'Surat Pernyataan Tidak Menggunakan Kendaraan Dinas', '["nama_pelaksana","nip_nik_pelaksana","pangkat_golongan","jabatan","no_surat_tugas","tgl_surat_tugas","tgl_perjalanan"]'::jsonb),
  ('REKAP_TRANSLOK', 'Rekapitulasi Translok', '["program","kegiatan_anggaran","output","komponen","akun","kabupaten","total_biaya","nama_ppk","nip_ppk","nama_bendahara","nip_bendahara","nama_pembuat_daftar","nip_pembuat_daftar"]'::jsonb)
ON CONFLICT (kode_template) DO NOTHING;

-- ============================================================================
-- 9. SECURITY NOTE (RLS)
-- ============================================================================
-- Semua query & mutasi aplikasi wajib lewat Next.js API Route / Server Action
-- menggunakan SUPABASE_SERVICE_ROLE_KEY setelah lolos checkKegiatanAccess().
-- Aktifkan RLS tanpa policy publik agar anon key tidak bisa membaca data langsung:
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pengaturan_instansi ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.kegiatan ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.kegiatan_role ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dokumen_kegiatan ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.surat_tugas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.penugasan_petugas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sampel_lapangan ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sampel_foto ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.laporan_perjadin ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.perjadin_foto ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dokumen_spj ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.penilaian_header ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.penilaian_detail ENABLE ROW LEVEL SECURITY;