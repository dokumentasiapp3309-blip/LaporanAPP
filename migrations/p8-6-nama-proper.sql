-- Rapikan nama Mitra (sekali jalan). Jalankan per LANGKAH di Supabase SQL Editor.
create or replace function kapital_kata(x text) returns text language plpgsql immutable as $$
declare hasil text := ''; c text; awal boolean := true;
begin
  for i in 1..length(x) loop
    c := substr(x, i, 1);
    hasil := hasil || case when awal then upper(c) else lower(c) end;
    awal := c in (' ', '.', '-', '(', '/');
  end loop;
  return hasil;
end $$;

create or replace function nama_proper(s text) returns text language sql immutable as $$
  select string_agg(case when urut > 1 and bagian ~ '[a-z]' and bagian ~ '[A-Z]' then bagian else kapital_kata(bagian) end, ',' order by urut)
  from unnest(string_to_array(btrim(regexp_replace(s, '\s+', ' ', 'g')), ',')) with ordinality as t(bagian, urut)
$$;

-- LANGKAH 1: pratinjau
create table nama_rapi as
  select user_id, nama_lengkap as lama, nama_proper(nama_lengkap) as baru
  from users where status_pegawai = 'MITRA' and nama_lengkap is distinct from nama_proper(nama_lengkap);
alter table nama_rapi enable row level security;
select lama, baru from nama_rapi order by baru;

-- LANGKAH 2: koreksi kolom "baru" yang janggal lewat Table Editor, lalu hapus tanda -- di bawah dan jalankan baris ini saja:
-- update users u set nama_lengkap = r.baru from nama_rapi r where u.user_id = r.user_id;
-- update mitra_profil set alamat_detail = upper(alamat_detail), tempat_lahir = upper(tempat_lahir), pekerjaan = upper(pekerjaan);
-- drop table nama_rapi; drop function nama_proper(text); drop function kapital_kata(text);
