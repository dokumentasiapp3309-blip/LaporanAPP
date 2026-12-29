-- p8-26: simpan penilaian (header + rincian) dalam satu transaksi. Aman dijalankan ulang.
-- Jalankan SEBELUM deploy kode yang memanggilnya.
create or replace function public.simpan_penilaian(p_data jsonb)
returns void
language plpgsql
set search_path = public
as $$
declare
  item jsonb;
  h public.penilaian_header;
begin
  -- urut nilai_id agar dua permintaan bersamaan tidak saling mengunci
  for item in select value from jsonb_array_elements(p_data) order by value->>'nilai_id' loop
    h := jsonb_populate_record(null::public.penilaian_header, item);

    insert into public.penilaian_header
      (nilai_id, kegiatan_id, penilai_id, dinilai_id, peran_penilai, kategori, tgl_nilai, catatan_umum, skor_rata_rata)
    values
      (h.nilai_id, h.kegiatan_id, h.penilai_id, h.dinilai_id, h.peran_penilai, h.kategori, h.tgl_nilai, h.catatan_umum, h.skor_rata_rata)
    on conflict (nilai_id) do update set
      peran_penilai = excluded.peran_penilai,
      tgl_nilai = excluded.tgl_nilai,
      catatan_umum = excluded.catatan_umum,
      skor_rata_rata = excluded.skor_rata_rata;

    delete from public.penilaian_detail where nilai_id = h.nilai_id;

    insert into public.penilaian_detail (nilai_id, indikator_id, skor)
    select h.nilai_id, d.indikator_id, d.skor
    from jsonb_populate_recordset(null::public.penilaian_detail, item->'skor') d;
  end loop;
end;
$$;

revoke all on function public.simpan_penilaian(jsonb) from public, anon, authenticated;
grant execute on function public.simpan_penilaian(jsonb) to service_role;
