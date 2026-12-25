-- 12.1 — Updating SLS: pembagian SLS ke Pencacah dan status pendataan ulang.
-- Jalankan di Supabase SQL Editor SEBELUM deploy kode. Aman dijalankan ulang.
create table if not exists public.updating_sls (
  kegiatan_id uuid not null references public.kegiatan(kegiatan_id) on delete cascade,
  id_sub_sls  text not null,
  -- Penugasan dihapus -> SLS tetap ada tanpa petugas, statusnya tidak hilang.
  tugas_id    uuid references public.penugasan_petugas(tugas_id) on delete set null,
  status      text not null default 'BELUM' check (status in ('BELUM', 'SEDANG', 'SELESAI')),
  status_at   timestamptz,
  status_by   uuid,
  created_at  timestamptz not null default now(),
  primary key (kegiatan_id, id_sub_sls)
);

create index if not exists updating_sls_tugas_idx on public.updating_sls (tugas_id);

-- Sama seperti tabel lain: RLS aktif tanpa policy (hanya service_role di server).
alter table public.updating_sls enable row level security;
