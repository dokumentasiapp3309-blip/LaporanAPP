-- p8-5: profil mitra (backlog 06 / MT.1). Aman dijalankan ulang.
create table if not exists mitra_profil (
  user_id          uuid primary key references users(user_id) on delete cascade,
  domisili_dalam   boolean,
  prov_kode        text,
  kab_kode         text,
  kec_kode         text,
  desa_kode        text,
  prov_nama        text,
  kab_nama         text,
  kec_nama         text,
  desa_nama        text,
  alamat_detail    text,
  tempat_lahir     text,
  tgl_lahir        date,
  jenis_kelamin    text check (jenis_kelamin in ('L','P')),
  status_kawin     text check (status_kawin in ('BELUM_KAWIN','KAWIN','CERAI_HIDUP','CERAI_MATI')),
  pendidikan       text check (pendidikan in ('TIDAK_TAMAT_SD','SD','SMP','SMA','DIPLOMA','S1','S2','S3')),
  pekerjaan        text,
  no_telp          text,
  email            text,
  posisi           text,
  punya_motor      boolean,
  bisa_motor       boolean,
  punya_hp_android boolean,
  punya_laptop     boolean,
  pengalaman_capi  boolean,
  diubah_mitra_at  timestamptz,           -- terakhir diubah mitra sendiri (dipakai perbandingan impor)
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

-- Tahun keikutsertaan mitra (diisi impor tahunan).
create table if not exists mitra_tahun (
  user_id uuid not null references users(user_id) on delete cascade,
  tahun   integer not null check (tahun between 2000 and 2100),
  primary key (user_id, tahun)
);

alter table mitra_profil enable row level security;
alter table mitra_tahun  enable row level security;
