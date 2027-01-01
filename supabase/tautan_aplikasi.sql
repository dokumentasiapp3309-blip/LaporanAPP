-- Jalankan sekali di Supabase > SQL Editor.
create table if not exists public.tautan_aplikasi (
  tautan_id   uuid primary key default gen_random_uuid(),
  nama        text not null check (char_length(nama) between 1 and 40),
  url         text not null check (url like 'https://%' and char_length(url) <= 500),
  keterangan  text check (char_length(keterangan) <= 100),
  urutan      integer not null default 0,
  is_aktif    boolean not null default true,
  dibuat_pada timestamptz not null default now()
);
-- Tanpa policy: hanya server (service role) yang bisa membaca/menulis.
alter table public.tautan_aplikasi enable row level security;
