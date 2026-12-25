-- 11.2a — Gelombang pada sesi. Jalankan SEBELUM deploy kode. Aman dijalankan ulang.
begin;
do $$
begin
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'sesi' and column_name = 'gelombang') then
    alter table public.sesi add column gelombang text not null default '';
    -- Belum ada UI ubah sesi sebelum ini: semua sesi tunggal = salinan p8-9, jadi kembali mengikuti kegiatan.
    update public.sesi s set tgl_mulai = null, tgl_selesai = null, lokasi = ''
    where not exists (select 1 from public.sesi o
                      where o.kegiatan_id = s.kegiatan_id and o.kategori = s.kategori and o.sesi_id <> s.sesi_id);
  end if;
end $$;
create unique index if not exists sesi_kombinasi_idx
  on public.sesi (kegiatan_id, lower(gelombang), lower(lokasi), lower(kelas)) where kategori = 'PELATIHAN';
commit;
notify pgrst, 'reload schema';
