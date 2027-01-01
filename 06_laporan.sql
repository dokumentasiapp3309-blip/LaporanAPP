-- Persediaan P4 (kartu stok dan laporan bulanan). Jalankan di Supabase SQL Editor setelah 05_opname.sql. Aman diulang.
-- Hanya membaca data. "Persediaan" = siap pakai + rusak + usang yang belum dihapus (sama dengan BA).

-- Semua mutasi sampai tanggal p_sampai. jumlah = pengaruh ke persediaan; rusak = pengaruh ke saldo rusak/usang.
create or replace function mutasi_stok(p_sampai date)
returns table (ref uuid, tanggal date, urut int, jenis text, barang_id uuid, harga bigint, jumlah int, rusak int, keterangan text)
language sql stable as $$
  select m.stok_id, m.tanggal, 1, case when m.keterangan = 'Saldo awal' then 'SALDO_AWAL' else 'MASUK' end,
         m.barang_id, m.harga, m.jumlah, 0, m.keterangan
    from stok_masuk m where m.tanggal <= p_sampai
  union all
  select k.keluar_id, p.tanggal_serah, 2, 'KELUAR', m.barang_id, m.harga, -k.jumlah, 0, p.nomor || ', ' || p.tim_nama
    from stok_keluar k
    join permintaan_item i on i.item_id = k.item_id
    join permintaan p on p.permintaan_id = i.permintaan_id
    join stok_masuk m on m.stok_id = k.stok_id
   where p.tanggal_serah <= p_sampai
  union all
  select r.rusak_id, r.tanggal, 3, r.jenis, m.barang_id, m.harga, 0, r.jumlah, r.keterangan
    from stok_rusak r join stok_masuk m on m.stok_id = r.stok_id
   where r.dibatalkan_at is null and r.tanggal <= p_sampai
  union all
  select s.sesuai_id, o.tanggal, 4, 'PENYESUAIAN', m.barang_id, m.harga, s.jumlah,
         case when s.kondisi = 'SIAP' then 0 else s.jumlah end,
         'Opname, BA ' || coalesce(o.nomor_ba, '-') || ' (' || lower(s.kondisi) || ')'
    from opname_sesuai s
    join opname o on o.opname_id = s.opname_id and o.status = 'SELESAI'
    join stok_masuk m on m.stok_id = s.stok_id
   where o.tanggal <= p_sampai
  union all
  select h.hapus_id, h.tanggal, 5, 'HAPUS', m.barang_id, m.harga, -h.jumlah, -h.jumlah, h.nomor
    from stok_hapus h join stok_masuk m on m.stok_id = h.stok_id
   where h.tanggal <= p_sampai
$$;

-- Satu baris per barang per harga. Saldo awal impor dihitung sebagai saldo awal, bukan barang masuk.
create or replace function laporan_stok(p_dari date, p_sampai date)
returns table (barang_id uuid, harga bigint, nama text, satuan text, kelompok text,
               awal int, masuk int, keluar int, penyesuaian int, dihapus int, akhir int, rusak_usang int)
language sql stable as $$
  select b.barang_id, t.harga, b.nama, b.satuan, b.kelompok,
    coalesce(sum(t.jumlah) filter (where t.tanggal < p_dari or t.jenis = 'SALDO_AWAL'), 0)::int,
    coalesce(sum(t.jumlah) filter (where t.tanggal >= p_dari and t.jenis = 'MASUK'), 0)::int,
    coalesce(-sum(t.jumlah) filter (where t.tanggal >= p_dari and t.jenis = 'KELUAR'), 0)::int,
    coalesce(sum(t.jumlah) filter (where t.tanggal >= p_dari and t.jenis = 'PENYESUAIAN'), 0)::int,
    coalesce(-sum(t.jumlah) filter (where t.tanggal >= p_dari and t.jenis = 'HAPUS'), 0)::int,
    sum(t.jumlah)::int,
    sum(t.rusak)::int
  from mutasi_stok(p_sampai) t join barang b on b.barang_id = t.barang_id
  group by b.barang_id, t.harga
  having sum(t.jumlah) <> 0 or bool_or(t.tanggal >= p_dari)
$$;

revoke execute on function mutasi_stok(date) from public, anon, authenticated;
revoke execute on function laporan_stok(date, date) from public, anon, authenticated;
grant execute on function mutasi_stok(date) to service_role;
grant execute on function laporan_stok(date, date) to service_role;

select 'Laporan siap' as hasil;
