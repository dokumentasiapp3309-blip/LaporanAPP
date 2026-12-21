Kerjakan task RL.1 dari backlog/BACKLOG_02_ROLE.md (Migrasi & hak Role Ketua Tim).
Lampiran: BACKLOG_00_INDEX.md, BACKLOG_02_ROLE.md, KONTEKS_RINGKAS.md, PETA_FILE.md,
lib/auth.ts, middleware.ts, lib/validators.ts, migrations/p5-3-viewer.sql, schema.sql (baca saja).
Jangan ubah aturan terkunci dan jangan ubah schema.sql.

Status: backlog 01 tuntas. T2, g1, g2 sudah lulus uji manual (centang di BACKLOG_01 dan INDEX).

Lingkup RL.1 saja (RL.2 dan RL.3 di chat berikutnya):
1. migrations/p8-1-role-ketua-tim.sql: ubah CHECK role_global menjadi ADMIN|USER|VIEWER|KETUA_TIM.
   Data lama: user yang menjadi kegiatan.ketua_tim_id dinaikkan ke KETUA_TIM, tetapi hanya bila
   role_global-nya USER. ADMIN dan VIEWER tidak diturunkan. Migrasi harus idempotent
   dan aman dijalankan ulang.
2. lib/auth.ts: tambahkan peran KETUA_TIM ke tipe sesi dan guard. Tambahkan helper bolehBuatKegiatan
   (ADMIN atau KETUA_TIM, bukan VIEWER) dan bolehDesktop (ADMIN, KETUA_TIM, VIEWER, atau
   Operator di suatu kegiatan lewat kegiatan_role OPERATOR, sesuai opsi A di INDEX).
   Viewer tetap read-only di requireSession dan middleware.
3. lib/validators.ts: sesuaikan daftar role yang valid.
4. middleware.ts hanya bila perlu untuk RL.1 (Edge, tanpa import auth.ts).

Beri cara uji: query SQL pengecekan sesudah migrasi, dan uji manual login tiap role.
Akhiri: zip file berubah, tsc --noEmit bersih, [UPDATE ROADMAP], [PROMPT CHAT BERIKUTNYA]
(untuk RL.2), dan centang Status di INDEX.