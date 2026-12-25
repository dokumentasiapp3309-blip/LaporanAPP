-- 11.1 — Jenis pertemuan, sesi, peserta sesi, dan pemindahan data pelatihan lama.
-- Jalankan di Supabase SQL Editor SEBELUM deploy kode. Aman dijalankan ulang.
begin;

-- kategori menentukan letak sesi: PELATIHAN = tab 1, EVALUASI = tab Lapangan.
create table if not exists public.jenis_pertemuan (
  jenis_pertemuan_id uuid primary key default gen_random_uuid(),
  nama        text not null check (btrim(nama) <> ''),
  kategori    text not null check (kategori in ('PELATIHAN', 'EVALUASI')),
  is_aktif    boolean not null default true,
  created_at  timestamptz not null default now(),
  unique (jenis_pertemuan_id, kategori)
);
create unique index if not exists jenis_pertemuan_nama_idx on public.jenis_pertemuan (lower(nama));

create table if not exists public.sesi (
  sesi_id     uuid primary key default gen_random_uuid(),
  kegiatan_id uuid not null references public.kegiatan(kegiatan_id) on delete cascade,
  jenis_pertemuan_id uuid not null,
  kategori    text not null,
  tgl_mulai   date,
  tgl_selesai date,
  lokasi      text not null default '',
  kelas       text not null default '',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  -- Kategori sesi selalu sama dengan kategori jenisnya.
  foreign key (jenis_pertemuan_id, kategori)
    references public.jenis_pertemuan (jenis_pertemuan_id, kategori),
  unique (sesi_id, kegiatan_id, kategori)
);
create index if not exists sesi_kegiatan_idx on public.sesi (kegiatan_id);

create table if not exists public.sesi_peserta (
  sesi_id     uuid not null,
  user_id     uuid not null references public.users(user_id) on delete cascade,
  kegiatan_id uuid not null,
  kategori    text not null,
  primary key (sesi_id, user_id),
  foreign key (sesi_id, kegiatan_id, kategori)
    references public.sesi (sesi_id, kegiatan_id, kategori) on delete cascade
);
-- Satu peserta hanya satu kelas pelatihan per kegiatan.
create unique index if not exists sesi_peserta_satu_kelas_idx
  on public.sesi_peserta (kegiatan_id, user_id) where kategori = 'PELATIHAN';

-- NULL = milik sesi pertama. Sesi yang masih punya dokumen tidak bisa dihapus.
alter table public.dokumen_kegiatan
  add column if not exists sesi_id uuid references public.sesi(sesi_id);

alter table public.jenis_pertemuan enable row level security;
alter table public.sesi enable row level security;
alter table public.sesi_peserta enable row level security;

-- Jenis awal (hanya bila kategorinya masih kosong, jadi nama yang diubah Admin tidak dibuat ulang).
insert into public.jenis_pertemuan (nama, kategori)
select v.nama, v.kategori
from (values ('Pelatihan', 'PELATIHAN'), ('Rapat Evaluasi', 'EVALUASI')) as v(nama, kategori)
where not exists (select 1 from public.jenis_pertemuan j where j.kategori = v.kategori);

-- Data lama -> sesi pelatihan pertama (hanya kegiatan Lapangan yang ada pelatihannya).
insert into public.sesi (kegiatan_id, jenis_pertemuan_id, kategori, tgl_mulai, tgl_selesai, lokasi)
select k.kegiatan_id, j.jenis_pertemuan_id, j.kategori, k.tgl_mulai, k.tgl_selesai, k.lokasi_pelatihan
from public.kegiatan k
cross join lateral (
  select jenis_pertemuan_id, kategori from public.jenis_pertemuan
  where kategori = 'PELATIHAN' order by created_at, jenis_pertemuan_id limit 1
) j
where k.tipe_kegiatan = 'LAPANGAN' and k.ada_pelatihan
  and not exists (select 1 from public.sesi s where s.kegiatan_id = k.kegiatan_id and s.kategori = 'PELATIHAN');

-- Dokumen tahap 1 (Pelatihan) -> sesi pertama.
update public.dokumen_kegiatan d
set sesi_id = (
  select s.sesi_id from public.sesi s
  where s.kegiatan_id = d.kegiatan_id and s.kategori = 'PELATIHAN'
  order by s.created_at, s.sesi_id limit 1
)
from public.master_jenis_upload u
where u.jenis_id = d.jenis_id and u.tahap = 1 and d.sesi_id is null;

commit;

notify pgrst, 'reload schema';
