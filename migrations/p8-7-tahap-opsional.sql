-- 10.1 — Tahap opsional. Aman dijalankan ulang; kegiatan lama: pelatihan & translok aktif, updating mati.
alter table public.kegiatan
  add column if not exists ada_pelatihan boolean not null default true,
  add column if not exists ada_translok  boolean not null default true,
  add column if not exists ada_updating  boolean not null default false;

notify pgrst, 'reload schema';
