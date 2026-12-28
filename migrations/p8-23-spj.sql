-- Temuan 152 & 157. Jalankan SEBELUM deploy kode SPJ. Aman diulang.
-- 152: catat waktu surat tugas dibuat/diubah (data lama dibiarkan kosong agar tidak semua dianggap usang).
alter table public.surat_tugas add column if not exists diubah_at timestamptz;
create or replace function public.tandai_surat_tugas_diubah()
returns trigger language plpgsql set search_path = public as $$
begin
  new.diubah_at := now();
  return new;
end $$;
drop trigger if exists trg_surat_tugas_diubah on public.surat_tugas;
create trigger trg_surat_tugas_diubah before insert or update on public.surat_tugas
  for each row execute function public.tandai_surat_tugas_diubah();

-- 157: satu dokumen per laporan per jenis. Bila GAGAL karena data ganda, lihat daftarnya dengan:
--   select perjadin_id, kode_template, count(*) from public.dokumen_spj
--   where perjadin_id is not null group by 1, 2 having count(*) > 1;
create unique index if not exists uq_dokumen_spj_perjadin_kode
  on public.dokumen_spj (perjadin_id, kode_template) where perjadin_id is not null;
