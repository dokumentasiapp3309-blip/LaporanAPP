-- Persediaan P3. Jalankan SELURUH file di Supabase SQL Editor, setelah 03_permintaan.sql. Aman diulang.
alter table permintaan add column if not exists tanggal_serah date;
alter table permintaan add column if not exists diserahkan_at timestamptz;
alter table permintaan add column if not exists diserahkan_oleh text;

create table if not exists stok_keluar (
  keluar_id uuid primary key default gen_random_uuid(),
  item_id uuid not null references permintaan_item(item_id) on delete cascade,
  stok_id uuid not null references stok_masuk(stok_id),
  jumlah int not null check (jumlah > 0)
);
create index if not exists stok_keluar_item on stok_keluar(item_id);
create index if not exists stok_keluar_stok on stok_keluar(stok_id);

create table if not exists stok_rusak (
  rusak_id uuid primary key default gen_random_uuid(),
  stok_id uuid not null references stok_masuk(stok_id),
  jenis text not null check (jenis in ('RUSAK','USANG')),
  jumlah int not null check (jumlah > 0),
  tanggal date not null,
  keterangan text,
  dicatat_oleh text,
  dibatalkan_at timestamptz
);
create index if not exists stok_rusak_stok on stok_rusak(stok_id);

alter table stok_keluar enable row level security;
alter table stok_rusak enable row level security;

-- p_items: [{"item_id":"uuid","jumlah":3}, ...], semua item pengajuan wajib disertakan.
create or replace function serahkan_permintaan(p_id uuid, p_oleh text, p_tanggal date, p_items jsonb)
returns void language plpgsql as $$
declare
  v_status text; v_diajukan date; v_n int;
  r record; s record; v_butuh int; v_ambil int;
begin
  select status, (diajukan_at at time zone 'Asia/Jakarta')::date into v_status, v_diajukan
    from permintaan where permintaan_id = p_id for update;
  if v_status is distinct from 'DIAJUKAN' then raise exception 'TIDAK_BISA_DISERAHKAN'; end if;
  if p_tanggal is null or p_tanggal < v_diajukan or p_tanggal > (now() at time zone 'Asia/Jakarta')::date then
    raise exception 'TANGGAL_TIDAK_SAH';
  end if;

  if jsonb_typeof(p_items) is distinct from 'array' then raise exception 'ITEM_TIDAK_COCOK'; end if;
  select count(*) into v_n from permintaan_item where permintaan_id = p_id;
  if jsonb_array_length(p_items) <> v_n or v_n <> (
       select count(distinct i.item_id) from jsonb_array_elements(p_items) x
         join permintaan_item i on i.item_id::text = x->>'item_id' and i.permintaan_id = p_id) then
    raise exception 'ITEM_TIDAK_COCOK';
  end if;
  if exists (
       select 1 from jsonb_array_elements(p_items) x
         join permintaan_item i on i.item_id::text = x->>'item_id'
        where case when coalesce(x->>'jumlah','') ~ '^[0-9]{1,9}$'
                   then (x->>'jumlah')::int > i.jumlah_diminta else true end) then
    raise exception 'JUMLAH_TIDAK_SAH';
  end if;
  if not exists (select 1 from jsonb_array_elements(p_items) x where (x->>'jumlah')::int > 0) then
    raise exception 'SERAH_KOSONG';
  end if;

  -- Kunci semua lapisan barang terkait dengan urutan tetap.
  perform 1 from stok_masuk
    where barang_id in (select barang_id from permintaan_item where permintaan_id = p_id)
    order by barang_id, tanggal, urutan, stok_id for update;

  for r in
    select i.item_id, i.barang_id, (x->>'jumlah')::int as jumlah
      from jsonb_array_elements(p_items) x
      join permintaan_item i on i.item_id::text = x->>'item_id'
  loop
    v_butuh := r.jumlah;
    for s in select stok_id, sisa from stok_masuk
              where barang_id = r.barang_id and sisa > 0
              order by tanggal, urutan, stok_id
    loop
      exit when v_butuh = 0;
      v_ambil := least(v_butuh, s.sisa);
      update stok_masuk set sisa = sisa - v_ambil where stok_id = s.stok_id;
      insert into stok_keluar (item_id, stok_id, jumlah) values (r.item_id, s.stok_id, v_ambil);
      v_butuh := v_butuh - v_ambil;
    end loop;
    if v_butuh > 0 then raise exception 'STOK_KURANG'; end if;
    update permintaan_item set jumlah_diserahkan = r.jumlah where item_id = r.item_id;
  end loop;

  update permintaan set status = 'DISERAHKAN', tanggal_serah = p_tanggal,
         diserahkan_at = now(), diserahkan_oleh = p_oleh
   where permintaan_id = p_id;
end $$;

create or replace function batal_serah(p_id uuid)
returns void language plpgsql as $$
declare v_status text;
begin
  select status into v_status from permintaan where permintaan_id = p_id for update;
  if v_status is distinct from 'DISERAHKAN' then raise exception 'TIDAK_BISA_DIBATALKAN'; end if;

  perform 1 from stok_masuk
    where stok_id in (select k.stok_id from stok_keluar k
                        join permintaan_item i on i.item_id = k.item_id
                       where i.permintaan_id = p_id)
    order by barang_id, tanggal, urutan, stok_id for update;

  update stok_masuk m set sisa = m.sisa + t.jumlah
    from (select k.stok_id, sum(k.jumlah)::int as jumlah from stok_keluar k
            join permintaan_item i on i.item_id = k.item_id
           where i.permintaan_id = p_id group by k.stok_id) t
   where m.stok_id = t.stok_id;

  delete from stok_keluar where item_id in (select item_id from permintaan_item where permintaan_id = p_id);
  update permintaan_item set jumlah_diserahkan = null where permintaan_id = p_id;
  update permintaan set status = 'DIAJUKAN', tanggal_serah = null,
         diserahkan_at = null, diserahkan_oleh = null
   where permintaan_id = p_id;
end $$;

create or replace function tandai_rusak(
  p_stok_id uuid, p_jenis text, p_jumlah int, p_tanggal date, p_ket text, p_oleh text
) returns uuid language plpgsql as $$
declare v_sisa int; v_id uuid;
begin
  if p_jumlah is null or p_jumlah <= 0 then raise exception 'JUMLAH_TIDAK_SAH'; end if;
  if p_tanggal is null or p_tanggal > (now() at time zone 'Asia/Jakarta')::date then
    raise exception 'TANGGAL_TIDAK_SAH';
  end if;
  select sisa into v_sisa from stok_masuk where stok_id = p_stok_id for update;
  if v_sisa is null or p_jumlah > v_sisa then raise exception 'STOK_KURANG'; end if;
  update stok_masuk set sisa = sisa - p_jumlah where stok_id = p_stok_id;
  insert into stok_rusak (stok_id, jenis, jumlah, tanggal, keterangan, dicatat_oleh)
  values (p_stok_id, p_jenis, p_jumlah, p_tanggal, p_ket, p_oleh)
  returning rusak_id into v_id;
  return v_id;
end $$;

create or replace function batal_rusak(p_rusak_id uuid)
returns void language plpgsql as $$
declare v_stok uuid; v_jumlah int;
begin
  update stok_rusak set dibatalkan_at = now()
   where rusak_id = p_rusak_id and dibatalkan_at is null
  returning stok_id, jumlah into v_stok, v_jumlah;
  if not found then raise exception 'TIDAK_BISA_DIBATALKAN'; end if;
  update stok_masuk set sisa = sisa + v_jumlah where stok_id = v_stok;
end $$;

revoke execute on function serahkan_permintaan(uuid,text,date,jsonb) from public, anon, authenticated;
revoke execute on function batal_serah(uuid) from public, anon, authenticated;
revoke execute on function tandai_rusak(uuid,text,int,date,text,text) from public, anon, authenticated;
revoke execute on function batal_rusak(uuid) from public, anon, authenticated;
grant execute on function serahkan_permintaan(uuid,text,date,jsonb) to service_role;
grant execute on function batal_serah(uuid) to service_role;
grant execute on function tandai_rusak(uuid,text,int,date,text,text) to service_role;
grant execute on function batal_rusak(uuid) to service_role;

select 'P3 siap' as hasil;
