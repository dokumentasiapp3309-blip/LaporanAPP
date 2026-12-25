-- p8-6 (Backlog 13.1): sisa perjalanan dinas yang tidak terealisasi. Aman dijalankan ulang.
ALTER TABLE penugasan_petugas ADD COLUMN IF NOT EXISTS sisa_ditutup_at timestamptz;
