-- p8-14: dokumentasi foto umum tanpa sampel (backlog 21). Aman dijalankan ulang.
create table if not exists kategori_dokumentasi (
  kategori_id  uuid primary key default gen_random_uuid(),
  nama         text not null,
  contoh_isian text not null default '',   -- dipisah koma, jadi tombol isian cepat
  urutan       integer not null default 1,
  is_aktif     boolean not null default true,
  created_at   timestamptz not null default now()
);
create unique index if not exists uq_kategori_dokumentasi_nama on kategori_dokumentasi (lower(nama));

create table if not exists dokumentasi_umum (
  dok_umum_id   uuid primary key default gen_random_uuid(),
  kegiatan_id   uuid not null references kegiatan(kegiatan_id) on delete cascade,
  user_id       uuid not null references users(user_id) on delete restrict,
  kategori_id   uuid not null references kategori_dokumentasi(kategori_id) on delete restrict,
  keterangan    text not null check (char_length(keterangan) between 1 and 150),
  drive_file_id text not null,
  mime_type     text not null,
  created_at    timestamptz not null default now()
);
create index if not exists idx_dok_umum_kegiatan on dokumentasi_umum (kegiatan_id, user_id, created_at desc);
create index if not exists idx_dok_umum_kategori on dokumentasi_umum (kategori_id);

alter table kategori_dokumentasi enable row level security;
alter table dokumentasi_umum     enable row level security;

-- Kategori awal, hanya bila tabel masih kosong (perubahan Admin tidak ditimpa).
insert into kategori_dokumentasi (nama, contoh_isian, urutan)
select v.nama, v.contoh, v.urutan
from (values
  ('Perizinan', 'Kantor Desa, Ketua RW, Ketua RT', 1),
  ('Koordinasi / Briefing', '', 2),
  ('Kegiatan Lapangan', '', 3),
  ('Batas Wilayah', '', 4),
  ('Lainnya', '', 5)
) as v(nama, contoh, urutan)
where not exists (select 1 from kategori_dokumentasi);
