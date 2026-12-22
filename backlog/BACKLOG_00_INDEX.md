# BACKLOG 00 — INDEX (selalu lampirkan file ini)
Pasangan ROADMAP_MASTER.md v7.0 + PETA_FILE.md + KONTEKS_RINGKAS.md. Satu task = satu chat. B10 uji manual = OK.

## Urutan & status (ubah kolom Status tiap selesai)
| # | File | Isi | Status |
|---|---|---|---|
| 1 | 01_BUG | P7.3b bug (a)–(g) + tambahan T1, T2 | a–g, T1a, T1b, T2 lulus uji manual; backlog 01 tuntas |
| 2 | 02_ROLE | Role Ketua Tim, gerbang menu, Operator | RL.1–RL.3 lulus uji manual; backlog 02 tuntas |
| 3 | 03_UI | UI kecil, rename Pencacah, menu Monitoring | chat A, B, C selesai kode, menunggu uji manual |
| 4 | 04_PULSA | Bukti transfer pulsa (PL.1–PL.6) | PL.1–PL.6 lulus uji manual; backlog 04 tuntas (tambahan: tab Pulsa HP, riwayat bertingkat) |
| 5 | 05_ALOKASI | Form alokasi PML–PPL, alokasi sampel UI (termasuk ex-UI.5) | AL.1 + AL.2 lulus uji manual; AL.3, AL.6, AL.9 lulus uji manual; AL.4, AL.5, AL.7 lulus uji manual; AL.8 lulus uji manual; alokasi sampel UI belum dirinci |
| 6 | 06_MITRA | Daftar Mitra + Profil Saya | belum (setelah 02) |
| 7 | 07_PENILAIAN | Verifikasi/penilaian/tahap opsional | DITUNDA, tunggu keputusan |
| 8 | 08_GLOBAL | Kolom petugas global di semua template (tambahan setelah 03 chat B) | G.1–G.3 selesai kode, menunggu uji manual |

## Keputusan terkunci (berlaku semua file)
* Kegiatan tanpa pulsa = default; semua fitur baru default MATI/tak berubah.
* `users.status_pegawai` = ASN|MITRA (sudah ada). `role_global` kini ADMIN|USER|VIEWER (+KETUA_TIM di task 02).
* Ketua Tim global = hak: buat kegiatan, dashboard, Cari Mitra. Status per kegiatan (`kegiatan.ketua_tim_id`) tetap. Ketua Tim hanya melihat kegiatan miliknya; Admin & Viewer semua.
* Operator = per kegiatan (opsi A): user yang Operator di suatu kegiatan boleh desktop untuk kegiatan itu. USER biasa langsung ke mobile.
* SPD (UI.3): nomor boleh kembar hanya lewat mode "Sama untuk semua"; mode pola tetap unik (dicek API).
* Label status tugas: Pencacah, Pengawas, Supervisor (nilai DB tetap). Daftar Hadir tanpa penugasan: "Ketua Tim" (Ketua Tim), "Panitia" (Operator).
* Pulsa (04): penerima per termin = status tugas x pegawai (MITRA/ASN) + pengecualian per orang, hanya dari penugasan. Unggah aktif setelah pengelola menekan "Pulsa sudah dikirim". Petugas tidak bisa menghapus setelah Kirim. Duplikasi kegiatan tidak menyalin pengaturan pulsa. Migrasi terakhir p8-4.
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