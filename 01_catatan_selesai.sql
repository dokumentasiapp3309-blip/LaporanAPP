-- Jalankan sekali di Supabase SQL Editor SEBELUM memasang kode.
alter table kegiatan add column if not exists catatan_selesai jsonb;
