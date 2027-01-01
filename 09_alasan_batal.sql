-- Persediaan T21: alasan, pembatal, dan waktu batal pengajuan.
-- Jalankan di Supabase SQL Editor sesudah 08_stok_minimum.sql, SEBELUM deploy kode. Aman diulang.
alter table permintaan add column if not exists alasan_batal text;
alter table permintaan add column if not exists dibatalkan_oleh text;
alter table permintaan add column if not exists dibatalkan_at timestamptz;

-- Pengajuan yang sudah batal: diubah_at diisi saat dibatalkan. Pembatal dan alasannya tidak tercatat.
update permintaan set dibatalkan_at = coalesce(diubah_at, diajukan_at)
 where status = 'BATAL' and dibatalkan_at is null;

select 'Alasan batal siap' as hasil;
