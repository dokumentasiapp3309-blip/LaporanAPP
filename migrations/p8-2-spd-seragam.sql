-- p8-2: UI.3 SPD seragam. Lepas batasan/indeks UNIK yang menyangkut no_spd pada laporan_perjadin (bila ada).
-- Aman diulang; bila tidak ada batasan, tidak mengubah apa pun. Keunikan mode pola tetap diperiksa API.
do $$
declare r record;
begin
  for r in
    select i.indexrelid::regclass as idx, c.conname
    from pg_index i
    left join pg_constraint c on c.conindid = i.indexrelid and c.conrelid = i.indrelid
    where i.indrelid = 'public.laporan_perjadin'::regclass
      and i.indisunique and not i.indisprimary
      and pg_get_indexdef(i.indexrelid) ilike '%no_spd%'
  loop
    if r.conname is not null then
      execute format('alter table public.laporan_perjadin drop constraint %I', r.conname);
    else
      execute format('drop index %s', r.idx);
    end if;
    raise notice 'dilepas: %', coalesce(r.conname::text, r.idx::text);
  end loop;
end $$;
