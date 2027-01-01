-- Persediaan P2. Jalankan SELURUH file di Supabase SQL Editor, setelah 02_persediaan.sql. Aman diulang.
alter table barang add column if not exists kode text;

create table if not exists tim_persediaan (
  tim_id uuid primary key default gen_random_uuid(),
  nama text not null unique
);
-- user_id sebagai kunci: satu Ketua Tim hanya punya satu tim.
create table if not exists tim_ketua (
  user_id text primary key,
  tim_id uuid not null references tim_persediaan(tim_id) on delete cascade
);
create table if not exists pengaturan_persediaan (
  id int primary key default 1 check (id = 1),
  pengelola_ttd_id text,
  kasubbag_id text
);
insert into pengaturan_persediaan (id) values (1) on conflict do nothing;

create table if not exists nomor_permintaan (tahun int primary key, terakhir int not null);
create table if not exists permintaan (
  permintaan_id uuid primary key default gen_random_uuid(),
  nomor text not null unique,
  pemohon_id text not null, pemohon_nama text not null,
  ketua_id text,                       -- null = diketik manual
  ketua_nama text not null, ketua_nip text not null default '',
  tim_nama text not null,
  status text not null default 'DIAJUKAN' check (status in ('DIAJUKAN','DISERAHKAN','BATAL')),
  diajukan_at timestamptz not null default now(),
  diubah_at timestamptz
);
create index if not exists permintaan_pemohon on permintaan(pemohon_id, diajukan_at desc);
create table if not exists permintaan_item (
  item_id uuid primary key default gen_random_uuid(),
  permintaan_id uuid not null references permintaan(permintaan_id) on delete cascade,
  urutan int not null,
  barang_id uuid not null references barang(barang_id),
  nama text not null, satuan text not null, kode text,
  jumlah_diminta int not null check (jumlah_diminta > 0),
  jumlah_diserahkan int check (jumlah_diserahkan >= 0),  -- diisi di P3
  unique (permintaan_id, barang_id)
);

alter table tim_persediaan enable row level security;
alter table tim_ketua enable row level security;
alter table pengaturan_persediaan enable row level security;
alter table nomor_permintaan enable row level security;
alter table permintaan enable row level security;
alter table permintaan_item enable row level security;

-- Buat (p_id null) atau ubah pengajuan, dalam satu transaksi.
-- p_items: [{"barang_id":"uuid","jumlah":3}, ...]
create or replace function simpan_permintaan(
  p_id uuid, p_pemohon text, p_ketua_id text,
  p_tim text, p_ketua_nama text, p_ketua_nip text, p_items jsonb
) returns uuid language plpgsql as $$
declare
  v_id uuid := p_id;
  v_wib timestamp := now() at time zone 'Asia/Jakarta';
  v_tahun int; v_no int; v_jml int;
  v_pemohon text; v_tim text := trim(coalesce(p_tim,''));
  v_nama text := trim(coalesce(p_ketua_nama,'')); v_nip text := trim(coalesce(p_ketua_nip,''));
begin
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'ITEM_KOSONG';
  end if;
  select nama_lengkap into v_pemohon from users where user_id::text = p_pemohon;
  if v_pemohon is null then raise exception 'PEMOHON_TIDAK_SAH'; end if;

  if p_ketua_id is not null then
    select u.nama_lengkap, u.id_pegawai, t.nama into v_nama, v_nip, v_tim
      from users u
      join tim_ketua k on k.user_id = u.user_id::text
      join tim_persediaan t on t.tim_id = k.tim_id
     where u.user_id::text = p_ketua_id and u.is_aktif and u.role_global::text = 'KETUA_TIM';
    if not found then raise exception 'KETUA_TIDAK_SAH'; end if;
  elsif v_nama = '' or v_tim = '' then
    raise exception 'KETUA_KOSONG';
  end if;

  if v_id is null then
    v_tahun := extract(year from v_wib)::int;
    insert into nomor_permintaan (tahun, terakhir) values (v_tahun, 1)
      on conflict (tahun) do update set terakhir = nomor_permintaan.terakhir + 1
      returning terakhir into v_no;
    insert into permintaan (nomor, pemohon_id, pemohon_nama, ketua_id, ketua_nama, ketua_nip, tim_nama)
    values (
      (case when v_no < 1000 then lpad(v_no::text, 3, '0') else v_no::text end) || '/FPP/3309/' ||
      (array['I','II','III','IV','V','VI','VII','VIII','IX','X','XI','XII'])[extract(month from v_wib)::int] ||
      '/' || v_tahun,
      p_pemohon, v_pemohon, p_ketua_id, v_nama, coalesce(v_nip,''), v_tim)
    returning permintaan_id into v_id;
  else
    update permintaan set ketua_id = p_ketua_id, ketua_nama = v_nama, ketua_nip = coalesce(v_nip,''),
           tim_nama = v_tim, diubah_at = now()
     where permintaan_id = v_id and pemohon_id = p_pemohon and status = 'DIAJUKAN';
    if not found then raise exception 'TIDAK_BISA_DIUBAH'; end if;
    delete from permintaan_item where permintaan_id = v_id;
  end if;

  insert into permintaan_item (permintaan_id, urutan, barang_id, nama, satuan, kode, jumlah_diminta)
  select v_id, t.ord::int, b.barang_id, b.nama, b.satuan, b.kode, (t.x->>'jumlah')::int
    from jsonb_array_elements(p_items) with ordinality as t(x, ord)
    join barang b on b.barang_id = (t.x->>'barang_id')::uuid and b.aktif
   where (t.x->>'jumlah')::int between 1 and
         coalesce((select sum(s.sisa) from stok_masuk s where s.barang_id = b.barang_id), 0);
  get diagnostics v_jml = row_count;
  if v_jml <> jsonb_array_length(p_items) then raise exception 'STOK_KURANG'; end if;
  return v_id;
end $$;

revoke execute on function simpan_permintaan(uuid,text,text,text,text,text,jsonb) from public, anon, authenticated;
grant execute on function simpan_permintaan(uuid,text,text,text,text,text,jsonb) to service_role;

select 'P2 siap' as hasil;
