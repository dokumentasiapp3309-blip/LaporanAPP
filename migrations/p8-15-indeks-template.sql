-- p8-15 (hasil review D1): indeks pendukung, kode template baru, search_path fungsi. Aman dijalankan ulang.
-- Jalankan di Supabase SQL Editor. Cadangkan database dulu.
begin;

create index if not exists idx_sampel_tugas          on public.sampel_lapangan (tugas_id);
create index if not exists idx_sampel_foto_sampel    on public.sampel_foto (sampel_id);
create index if not exists idx_penugasan_user        on public.penugasan_petugas (user_id);
create index if not exists idx_penugasan_st          on public.penugasan_petugas (st_id);
create index if not exists idx_surat_tugas_kegiatan  on public.surat_tugas (kegiatan_id);
create index if not exists idx_dok_kegiatan_kegiatan on public.dokumen_kegiatan (kegiatan_id);
create index if not exists idx_dok_spj_kegiatan      on public.dokumen_spj (kegiatan_id);
create index if not exists idx_dok_spj_perjadin      on public.dokumen_spj (perjadin_id);
create index if not exists idx_nilai_kegiatan        on public.penilaian_header (kegiatan_id);
create index if not exists idx_perjadin_user         on public.laporan_perjadin (user_id);

-- Aplikasi menerima kode template baru (huruf besar, angka, _), tetapi CHECK lama hanya 10 kode.
alter table public.master_template_doc drop constraint if exists master_template_doc_kode_template_check;
alter table public.master_template_doc add constraint master_template_doc_kode_template_check
  check (kode_template ~ '^[A-Z][A-Z0-9_]{2,39}$');

-- Security Advisor 0011: kunci search_path (isi kedua fungsi sudah memakai nama berskema).
alter function public.naikkan_sesi_versi() set search_path = '';
alter function public.login_coba(text)     set search_path = '';

commit;
