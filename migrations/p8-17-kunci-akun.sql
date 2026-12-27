-- p8-17: kunci akun permanen oleh Admin. Jalankan SESUDAH p8-16, SEBELUM deploy kode. Aman dijalankan ulang.
begin;

alter table public.users
  add column if not exists dikunci_at     timestamptz,
  add column if not exists dikunci_alasan text;

-- Mengunci / membuka kunci juga mencabut sesi yang sedang login.
create or replace function public.naikkan_sesi_versi() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.password_hash is distinct from old.password_hash
     or new.is_aktif is distinct from old.is_aktif
     or new.role_global is distinct from old.role_global
     or new.dikunci_at is distinct from old.dikunci_at then
    new.sesi_versi := old.sesi_versi + 1;
  end if;
  return new;
end $$;

commit;
notify pgrst, 'reload schema';
