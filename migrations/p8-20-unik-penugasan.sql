create unique index if not exists uq_penugasan_kegiatan_user
  on public.penugasan_petugas (kegiatan_id, user_id);
