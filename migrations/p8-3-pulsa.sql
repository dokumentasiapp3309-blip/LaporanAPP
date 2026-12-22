-- PL.1 Bukti transfer pulsa. Default MATI. Jalankan setelah p8-2-spd-seragam.sql, SEBELUM deploy.
alter table kegiatan
  add column if not exists pulsa_pelatihan boolean not null default false,
  add column if not exists pulsa_lapangan boolean not null default false,
  add column if not exists pulsa_pelatihan_tugas text[] not null default '{PENDATAAN}',
  add column if not exists pulsa_pelatihan_pegawai text[] not null default '{MITRA}',
  add column if not exists pulsa_lapangan_tugas text[] not null default '{PENDATAAN}',
  add column if not exists pulsa_lapangan_pegawai text[] not null default '{MITRA}';

create table if not exists pulsa_bukti (
  bukti_id uuid primary key default gen_random_uuid(),
  kegiatan_id uuid not null references kegiatan(kegiatan_id),
  user_id uuid not null references users(user_id),
  termin text not null check (termin in ('PELATIHAN','LAPANGAN')),
  urutan smallint not null check (urutan between 1 and 3),
  drive_file_id text not null,
  drive_url text not null,
  created_at timestamptz not null default now(),
  unique (kegiatan_id, termin, user_id, urutan)
);

-- Pengecualian manual: ikut=true ditambahkan, ikut=false dikeluarkan.
create table if not exists pulsa_peserta (
  kegiatan_id uuid not null references kegiatan(kegiatan_id) on delete cascade,
  termin text not null check (termin in ('PELATIHAN','LAPANGAN')),
  user_id uuid not null references users(user_id) on delete cascade,
  ikut boolean not null,
  primary key (kegiatan_id, termin, user_id)
);

alter table pulsa_bukti enable row level security;
alter table pulsa_peserta enable row level security;
