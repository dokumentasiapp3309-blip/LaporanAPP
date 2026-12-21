# BACKLOG 00 — INDEX (selalu lampirkan file ini)
Pasangan ROADMAP_MASTER.md v7.0 + PETA_FILE.md + KONTEKS_RINGKAS.md. Satu task = satu chat. B10 uji manual = OK.

## Urutan & status (ubah kolom Status tiap selesai)
| # | File | Isi | Status |
|---|---|---|---|
| 1 | 01_BUG | P7.3b bug (a)–(g) + tambahan T1, T2 | a–f, T1a, T1b lulus uji; T2, g1, g2 selesai & menunggu uji manual (thumbnail foto, urutan Daftar Hadir); backlog 01 tuntas kode |
| 2 | 02_ROLE | Role Ketua Tim, gerbang menu, Operator | belum |
| 3 | 03_UI | UI kecil, rename Pencacah | belum |
| 4 | 04_PULSA | Bukti transfer pulsa (3 task) | belum |
| 5 | 05_ALOKASI | Form alokasi PML–PPL, alokasi sampel UI | belum |
| 6 | 06_MITRA | Daftar Mitra + Profil Saya | belum (setelah 02) |
| 7 | 07_PENILAIAN | Verifikasi/penilaian/tahap opsional | DITUNDA, tunggu keputusan |

## Keputusan terkunci (berlaku semua file)
* Kegiatan tanpa pulsa = default; semua fitur baru default MATI/tak berubah.
* `users.status_pegawai` = ASN|MITRA (sudah ada). `role_global` kini ADMIN|USER|VIEWER (+KETUA_TIM di task 02).
* Ketua Tim global = hak: buat kegiatan, dashboard, Cari Mitra. Status per kegiatan (`kegiatan.ketua_tim_id`) tetap. Ketua Tim hanya melihat kegiatan miliknya; Admin & Viewer semua.
* Operator = per kegiatan (opsi A): user yang Operator di suatu kegiatan boleh desktop untuk kegiatan itu. USER biasa langsung ke mobile.
* Jangan ubah Aturan 1–20 tanpa keputusan tercatat di sini.
* Setiap task: tulis ulang hanya file yang berubah; zip; akhiri dengan [UPDATE ROADMAP] (+ update PETA_FILE bila file bertambah) dan [PROMPT CHAT BERIKUTNYA]; centang Status di INDEX.

* Surat Tugas Lampiran = bentuk A: default satu surat per status tugas per Mitra/ASN; pilihan gabung = satu surat per status tugas.
* Urutan Daftar Hadir: Pendataan, Pengawasan, Supervisi; lalu Mitra, ASN; lalu nama.

## Template prompt chat baru
```
Kerjakan task <ID> dari backlog/BACKLOG_<nn>.md. Lampiran: BACKLOG_00_INDEX.md, file backlog itu,
KONTEKS_RINGKAS.md, PETA_FILE.md, dan hanya file kode yang disebut di task. Jangan ubah aturan terkunci.
Akhiri: zip file berubah, [UPDATE ROADMAP], [PROMPT CHAT BERIKUTNYA].
```