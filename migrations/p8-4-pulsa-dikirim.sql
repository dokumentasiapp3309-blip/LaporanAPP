-- PL.4 Tanda "Pulsa sudah dikirim" per termin. Jalankan setelah p8-3-pulsa.sql, SEBELUM deploy.
alter table kegiatan
  add column if not exists pulsa_pelatihan_dikirim_at timestamptz,
  add column if not exists pulsa_lapangan_dikirim_at timestamptz;
