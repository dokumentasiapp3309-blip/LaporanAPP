-- Temuan 144 & 145. Jalankan SEBELUM deploy kode perjadin. Aman diulang.
-- Simpan ubahan laporan + butir + tanggal terpakai dalam satu transaksi.
create or replace function public.simpan_laporan_perjadin(p_data jsonb, p_butir jsonb, p_hari jsonb)
returns void language plpgsql set search_path = public as $$
declare
  r public.laporan_perjadin;
  v_status text;
begin
  r := jsonb_populate_record(null::public.laporan_perjadin, p_data);
  select status_laporan::text into v_status from laporan_perjadin where perjadin_id = r.perjadin_id for update;
  if v_status is null or v_status not in ('DRAFT', 'REVISI') then
    raise exception 'PJ_STATUS';
  end if;

  update laporan_perjadin set
    tgl_berangkat = r.tgl_berangkat, tgl_kembali = r.tgl_kembali, lama_hari = r.lama_hari,
    kec_asal_id = r.kec_asal_id, kec_tujuan_id = r.kec_tujuan_id, desa_tujuan_id = r.desa_tujuan_id,
    tarif_rp = r.tarif_rp, total_biaya = r.total_biaya, lokasi_spesifik = r.lokasi_spesifik,
    nama_dikunjungi = r.nama_dikunjungi
  where perjadin_id = r.perjadin_id;

  delete from perjadin_kegiatan where perjadin_id = r.perjadin_id;
  insert into perjadin_kegiatan (perjadin_id, urutan, jam_mulai, jam_selesai, uraian)
  select perjadin_id, urutan, jam_mulai, jam_selesai, uraian
    from jsonb_populate_recordset(null::public.perjadin_kegiatan, p_butir);

  -- Hanya REVISI yang memesan tanggal. Bentrok -> 23505, seluruh ubahan batal.
  if v_status = 'REVISI' then
    delete from perjadin_hari where perjadin_id = r.perjadin_id;
    insert into perjadin_hari (user_id, tanggal, perjadin_id)
    select user_id, tanggal, perjadin_id from jsonb_populate_recordset(null::public.perjadin_hari, p_hari);
  end if;
end $$;

-- Nomor SPD: semua tersimpan atau tidak sama sekali; antre per kegiatan.
-- p_seragam = true: nomor kembar memang diizinkan.
create or replace function public.simpan_nomor_spd(p_kegiatan text, p_items jsonb, p_seragam boolean)
returns void language plpgsql set search_path = public as $$
declare
  r public.laporan_perjadin;
  lama public.laporan_perjadin;
  e jsonb;
  v_ubah text[] := '{}'; -- perjadin_id yang nomornya diubah
  v_keg public.laporan_perjadin.kegiatan_id%type;
begin
  perform pg_advisory_xact_lock(hashtext('spd:' || p_kegiatan));
  v_keg := (jsonb_populate_record(null::public.laporan_perjadin, jsonb_build_object('kegiatan_id', p_kegiatan))).kegiatan_id;

  for e in select * from jsonb_array_elements(p_items) loop
    r := jsonb_populate_record(null::public.laporan_perjadin, e);
    select * into lama from laporan_perjadin where perjadin_id = r.perjadin_id and kegiatan_id = v_keg for update;
    if not found or lama.status_laporan::text = 'DRAFT' then raise exception 'SPD_STATUS'; end if;
    if r.no_spd is not null
       and lower(btrim(regexp_replace(r.no_spd::text, '\s+', ' ', 'g')))
           is distinct from lower(btrim(regexp_replace(coalesce(lama.no_spd::text, ''), '\s+', ' ', 'g'))) then
      v_ubah := v_ubah || r.perjadin_id::text;
    end if;
    update laporan_perjadin set
      no_spd = r.no_spd, tgl_spd = r.tgl_spd, tgl_kwitansi = r.tgl_kwitansi,
      updated_at = case when (lama.no_spd, lama.tgl_spd, lama.tgl_kwitansi) is distinct from (r.no_spd, r.tgl_spd, r.tgl_kwitansi)
                        then now() else updated_at end
    where perjadin_id = r.perjadin_id;
  end loop;

  if not p_seragam and exists (
    select 1 from laporan_perjadin a join laporan_perjadin b
        on b.kegiatan_id = a.kegiatan_id and b.perjadin_id <> a.perjadin_id
       and lower(btrim(regexp_replace(b.no_spd::text, '\s+', ' ', 'g'))) = lower(btrim(regexp_replace(a.no_spd::text, '\s+', ' ', 'g')))
     where a.kegiatan_id = v_keg and a.perjadin_id::text = any(v_ubah)) then
    raise exception 'SPD_NOMOR';
  end if;
end $$;

revoke all on function public.simpan_laporan_perjadin(jsonb, jsonb, jsonb) from public, anon, authenticated;
revoke all on function public.simpan_nomor_spd(text, jsonb, boolean) from public, anon, authenticated;
grant execute on function public.simpan_laporan_perjadin(jsonb, jsonb, jsonb) to service_role;
grant execute on function public.simpan_nomor_spd(text, jsonb, boolean) to service_role;
