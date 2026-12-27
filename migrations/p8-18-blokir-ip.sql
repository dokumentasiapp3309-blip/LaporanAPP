-- p8-18: blokir permanen alamat IP oleh Admin. Jalankan SESUDAH p8-17, SEBELUM deploy kode. Aman dijalankan ulang.
begin;

create table if not exists public.ip_diblokir (
  ip         text primary key,
  alasan     text,
  dibuat_at  timestamptz not null default now(),
  dibuat_oleh uuid references public.users(user_id) on delete set null
);
alter table public.ip_diblokir enable row level security;
grant all on public.ip_diblokir to service_role;

-- Hasil: -1 = diblokir permanen, 0 = boleh, >0 = sisa detik terkunci.
create or replace function public.login_coba_ip(p_ip text) returns int
language plpgsql set search_path = '' as $$
declare r public.login_percobaan;
begin
  if exists (select 1 from public.ip_diblokir d where d.ip = p_ip) then return -1; end if;
  insert into public.login_percobaan as p (kunci, jumlah, sampai)
  values ('ip#' || p_ip, 1, now() + interval '15 minutes')
  on conflict (kunci) do update set
    jumlah = case when p.sampai <= now() then 1 else least(p.jumlah + 1, 31) end,
    sampai = case when p.sampai <= now() or p.jumlah = 29 then now() + interval '15 minutes' else p.sampai end
  returning * into r;
  if r.jumlah <= 30 then return 0; end if;
  return greatest(1, ceil(extract(epoch from (r.sampai - now())))::int);
end $$;

commit;
notify pgrst, 'reload schema';
