-- Persediaan T23: identitas kantor di Pengaturan. Nilai awal sama dengan yang sekarang tercetak.
-- Jalankan SELURUH file di Supabase SQL Editor sesudah 10_kunci_ajuan.sql, SEBELUM deploy kode. Aman diulang.
-- Jangan jalankan ulang 03_ atau 10_ sesudah ini: kode kantor akan kembali tertulis tetap.
begin;

alter table pengaturan_persediaan add column if not exists nama_kabupaten text not null default 'Kabupaten Boyolali';
alter table pengaturan_persediaan add column if not exists alamat text not null default 'Jl. Raya Boyolali-Solo Km. 2 Mojosongo Boyolali Jawa Tengah 57322, Telp (0276) 323772';
alter table pengaturan_persediaan add column if not exists web text not null default 'http://boyolalikab.bps.go.id/';
alter table pengaturan_persediaan add column if not exists email text not null default 'bps3309@bps.go.id';
alter table pengaturan_persediaan add column if not exists kota_ttd text not null default 'Boyolali';
alter table pengaturan_persediaan add column if not exists kode_kantor text not null default '3309';

create or replace function simpan_permintaan(
  p_id uuid, p_pemohon text, p_ketua_id text,
  p_tim text, p_ketua_nama text, p_ketua_nip text, p_items jsonb, p_kunci uuid default null
) returns uuid language plpgsql as $$
declare
  v_id uuid := p_id;
  v_kunci uuid := case when p_id is null then p_kunci end;
  v_lama record;
  v_wib timestamp := now() at time zone 'Asia/Jakarta';
  v_tahun int; v_no int; v_jml int; v_kode text;
  v_pemohon text; v_tim text := trim(coalesce(p_tim,''));
  v_nama text := trim(coalesce(p_ketua_nama,'')); v_nip text := trim(coalesce(p_ketua_nip,''));
begin
  if v_kunci is not null then
    -- Kiriman kembar yang datang bersamaan antre di sini sampai yang pertama selesai.
    perform pg_advisory_xact_lock(hashtextextended(v_kunci::text, 0));
    select permintaan_id, pemohon_id, status into v_lama from permintaan where kunci = v_kunci;
    if found then
      if v_lama.pemohon_id <> p_pemohon then
        v_kunci := null;  -- kunci milik akun lain: simpan tanpa kunci
      elsif v_lama.status <> 'BATAL' then
        return v_lama.permintaan_id;
      else
        update permintaan set kunci = null where permintaan_id = v_lama.permintaan_id;  -- sudah batal: boleh ajukan lagi
      end if;
    end if;
  end if;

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
    select kode_kantor into v_kode from pengaturan_persediaan where id = 1;
    insert into permintaan (nomor, pemohon_id, pemohon_nama, ketua_id, ketua_nama, ketua_nip, tim_nama, kunci)
    values (
      (case when v_no < 1000 then lpad(v_no::text, 3, '0') else v_no::text end) || '/FPP/' || coalesce(v_kode, '3309') || '/' ||
      (array['I','II','III','IV','V','VI','VII','VIII','IX','X','XI','XII'])[extract(month from v_wib)::int] ||
      '/' || v_tahun,
      p_pemohon, v_pemohon, p_ketua_id, v_nama, coalesce(v_nip,''), v_tim, v_kunci)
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

revoke execute on function simpan_permintaan(uuid,text,text,text,text,text,jsonb,uuid) from public, anon, authenticated;
grant execute on function simpan_permintaan(uuid,text,text,text,text,text,jsonb,uuid) to service_role;

commit;

select 'Identitas kantor siap' as hasil;
