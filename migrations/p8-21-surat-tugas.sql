-- Temuan 108, 109, 125, 126. Jalankan SEBELUM deploy kode surat tugas. Aman diulang.
alter table public.surat_tugas add column if not exists jenis_lampiran text;

-- Simpan surat + tautan penugasan dalam satu transaksi, antre per kegiatan.
create or replace function public.simpan_surat_tugas(p_data jsonb, p_st_lama text, p_tugas jsonb, p_abaikan text[])
returns text language plpgsql set search_path = public as $$
declare
  r public.surat_tugas;
  v_st public.surat_tugas.st_id%type;
begin
  r := jsonb_populate_record(null::public.surat_tugas, p_data);
  perform pg_advisory_xact_lock(hashtext('st:' || r.kegiatan_id::text));

  if exists (select 1 from surat_tugas s
              where s.kegiatan_id = r.kegiatan_id
                and lower(btrim(s.no_surat)) = lower(btrim(r.no_surat))
                and s.st_id::text is distinct from p_st_lama
                and not (s.st_id::text = any(coalesce(p_abaikan, '{}')))) then
    raise exception 'ST_NOMOR';
  end if;

  -- Tautan penugasan harus masih sama dengan yang dibaca aplikasi sebelum dokumen dibuat.
  if (select count(*) from penugasan_petugas p
        join jsonb_to_recordset(p_tugas) as x(tugas_id text, st_id text)
          on p.tugas_id::text = x.tugas_id and p.st_id::text is not distinct from x.st_id
       where p.kegiatan_id = r.kegiatan_id) <> jsonb_array_length(p_tugas) then
    raise exception 'ST_BERUBAH';
  end if;

  if p_st_lama is null then
    insert into surat_tugas (kegiatan_id, no_surat, tgl_surat, mode_cetak, status_tugas_group, jenis_lampiran,
                             pejabat_ttd_id, template_id, drive_pdf_id, drive_docx_id, status_st)
    values (r.kegiatan_id, r.no_surat, r.tgl_surat, r.mode_cetak, r.status_tugas_group, r.jenis_lampiran,
            r.pejabat_ttd_id, r.template_id, r.drive_pdf_id, r.drive_docx_id, r.status_st)
    returning st_id into v_st;
  else
    update surat_tugas set no_surat = r.no_surat, tgl_surat = r.tgl_surat, mode_cetak = r.mode_cetak,
           status_tugas_group = r.status_tugas_group, jenis_lampiran = r.jenis_lampiran,
           pejabat_ttd_id = r.pejabat_ttd_id, template_id = r.template_id,
           drive_pdf_id = r.drive_pdf_id, drive_docx_id = r.drive_docx_id, status_st = r.status_st
     where st_id::text = p_st_lama and kegiatan_id = r.kegiatan_id
    returning st_id into v_st;
    if not found then raise exception 'ST_HILANG'; end if;
  end if;

  update penugasan_petugas set st_id = v_st
   where kegiatan_id = r.kegiatan_id
     and tugas_id::text in (select e->>'tugas_id' from jsonb_array_elements(p_tugas) e);

  -- Lampiran: yang bukan anggota lagi tidak boleh tetap tertaut.
  if r.mode_cetak::text = 'LAMPIRAN' then
    update penugasan_petugas set st_id = null
     where st_id = v_st
       and tugas_id::text not in (select e->>'tugas_id' from jsonb_array_elements(p_tugas) e);
  end if;
  return v_st::text;
end $$;

revoke all on function public.simpan_surat_tugas(jsonb, text, jsonb, text[]) from public, anon, authenticated;
grant execute on function public.simpan_surat_tugas(jsonb, text, jsonb, text[]) to service_role;
