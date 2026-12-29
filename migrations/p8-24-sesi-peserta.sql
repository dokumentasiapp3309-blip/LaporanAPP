-- p8-24: ubah peserta sesi dalam satu transaksi (temuan 200, 201). Jalankan SEBELUM deploy.
create or replace function public.ubah_peserta_sesi(p_sesi uuid, p_tambah uuid[], p_keluar uuid[])
returns void language plpgsql set search_path = public as $$
declare s public.sesi%rowtype;
begin
  select * into s from public.sesi where sesi_id = p_sesi;
  if not found then raise exception 'SESI_TIDAK_ADA'; end if;
  -- Antre per kegiatan agar dua penyimpanan tidak saling mendahului.
  perform pg_advisory_xact_lock(hashtext('sesi_peserta:' || s.kegiatan_id::text));
  delete from public.sesi_peserta where sesi_id = p_sesi and user_id = any(p_keluar);
  -- Pelatihan: satu kelas per peserta.
  if s.kategori::text = 'PELATIHAN' then
    delete from public.sesi_peserta
     where kegiatan_id = s.kegiatan_id and kategori::text = 'PELATIHAN' and sesi_id <> p_sesi and user_id = any(p_tambah);
  end if;
  insert into public.sesi_peserta (sesi_id, user_id, kegiatan_id, kategori)
  select p_sesi, u, s.kegiatan_id, s.kategori from unnest(p_tambah) as u
  on conflict (sesi_id, user_id) do nothing;
end $$;

revoke all on function public.ubah_peserta_sesi(uuid, uuid[], uuid[]) from public, anon, authenticated;
grant execute on function public.ubah_peserta_sesi(uuid, uuid[], uuid[]) to service_role;
