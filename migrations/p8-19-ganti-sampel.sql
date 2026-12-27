-- p8-19: hapus sampel lama saat impor mode GANTI dalam satu transaksi (S03 no. 56).
-- Jalankan setelah p8-18, SEBELUM deploy kode. Aman diulang.
create or replace function public.ganti_sampel_hapus_lama(p_kegiatan uuid, p_ids uuid[])
returns integer
language plpgsql
set search_path = public
as $$
declare
  n integer;
begin
  perform 1 from sampel_lapangan where kegiatan_id = p_kegiatan and sampel_id = any(p_ids) for update;
  if exists (
    select 1 from sampel_lapangan
    where kegiatan_id = p_kegiatan and sampel_id = any(p_ids)
      and (status_sampel <> 'BELUM' or menggantikan_sampel_id is not null)
  ) then
    raise exception 'SAMPEL_SUDAH_DIPROSES';
  end if;
  delete from sampel_lapangan where kegiatan_id = p_kegiatan and sampel_id = any(p_ids);
  get diagnostics n = row_count;
  return n;
end;
$$;
revoke all on function public.ganti_sampel_hapus_lama(uuid, uuid[]) from public, anon, authenticated;
grant execute on function public.ganti_sampel_hapus_lama(uuid, uuid[]) to service_role;
