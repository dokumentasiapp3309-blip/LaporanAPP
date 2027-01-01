-- Persediaan U2a: stok masuk banyak barang dari satu nota, dalam satu transaksi.
-- Jalankan di Supabase SQL Editor sesudah 05_opname.sql. Aman diulang.
-- p_items: [{"stok_id","barang_id","jumlah","harga"}]. stok_id dibuat di aplikasi,
-- sehingga kirim ulang nota yang sama ditolak (tidak tercatat dua kali).
create or replace function stok_masuk_nota(p_tanggal date, p_ket text, p_items jsonb)
returns void language plpgsql as $$
declare v_urutan int;
begin
  if p_tanggal is null or p_tanggal > (now() at time zone 'Asia/Jakarta')::date then
    raise exception 'TANGGAL_TIDAK_SAH';
  end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'ITEM_TIDAK_COCOK';
  end if;
  if exists (select 1 from jsonb_array_elements(p_items) x
              where coalesce(x->>'jumlah', '') !~ '^[1-9][0-9]{0,6}$'
                 or coalesce(x->>'harga', '') !~ '^[0-9]{1,10}$') then
    raise exception 'JUMLAH_TIDAK_SAH';
  end if;
  lock table stok_masuk in exclusive mode;  -- nomor urut FIFO tidak boleh kembar
  if exists (select 1 from stok_masuk m join jsonb_array_elements(p_items) x on m.stok_id = (x->>'stok_id')::uuid) then
    raise exception 'SUDAH_TERSIMPAN';
  end if;
  if exists (select 1 from jsonb_array_elements(p_items) x
              where not exists (select 1 from barang b where b.barang_id = (x->>'barang_id')::uuid and b.aktif)) then
    raise exception 'BARANG_TIDAK_AKTIF';
  end if;
  select coalesce(max(urutan), 0) into v_urutan from stok_masuk;
  insert into stok_masuk (stok_id, barang_id, tanggal, urutan, harga, jumlah, sisa, keterangan)
  select (x->>'stok_id')::uuid, (x->>'barang_id')::uuid, p_tanggal, v_urutan + n::int,
         (x->>'harga')::bigint, (x->>'jumlah')::int, (x->>'jumlah')::int, nullif(trim(p_ket), '')
    from jsonb_array_elements(p_items) with ordinality as t(x, n);
end $$;

revoke execute on function stok_masuk_nota(date, text, jsonb) from public, anon, authenticated;
grant execute on function stok_masuk_nota(date, text, jsonb) to service_role;

select 'Stok per nota siap' as hasil;
