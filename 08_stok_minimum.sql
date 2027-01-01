-- Persediaan T20: stok minimum per barang (saringan "Menipis" di halaman Stok).
-- Jalankan di Supabase SQL Editor sesudah 07_stok_nota.sql, SEBELUM deploy kode. Aman diulang.
-- null = tidak dipantau.
alter table barang add column if not exists stok_minimum int check (stok_minimum >= 0);

select 'Stok minimum siap' as hasil;
