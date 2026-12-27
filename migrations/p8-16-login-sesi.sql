-- p8-16 (review S01 no. 14 & 15). Jalankan di Supabase SQL Editor SEBELUM deploy kode. Aman dijalankan ulang.
begin;

-- 15) Sesi juga dicabut bila role_global berubah (sebelumnya hanya password / status aktif).
create or replace function public.naikkan_sesi_versi() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.password_hash is distinct from old.password_hash
     or new.is_aktif is distinct from old.is_aktif
     or new.role_global is distinct from old.role_global then
    new.sesi_versi := old.sesi_versi + 1;
  end if;
  return new;
end $$;

-- 14) Batas per IP: 30 login GAGAL per 15 menit (login berhasil mengembalikan jatahnya).
-- Hasil: 0 = boleh, >0 = sisa detik terkunci.
create or replace function public.login_coba_ip(p_ip text) returns int
language plpgsql set search_path = '' as $$
declare r public.login_percobaan;
begin
  insert into public.login_percobaan as p (kunci, jumlah, sampai)
  values ('ip#' || p_ip, 1, now() + interval '15 minutes')
  on conflict (kunci) do update set
    jumlah = case when p.sampai <= now() then 1 else least(p.jumlah + 1, 31) end,
    sampai = case when p.sampai <= now() or p.jumlah = 29 then now() + interval '15 minutes' else p.sampai end
  returning * into r;
  if r.jumlah <= 30 then return 0; end if;
  return greatest(1, ceil(extract(epoch from (r.sampai - now())))::int);
end $$;

create or replace function public.login_kembalikan_ip(p_ip text) returns void
language sql set search_path = '' as $$
  update public.login_percobaan set jumlah = greatest(jumlah - 1, 0)
  where kunci = 'ip#' || p_ip and jumlah <= 30;
$$;

revoke all on function public.login_coba_ip(text), public.login_kembalikan_ip(text) from public, anon, authenticated;
grant execute on function public.login_coba_ip(text), public.login_kembalikan_ip(text) to service_role;

commit;
notify pgrst, 'reload schema';
