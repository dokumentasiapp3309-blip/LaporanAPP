-- p8-25: ganti / alih / batal sampel dalam satu transaksi (S14 no. 222-226, 231).
-- Jalankan setelah p8-24, SEBELUM deploy kode. Aman diulang.

-- Pemilik cadangan sebelum GANTI, supaya BATAL_GANTI bisa mengembalikannya.
-- Penggantian lama (sebelum p8-25) tidak punya catatan ini, jadi pemiliknya tidak diubah saat dibatalkan.
alter table public.sampel_lapangan
  add column if not exists tugas_dipindah boolean not null default false,
  add column if not exists pemilik_asal_tugas_id uuid references public.penugasan_petugas(tugas_id) on delete set null;

create or replace function public.sampel_ganti(
  p_kegiatan uuid, p_utama uuid, p_cadangan uuid, p_tugas_cadangan uuid, p_alasan text, p_alih boolean)
returns text language plpgsql set search_path = public as $$
declare
  u sampel_lapangan; c sampel_lapangan; v_mode text;
begin
  perform 1 from sampel_lapangan where kegiatan_id = p_kegiatan and sampel_id in (p_utama, p_cadangan) order by sampel_id for update;
  select * into u from sampel_lapangan where kegiatan_id = p_kegiatan and sampel_id = p_utama;
  select * into c from sampel_lapangan where kegiatan_id = p_kegiatan and sampel_id = p_cadangan;
  select mode_cadangan into v_mode from kegiatan where kegiatan_id = p_kegiatan;

  if c.sampel_id is null or c.jenis_sampel <> 'CADANGAN' or c.status_sampel <> 'BELUM'
     or c.menggantikan_sampel_id is not null or c.tugas_id is distinct from p_tugas_cadangan then
    return 'CADANGAN';
  end if;
  if u.sampel_id is null or u.jenis_sampel <> 'UTAMA' then return 'UTAMA'; end if;

  if p_alih then
    if u.status_sampel <> 'NON_RESPON' or u.tugas_id is null then return 'UTAMA'; end if;
    if c.tugas_id is null or c.tugas_id = u.tugas_id then return 'CADANGAN'; end if;
    update sampel_lapangan set menggantikan_sampel_id = p_utama, dialihkan_dari_tugas_id = u.tugas_id,
      updated_at = now() where sampel_id = p_cadangan;
    update sampel_lapangan set status_sampel = 'DIGANTI',
      catatan_petugas = nullif(btrim(regexp_replace(coalesce(catatan_petugas, ''), '^\[CADANGAN HABIS\]', '')), ''),
      updated_at = now() where sampel_id = p_utama;
  else
    if u.status_sampel not in ('BELUM', 'NON_RESPON') then return 'UTAMA'; end if;
    if v_mode = 'GLOBAL_KAB' and c.tugas_id is not null and u.tugas_id is not null and c.tugas_id <> u.tugas_id then
      return 'CADANGAN';
    end if;
    update sampel_lapangan set menggantikan_sampel_id = p_utama,
      tugas_dipindah = (u.tugas_id is not null and c.tugas_id is distinct from u.tugas_id),
      pemilik_asal_tugas_id = c.tugas_id,
      tugas_id = coalesce(u.tugas_id, c.tugas_id),
      updated_at = now() where sampel_id = p_cadangan;
    update sampel_lapangan set status_sampel = 'DIGANTI', alasan_non_respon = p_alasan, updated_at = now()
      where sampel_id = p_utama;
  end if;
  return 'OK';
end;
$$;

create or replace function public.sampel_batal_ganti(p_kegiatan uuid, p_utama uuid, p_boleh_alih boolean, p_hanya_alih boolean)
returns text language plpgsql set search_path = public as $$
declare
  u sampel_lapangan; n int; n_alih int; n_diproses int;
begin
  perform 1 from sampel_lapangan where kegiatan_id = p_kegiatan
    and (sampel_id = p_utama or menggantikan_sampel_id = p_utama) order by sampel_id for update;
  select * into u from sampel_lapangan where kegiatan_id = p_kegiatan and sampel_id = p_utama;
  if u.sampel_id is null or u.status_sampel <> 'DIGANTI' then return 'STATUS'; end if;

  select count(*), count(dialihkan_dari_tugas_id), count(*) filter (where status_sampel in ('BERHASIL', 'NON_RESPON'))
    into n, n_alih, n_diproses
    from sampel_lapangan where kegiatan_id = p_kegiatan and menggantikan_sampel_id = p_utama;
  if p_hanya_alih and (n = 0 or n_alih < n) then return 'BUKAN_ALIH'; end if;
  if n_alih > 0 and not p_boleh_alih then return 'ALIH_TERKUNCI'; end if;
  if n_diproses > 0 then return 'DIPROSES'; end if;

  update sampel_lapangan set
    menggantikan_sampel_id = null, dialihkan_dari_tugas_id = null,
    tugas_id = case when tugas_dipindah then pemilik_asal_tugas_id else tugas_id end,
    tugas_dipindah = false, pemilik_asal_tugas_id = null, updated_at = now()
    where kegiatan_id = p_kegiatan and menggantikan_sampel_id = p_utama;
  update sampel_lapangan set status_sampel = 'BELUM', alasan_non_respon = null, updated_at = now()
    where sampel_id = p_utama;
  return 'OK';
end;
$$;

-- Impor mode GANTI: tolak juga bila sampel lama sudah punya foto (sampel_foto ikut terhapus oleh cascade).
create or replace function public.ganti_sampel_hapus_lama(p_kegiatan uuid, p_ids uuid[])
returns integer language plpgsql set search_path = public as $$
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
  if exists (
    select 1 from sampel_foto f join sampel_lapangan s on s.sampel_id = f.sampel_id
    where s.kegiatan_id = p_kegiatan and s.sampel_id = any(p_ids)
  ) then
    raise exception 'SAMPEL_SUDAH_BERFOTO';
  end if;
  delete from sampel_lapangan where kegiatan_id = p_kegiatan and sampel_id = any(p_ids);
  get diagnostics n = row_count;
  return n;
end;
$$;

revoke all on function public.sampel_ganti(uuid, uuid, uuid, uuid, text, boolean) from public, anon, authenticated;
revoke all on function public.sampel_batal_ganti(uuid, uuid, boolean, boolean) from public, anon, authenticated;
revoke all on function public.ganti_sampel_hapus_lama(uuid, uuid[]) from public, anon, authenticated;
grant execute on function public.sampel_ganti(uuid, uuid, uuid, uuid, text, boolean) to service_role;
grant execute on function public.sampel_batal_ganti(uuid, uuid, boolean, boolean) to service_role;
grant execute on function public.ganti_sampel_hapus_lama(uuid, uuid[]) to service_role;

-- Cek data lama (hanya membaca). Baris yang muncul perlu dirapikan lewat aplikasi.
-- 221: sampel milik selain Pencacah:
--   select s.kegiatan_id, s.nama_responden, p.status_tugas from sampel_lapangan s
--   join penugasan_petugas p on p.tugas_id = s.tugas_id where p.status_tugas <> 'PENDATAAN';
-- 222: pengganti tanpa petugas:
--   select kegiatan_id, nama_responden from sampel_lapangan where menggantikan_sampel_id is not null and tugas_id is null;
