# BACKLOG 07 — Verifikasi & penilaian (diputuskan 2026-12-23)

| Butir | Bentrok dengan | Keputusan |
|---|---|---|
| Verifikasi laporan oleh pengelola (Operator) | Aturan 17, P6.5 | DISETUJUI: hak Pengawas dicabut; tambah "Setujui semua" |
| Pengawas/Supervisi membuat laporan sendiri | Aturan 17 | DISETUJUI: Pengawas membuat laporan sendiri (PN.4, lulus uji) |
| Hanya Mitra dinilai; Supervisi ikut menilai | Aturan 11, 17, `lib/penilaian.ts` | DISETUJUI |
| Dashboard bintang + progres penilaian PML | `RekapNilaiPanel.tsx` | DISETUJUI |
| Tahap 1–5 opsional | Aturan 1, Bagian 3.1 | MENYUSUL, dibuatkan backlog tersendiri |

## PN.1 — Verifikasi terpusat (uji 1, 3, 4 lulus; setujui milik sendiri + foto 429 diperbaiki, uji ulang)
* Verifikasi (Setujui/Revisi) hanya pengelola (Operator; Admin & Ketua Tim tetap). Pengawas tidak lagi bisa; ditolak di API.
* "Setujui semua": hanya laporan DIAJUKAN, termasuk milik sendiri (diubah setelah uji), dengan konfirmasi jumlah. Revisi tetap satu per satu.
* Teks "Hubungi Pengawas Anda" diganti "Hubungi Operator".
* File: `api/kegiatan/[id]/perjadin/route.ts`, fungsi verifikasi terkait, panel verifikasi, `LaporanKegiatan.tsx`.

## PN.2 — Aturan penilaian (lulus uji manual)
* ASN tidak dinilai; nilai ASN lama disimpan, tidak dihitung.
* Pendata Mitra: dinilai Pengawas binaan. Pengawas Mitra: dinilai Ketua Tim.
* Supervisi boleh menambah nilai untuk Pendata Mitra dan Pengawas Mitra (insidental). Hak Admin tetap.
* Di halaman Pengawasan, pencarian berlaku juga bagi pengelola yang menjadi Supervisi.
* Tampilan Supervisi: awalnya hanya yang sudah dinilai; orang lain dicari lewat nama atau filter kecamatan/PML.
* Usulan: rata-rata akhir = rata-rata semua penilai, bobot sama.
* File: `lib/penilaian.ts`, `api/kegiatan/[id]/penilaian`, `PenilaianPanel.tsx`, `lib/rekap-nilai.ts`.

## PN.3 — Bintang (merah 1–5, kuning di atas 5) di Dashboard; ringkasan + progres PML di tab Penilaian kegiatan (berkode, belum uji manual)
* 5 bintang: nilai 1–5 mengisi kuning (sisanya abu), di atas 5 ditumpuk hijau; angka rata-rata 2 desimal.
* Progress bar per PML: jumlah binaan Mitra yang sudah dinilai dari total binaan Mitra.
* File: `dashboard/RekapNilaiPanel.tsx`, `api/kegiatan/nilai`, `lib/rekap-nilai.ts`.

## PN.4 — Laporan Pengawas sendiri
* Halaman Laporan Pengawas: tab "Laporan petugas binaan" dan "Laporan saya" (lulus uji manual).
