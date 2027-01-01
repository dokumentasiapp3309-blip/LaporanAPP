-- Persediaan P4. Jalankan SELURUH file di Supabase SQL Editor, setelah 04_serah.sql. Aman diulang.
alter table pengaturan_persediaan add column if not exists kepala_id text;
-- Waktu pencatatan, untuk membatasi batal opname. Baris lama terisi waktu file ini pertama dijalankan.
alter table stok_masuk add column if not exists dibuat_at timestamptz not null default now();
alter table stok_rusak add column if not exists dibuat_at timestamptz not null default now();

create table if not exists opname (
  opname_id uuid primary key default gen_random_uuid(),
  tanggal date not null,
  status text not null default 'DRAF' check (status in ('DRAF','SELESAI','BATAL')),
  nomor_ba text, tanggal_ttd date,
  kepala_nama text, kepala_nip text, pengelola_nama text, pengelola_nip text,
  dibuat_oleh text, dibuat_at timestamptz not null default now(), selesai_at timestamptz
);
create unique index if not exists opname_satu_draf on opname(status) where status = 'DRAF';

create table if not exists opname_item (
  opname_id uuid not null references opname(opname_id) on delete cascade,
  barang_id uuid not null references barang(barang_id),
  harga bigint not null,
  nama text not null, satuan text not null, kelompok text not null,
  buku_siap int not null, buku_rusak int not null, buku_usang int not null,
  fisik_siap int check (fisik_siap >= 0),       -- null = belum dihitung
  fisik_rusak int check (fisik_rusak >= 0),
  fisik_usang int check (fisik_usang >= 0),
  alasan text,
  primary key (opname_id, barang_id, harga)
);

-- Penyesuaian (bertanda), berlaku pada tanggal opname.
create table if not exists opname_sesuai (
  sesuai_id uuid primary key default gen_random_uuid(),
  opname_id uuid not null references opname(opname_id) on delete cascade,
  stok_id uuid not null references stok_masuk(stok_id),
  kondisi text not null check (kondisi in ('SIAP','RUSAK','USANG')),
  jumlah int not null check (jumlah <> 0)
);
create index if not exists opname_sesuai_stok on opname_sesuai(stok_id);

-- Penghapusan barang rusak/usang.
create table if not exists stok_hapus (
  hapus_id uuid primary key default gen_random_uuid(),
  stok_id uuid not null references stok_masuk(stok_id),
  jenis text not null check (jenis in ('RUSAK','USANG')),
  jumlah int not null check (jumlah > 0),
  tanggal date not null, nomor text not null, dicatat_oleh text,
  dibuat_at timestamptz not null default now()
);
create index if not exists stok_hapus_stok on stok_hapus(stok_id);

alter table opname enable row level security;
alter table opname_item enable row level security;
alter table opname_sesuai enable row level security;
alter table stok_hapus enable row level security;

-- Saldo rusak/usang satu lapisan pada akhir hari p_t.
create or replace function saldo_rusak(p_stok uuid, p_jenis text, p_t date)
returns int language sql stable as $$
  select (
    coalesce((select sum(jumlah) from stok_rusak
               where stok_id = p_stok and jenis = p_jenis and dibatalkan_at is null and tanggal <= p_t), 0)
  + coalesce((select sum(s.jumlah) from opname_sesuai s join opname o using (opname_id)
               where s.stok_id = p_stok and s.kondisi = p_jenis and o.status = 'SELESAI' and o.tanggal <= p_t), 0)
  - coalesce((select sum(jumlah) from stok_hapus
               where stok_id = p_stok and jenis = p_jenis and tanggal <= p_t), 0))::int
$$;

-- Stok buku per lapisan pada akhir hari p_t.
create or replace function buku_lapisan(p_t date)
returns table (stok_id uuid, barang_id uuid, harga bigint, siap int, rusak int, usang int)
language sql stable as $$
  select m.stok_id, m.barang_id, m.harga,
    (m.jumlah
     - coalesce((select sum(k.jumlah) from stok_keluar k
                   join permintaan_item i on i.item_id = k.item_id
                   join permintaan p on p.permintaan_id = i.permintaan_id
                  where k.stok_id = m.stok_id and p.tanggal_serah <= p_t), 0)
     - coalesce((select sum(r.jumlah) from stok_rusak r
                  where r.stok_id = m.stok_id and r.dibatalkan_at is null and r.tanggal <= p_t), 0)
     + coalesce((select sum(s.jumlah) from opname_sesuai s join opname o using (opname_id)
                  where s.stok_id = m.stok_id and s.kondisi = 'SIAP'
                    and o.status = 'SELESAI' and o.tanggal <= p_t), 0))::int,
    saldo_rusak(m.stok_id, 'RUSAK', p_t),
    saldo_rusak(m.stok_id, 'USANG', p_t)
  from stok_masuk m
  where m.tanggal <= p_t
$$;

-- Satu baris per barang per harga (baris BA).
create or replace function buku_stok(p_t date)
returns table (barang_id uuid, harga bigint, nama text, satuan text, kelompok text, siap int, rusak int, usang int)
language sql stable as $$
  select b.barang_id, l.harga, b.nama, b.satuan, b.kelompok,
         sum(l.siap)::int, sum(l.rusak)::int, sum(l.usang)::int
    from buku_lapisan(p_t) l join barang b on b.barang_id = l.barang_id
   group by b.barang_id, l.harga
$$;

-- Samakan angka buku draf dengan stok terkini. true = ada yang berubah. Isian fisik dipertahankan.
create or replace function segarkan_opname(p_id uuid)
returns boolean language plpgsql as $$
declare v_t date; v_ubah int; v_baru int;
begin
  select tanggal into v_t from opname where opname_id = p_id;
  update opname_item i set buku_siap = b.siap, buku_rusak = b.rusak, buku_usang = b.usang,
         fisik_rusak = case when i.fisik_rusak = i.buku_rusak then b.rusak else i.fisik_rusak end,
         fisik_usang = case when i.fisik_usang = i.buku_usang then b.usang else i.fisik_usang end
    from buku_stok(v_t) b
   where i.opname_id = p_id and i.barang_id = b.barang_id and i.harga = b.harga
     and (i.buku_siap, i.buku_rusak, i.buku_usang) is distinct from (b.siap, b.rusak, b.usang);
  get diagnostics v_ubah = row_count;
  -- Barang dengan stok buku 0 langsung terisi 0.
  insert into opname_item (opname_id, barang_id, harga, nama, satuan, kelompok,
                           buku_siap, buku_rusak, buku_usang, fisik_siap, fisik_rusak, fisik_usang)
  select p_id, barang_id, harga, nama, satuan, kelompok, siap, rusak, usang,
         case when siap = 0 and rusak = 0 and usang = 0 then 0 end, rusak, usang
    from buku_stok(v_t)
  on conflict do nothing;
  get diagnostics v_baru = row_count;
  return v_ubah + v_baru > 0;
end $$;

create or replace function buat_opname(p_tanggal date, p_oleh text)
returns uuid language plpgsql as $$
declare v_id uuid;
begin
  if p_tanggal is null or p_tanggal > (now() at time zone 'Asia/Jakarta')::date
     or p_tanggal <= coalesce((select max(tanggal) from opname where status = 'SELESAI'), date '1900-01-01') then
    raise exception 'TANGGAL_TIDAK_SAH';
  end if;
  begin
    insert into opname (tanggal, dibuat_oleh) values (p_tanggal, p_oleh) returning opname_id into v_id;
  exception when unique_violation then raise exception 'DRAF_SUDAH_ADA';
  end;
  perform segarkan_opname(v_id);
  return v_id;
end $$;

-- p_items: [{"barang_id","harga","fisik_siap","fisik_rusak","fisik_usang","alasan"}]; boleh sebagian.
create or replace function simpan_opname(p_id uuid, p_items jsonb)
returns void language plpgsql as $$
declare v_status text; v_n int;
begin
  select status into v_status from opname where opname_id = p_id for update;
  if v_status is distinct from 'DRAF' then raise exception 'TIDAK_BISA_DIUBAH'; end if;
  if jsonb_typeof(p_items) is distinct from 'array' then raise exception 'ITEM_TIDAK_COCOK'; end if;
  if exists (select 1 from jsonb_array_elements(p_items) x,
               unnest(array[x->>'fisik_siap', x->>'fisik_rusak', x->>'fisik_usang']) v
              where v is not null and v !~ '^[0-9]{1,9}$') then
    raise exception 'JUMLAH_TIDAK_SAH';
  end if;
  update opname_item i set
         fisik_siap = (x->>'fisik_siap')::int,
         fisik_rusak = (x->>'fisik_rusak')::int,
         fisik_usang = (x->>'fisik_usang')::int,
         alasan = nullif(trim(x->>'alasan'), '')
    from jsonb_array_elements(p_items) x
   where i.opname_id = p_id and i.barang_id = (x->>'barang_id')::uuid and i.harga = (x->>'harga')::bigint;
  get diagnostics v_n = row_count;
  if v_n <> jsonb_array_length(p_items) then raise exception 'ITEM_TIDAK_COCOK'; end if;
end $$;

-- Hasil: 'OK', atau 'STOK_BERUBAH' (angka buku sudah diperbarui; muat ulang dan periksa lagi).
create or replace function selesaikan_opname(p_id uuid, p_nomor text, p_tanggal_ttd date)
returns text language plpgsql as $$
declare
  o opname%rowtype; r record; s record; v_nama text;
  v_butuh int; v_ambil int; v_delta int; v_jenis text; v_stok uuid;
  v_knama text; v_knip text; v_pnama text; v_pnip text;
begin
  select * into o from opname where opname_id = p_id for update;
  if o.status is distinct from 'DRAF' then raise exception 'TIDAK_BISA_DIUBAH'; end if;
  if trim(coalesce(p_nomor, '')) = '' then raise exception 'NOMOR_KOSONG'; end if;
  if p_tanggal_ttd is null or p_tanggal_ttd < o.tanggal then raise exception 'TANGGAL_TIDAK_SAH'; end if;

  -- Tahan semua perubahan stok sampai selesai.
  lock table stok_masuk, stok_rusak, stok_hapus in exclusive mode;
  if segarkan_opname(p_id) then return 'STOK_BERUBAH'; end if;

  select nama into v_nama from opname_item
   where opname_id = p_id and (fisik_siap is null or fisik_rusak is null or fisik_usang is null)
   order by nama limit 1;
  if found then raise exception 'BELUM_DIHITUNG: %', v_nama; end if;
  select nama into v_nama from opname_item
   where opname_id = p_id and alasan is null
     and (fisik_siap, fisik_rusak, fisik_usang) is distinct from (buku_siap, buku_rusak, buku_usang)
   order by nama limit 1;
  if found then raise exception 'ALASAN_WAJIB: %', v_nama; end if;

  select u.nama_lengkap, coalesce(u.id_pegawai, '') into v_knama, v_knip
    from pengaturan_persediaan a join users u on u.user_id::text = a.kepala_id where a.id = 1;
  select u.nama_lengkap, coalesce(u.id_pegawai, '') into v_pnama, v_pnip
    from pengaturan_persediaan a join users u on u.user_id::text = a.pengelola_ttd_id where a.id = 1;
  if v_knama is null or v_pnama is null then raise exception 'PENANDA_TANGAN_KOSONG'; end if;

  -- Barang siap pakai.
  for r in select * from opname_item where opname_id = p_id and fisik_siap <> buku_siap loop
    v_delta := r.fisik_siap - r.buku_siap;
    if v_delta > 0 then
      select stok_id into v_stok from stok_masuk
       where barang_id = r.barang_id and harga = r.harga and tanggal <= o.tanggal
       order by tanggal desc, urutan desc, stok_id desc limit 1;
      update stok_masuk set sisa = sisa + v_delta where stok_id = v_stok;
      insert into opname_sesuai (opname_id, stok_id, kondisi, jumlah) values (p_id, v_stok, 'SIAP', v_delta);
    else
      v_butuh := -v_delta;
      for s in select stok_id, sisa from stok_masuk
                where barang_id = r.barang_id and harga = r.harga and tanggal <= o.tanggal and sisa > 0
                order by tanggal, urutan, stok_id
      loop
        exit when v_butuh = 0;
        v_ambil := least(v_butuh, s.sisa);
        update stok_masuk set sisa = sisa - v_ambil where stok_id = s.stok_id;
        insert into opname_sesuai (opname_id, stok_id, kondisi, jumlah) values (p_id, s.stok_id, 'SIAP', -v_ambil);
        v_butuh := v_butuh - v_ambil;
      end loop;
      if v_butuh > 0 then raise exception 'STOK_KURANG: %', r.nama; end if;
    end if;
  end loop;

  -- Rusak dan usang: hanya saldo rusak/usang yang berubah.
  foreach v_jenis in array array['RUSAK','USANG'] loop
    for r in
      select barang_id, harga, nama,
             case v_jenis when 'RUSAK' then fisik_rusak - buku_rusak else fisik_usang - buku_usang end as delta
        from opname_item where opname_id = p_id
    loop
      continue when r.delta = 0;
      if r.delta > 0 then
        select stok_id into v_stok from stok_masuk
         where barang_id = r.barang_id and harga = r.harga and tanggal <= o.tanggal
         order by tanggal desc, urutan desc, stok_id desc limit 1;
        insert into opname_sesuai (opname_id, stok_id, kondisi, jumlah) values (p_id, v_stok, v_jenis, r.delta);
      else
        v_butuh := -r.delta;
        for s in select stok_id,
                        least(saldo_rusak(stok_id, v_jenis, o.tanggal), saldo_rusak(stok_id, v_jenis, 'infinity')) as saldo
                   from stok_masuk
                  where barang_id = r.barang_id and harga = r.harga and tanggal <= o.tanggal
                  order by tanggal, urutan, stok_id
        loop
          exit when v_butuh = 0;
          continue when s.saldo <= 0;
          v_ambil := least(v_butuh, s.saldo);
          insert into opname_sesuai (opname_id, stok_id, kondisi, jumlah) values (p_id, s.stok_id, v_jenis, -v_ambil);
          v_butuh := v_butuh - v_ambil;
        end loop;
        if v_butuh > 0 then raise exception 'STOK_KURANG: %', r.nama; end if;
      end if;
    end loop;
  end loop;

  update opname set status = 'SELESAI', selesai_at = now(), nomor_ba = trim(p_nomor), tanggal_ttd = p_tanggal_ttd,
         kepala_nama = v_knama, kepala_nip = v_knip, pengelola_nama = v_pnama, pengelola_nip = v_pnip
   where opname_id = p_id;
  return 'OK';
end $$;

create or replace function batal_opname(p_id uuid)
returns void language plpgsql as $$
declare o opname%rowtype;
begin
  select * into o from opname where opname_id = p_id for update;
  if o.status = 'SELESAI' then
    lock table stok_masuk, stok_rusak, stok_hapus in exclusive mode;
    if exists (select 1 from opname where status = 'SELESAI' and tanggal > o.tanggal)
       or exists (select 1 from permintaan where diserahkan_at > o.selesai_at)
       or exists (select 1 from stok_masuk where dibuat_at > o.selesai_at)
       or exists (select 1 from stok_rusak where dibuat_at > o.selesai_at or dibatalkan_at > o.selesai_at)
       or exists (select 1 from stok_hapus where dibuat_at > o.selesai_at) then
      raise exception 'TIDAK_BISA_DIBATALKAN';
    end if;
    update stok_masuk m set sisa = m.sisa - t.jumlah
      from (select stok_id, sum(jumlah)::int as jumlah from opname_sesuai
             where opname_id = p_id and kondisi = 'SIAP' group by stok_id) t
     where m.stok_id = t.stok_id;
  elsif o.status is distinct from 'DRAF' then
    raise exception 'TIDAK_BISA_DIBATALKAN';
  end if;
  update opname set status = 'BATAL' where opname_id = p_id;
end $$;

-- p_items: [{"stok_id","jenis","jumlah"}]
create or replace function hapus_rusak(p_items jsonb, p_tanggal date, p_nomor text, p_oleh text)
returns void language plpgsql as $$
declare r record;
begin
  if p_tanggal is null or p_tanggal > (now() at time zone 'Asia/Jakarta')::date then
    raise exception 'TANGGAL_TIDAK_SAH';
  end if;
  if trim(coalesce(p_nomor, '')) = '' then raise exception 'NOMOR_KOSONG'; end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'ITEM_TIDAK_COCOK';
  end if;
  if exists (select 1 from jsonb_array_elements(p_items) x
              where coalesce(x->>'jumlah', '') !~ '^[1-9][0-9]{0,8}$') then
    raise exception 'JUMLAH_TIDAK_SAH';
  end if;
  lock table stok_hapus in exclusive mode;
  for r in select (x->>'stok_id')::uuid as stok_id, x->>'jenis' as jenis, (x->>'jumlah')::int as jumlah
             from jsonb_array_elements(p_items) x
  loop
    perform 1 from stok_masuk where stok_id = r.stok_id for update;
    if r.jumlah > least(saldo_rusak(r.stok_id, r.jenis, p_tanggal), saldo_rusak(r.stok_id, r.jenis, 'infinity')) then
      raise exception 'STOK_KURANG';
    end if;
    insert into stok_hapus (stok_id, jenis, jumlah, tanggal, nomor, dicatat_oleh)
    values (r.stok_id, r.jenis, r.jumlah, p_tanggal, trim(p_nomor), p_oleh);
  end loop;
end $$;

-- Kunci periode: tanggal sampai dengan opname SELESAI terakhir tidak boleh berubah.
create or replace function cek_kunci_opname()
returns trigger language plpgsql as $$
declare v_t date;
begin
  select max(tanggal) into v_t from opname where status = 'SELESAI';
  if tg_table_name = 'permintaan' then
    if new.tanggal_serah is distinct from old.tanggal_serah
       and (new.tanggal_serah <= v_t or old.tanggal_serah <= v_t) then
      raise exception 'TERKUNCI_OPNAME';
    end if;
  elsif tg_op = 'INSERT' then
    if new.tanggal <= v_t then raise exception 'TERKUNCI_OPNAME'; end if;
  elsif new.dibatalkan_at is distinct from old.dibatalkan_at then  -- batal rusak
    if old.tanggal <= v_t then raise exception 'TERKUNCI_OPNAME'; end if;
    if saldo_rusak(old.stok_id, old.jenis, 'infinity') < old.jumlah then
      raise exception 'TIDAK_BISA_DIBATALKAN';  -- sudah dihapus
    end if;
  end if;
  return new;
end $$;

drop trigger if exists kunci_opname on permintaan;
create trigger kunci_opname before update on permintaan for each row execute function cek_kunci_opname();
drop trigger if exists kunci_opname on stok_masuk;
create trigger kunci_opname before insert on stok_masuk for each row execute function cek_kunci_opname();
drop trigger if exists kunci_opname on stok_rusak;
create trigger kunci_opname before insert or update on stok_rusak for each row execute function cek_kunci_opname();
drop trigger if exists kunci_opname on stok_hapus;
create trigger kunci_opname before insert on stok_hapus for each row execute function cek_kunci_opname();

do $$
declare f text;
begin
  foreach f in array array[
    'saldo_rusak(uuid,text,date)', 'buku_lapisan(date)', 'buku_stok(date)', 'segarkan_opname(uuid)',
    'buat_opname(date,text)', 'simpan_opname(uuid,jsonb)', 'selesaikan_opname(uuid,text,date)',
    'batal_opname(uuid)', 'hapus_rusak(jsonb,date,text,text)']
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;

select 'P4 siap' as hasil;
