# PETA_FILE.md — Peta Fitur → File (LaporanAPP)

> Pasangan `ROADMAP_MASTER.md` v7.0. Tujuan: menemukan file yang harus diubah/dilampirkan ke AI untuk sebuah perubahan.
> Akar proyek: `D:\Aplikasi\LaporanAPP`. Semua path di bawah relatif ke `src/` kecuali disebut lain. `[id]` = folder dinamis.
> Cara pakai: cari fitur di Bagian A → lampirkan file di kolom "Lampirkan" (+ roadmap + PETA_FILE). Bagian B = tabel "mau ubah X → file apa". Bagian C = daftar lengkap seluruh file (untuk pemeriksaan kelengkapan).
> Pola umum: `page.tsx` = penjaga server (sesi, hak) → `*Client.tsx`/`*Panel.tsx` = UI → `api/.../route.ts` = logika HTTP → `lib/*.ts` = logika murni/bersama.
> Ditandai ⚠ = isi belum pernah direview di roadmap (pastikan dibaca dulu sebelum diubah).

## A. Fitur → File

### A1. Autentikasi & sesi
| Fitur | File |
|---|---|
| Login | `app/(auth)/login/page.tsx`, `api/auth/login/route.ts` |
| Ganti password (wajib saat `must_change`) | `app/(auth)/ganti-password/page.tsx`, `api/auth/change-password/route.ts` |
| Logout / reset password oleh Admin | `api/auth/logout/route.ts`, `api/auth/reset-password/route.ts` |
| Sesi cookie (jose, 90 hari), `requireSession/requireAdmin/requireBuatKegiatan`, `bolehBuatKegiatan`, `bolehDesktop`, `filterCakupanDesktop`, `bolehKegiatanDesktop`, hak kegiatan | `lib/auth.ts` |
| Penjaga rute + Viewer hanya-lihat (Edge, tak boleh import `auth.ts`) | `middleware.ts` |
| Pengalihan awal `/` | `app/page.tsx` |

### A2. Master Admin (`/admin/*`)
| Fitur | UI | API | Lib |
|---|---|---|---|
| Instansi + tahun aktif | `admin/instansi/{page,InstansiForm}.tsx` | `api/admin/instansi`, `api/admin/arsip-tahun` | — |
| Users (CRUD, reset, impor Excel) | `admin/users/{page,UsersClient}.tsx` | `api/admin/users` (+`/import`, `/template`) | `lib/excel.ts`, `lib/validators.ts` |
| Sub SLS (16 digit, impor) | `admin/sub-sls/{page,SubSlsClient}.tsx` | `api/admin/sub-sls` (+`/import`, `/template`) | `lib/excel.ts` |
| Anggaran + tarif transport | `admin/anggaran/{page,AnggaranClient}.tsx` | `api/admin/anggaran` (+`/import`, `/template`), `api/admin/tarif` | `lib/excel.ts` |
| Katalog field (tab di Admin > Template) | `admin/template/KatalogField.tsx` | — | `lib/field-katalog.ts`, `lib/field-dokumen.ts` |
| Periksa isi template (tombol di Admin > Template) | `admin/template/PeriksaTemplate.tsx` | `api/admin/template/periksa` | `lib/periksa-template.ts`, `lib/docgen.ts` (`bacaParagraf`) |
| Template Docs + jenis upload | `admin/template/{page,TemplateClient}.tsx` | `api/admin/template`, `api/admin/jenis-upload` | `lib/drive.ts` |
| Indikator nilai | `admin/indikator/{page,IndikatorClient}.tsx` | `api/admin/indikator` | — |

### A3. Kegiatan (desktop)
| Fitur | File |
|---|---|
| Kerangka layout desktop, menu sidebar | `app/(main)/layout.tsx`, `app/(main)/AppShell.tsx` |
| Dashboard (kartu, buat kegiatan) | `dashboard/{page,DashboardClient}.tsx`, `lib/kegiatan-baru.ts` |
| Daftar kegiatan + progres tahap | `kegiatan/{page,KegiatanProgresClient,ProgresKomponen}.tsx`, `api/kegiatan/progres`, `lib/progres.ts`, `lib/progres-data.ts` |
| CRUD kegiatan | `api/kegiatan/route.ts`, `api/kegiatan/[id]/route.ts`, `api/kegiatan/opsi`, `lib/validators.ts` |
| Duplikasi kegiatan | `api/kegiatan/[id]/duplikasi`, `lib/kegiatan-duplikasi.ts` |
| Halaman detail kegiatan (tab Tahap 1–5) | `kegiatan/[id]/{page,KegiatanDetailClient}.tsx` |
| Format tanggal | `lib/format-tanggal.ts` |
| Util paging Supabase (`.range`) | `lib/supabase-util.ts` |
| Kolom baris petugas untuk template (Surat Tugas, Daftar Hadir) | `lib/kolom-petugas.ts`, `lib/data-kolom-petugas.ts` (SPJ, Rekap Translok) |
| Field terpadu semua template (daftar field, gabung, ambil data) | `lib/field-dokumen.ts`, `lib/data-field-dokumen.ts` (dipakai route `surat-tugas`, `daftar-hadir`, `spj`, `rekap-translok`) |

### A4. Tahap 1 — Dokumen & Daftar Hadir
| Fitur | File |
|---|---|
| Unggah dokumen ke Drive | `api/kegiatan/[id]/dokumen`, `lib/drive.ts` (UI di `KegiatanDetailClient.tsx`) |
| Daftar Hadir (KOSONG/TERISI) | `api/kegiatan/[id]/daftar-hadir`, `lib/docgen.ts` |
| Generate Docs (replace, tabel, foto, PDF+DOCX) | `lib/docgen.ts`, `lib/drive.ts` |

### A5. Tahap 2 — Penugasan & Surat Tugas
| Fitur | File |
|---|---|
| Penugasan petugas (status tugas, pengawas) | `kegiatan/[id]/PenugasanPanel.tsx` (tab Alokasi), `api/kegiatan/[id]/penugasan` |
| Alokasi PML–PPL (bagi rata, salin kegiatan lain) | `kegiatan/[id]/AlokasiForm.tsx`, `kegiatan/[id]/isian-tugas.tsx` (isian otomatis, label beda), `api/kegiatan/[id]/penugasan` (`mode: "alokasi"`, `?salin=`) |
| Surat Tugas PER_ORANG / LAMPIRAN, dasar surat | `kegiatan/[id]/SuratTugasPanel.tsx`, `api/kegiatan/[id]/surat-tugas`, `lib/docgen.ts` |

### A6. Tahap 3 — Sampel lapangan
| Fitur | File |
|---|---|
| Impor sampel + template Excel | `kegiatan/[id]/SampelPanel.tsx`, `api/kegiatan/[id]/sampel/import`, `.../sampel/template`, `lib/sampel-import.ts`, `lib/excel.ts` |
| Status sampel, ganti cadangan, mode cadangan | `kegiatan/[id]/SampelTugasPanel.tsx`, `api/kegiatan/[id]/sampel/route.ts`, `lib/sampel-status.ts` |
| Pengalihan slot antar petugas | `kegiatan/[id]/AntreanPengalihanPanel.tsx`, `lib/sampel-alih.ts`, `api/kegiatan/[id]/sampel/route.ts` |
| Foto sampel (kompres client, maks 5) | `kegiatan/[id]/SampelFotoPanel.tsx`, `kegiatan/[id]/FotoThumb.tsx` (thumbnail tahan 429), `api/kegiatan/[id]/sampel/foto`, `lib/sampel-foto.ts` (`urlThumbFoto`, `urlThumbAlternatif`, `daftarSumberThumb`), `lib/foto-client.ts` |

### A6b. Bukti transfer pulsa
| Fitur | File |
|---|---|
| Pengaturan di form kegiatan | `dashboard/PulsaPengaturan.tsx`, `dashboard/DashboardClient.tsx`, `lib/validators.ts`, `api/kegiatan/route.ts`, `api/kegiatan/[id]/route.ts` |
| Aturan penerima, unggah, pengecualian, tanda dikirim, hapus | `lib/pulsa.ts`, `api/kegiatan/[id]/pulsa`, `lib/drive.ts` (`ensureSubfolder`) |
| Monitoring pengelola (tab Pulsa) | `kegiatan/[id]/PulsaPanel.tsx`, `kegiatan/[id]/{page,KegiatanDetailClient}.tsx` |
| Halaman petugas, notif, tab menu, pratinjau/Kirim | `(mobile)/petugas/pulsa/page.tsx`, `(mobile)/{PulsaKartu,PulsaBeranda,usePulsa,MobileShell}`, `api/petugas/pulsa` |

### A6c. Daftar Mitra & Profil Saya (backlog 06)
| Fitur | File |
|---|---|
| Aturan profil, validasi, umur, nilai | `lib/mitra.ts` |
| Akses & simpan profil (server) | `lib/mitra-data.ts` |
| Pengurai Excel mitra + template | `lib/mitra-impor.ts`, `api/mitra/impor/template` |
| Cari Mitra (daftar/filter), detail + riwayat, ubah oleh Admin | `api/mitra`, `api/mitra/[id]` |
| Profil Saya (sendiri), dropdown wilayah | `(mobile)/profil/{page,ProfilForm}.tsx` (menu "Lihat Profil" di lembar Akun `MobileShell`), `api/mitra/profil`, `api/mitra/wilayah` |

### A7. Monitoring
| Fitur | File |
|---|---|
| Tab Monitoring desktop (per Ketua Tim, donut, bar) | `monitoring/page.tsx` (menu sidebar), `kegiatan/{MonitoringTab,MonitoringChart}.tsx`, `api/kegiatan/monitoring`, `lib/monitoring.ts` |
| Penyegaran otomatis 10 menit, layar penuh | `lib/refresh-otomatis.ts`, `lib/monitoring.ts` (`INTERVAL_REFRESH_MS`), `MonitoringTab.tsx` |
| Halaman monitoring per kegiatan ⚠ | `kegiatan/[id]/monitoring/page.tsx`, `kegiatan/[id]/MonitoringKegiatanClient.tsx` ⚠ |
| Agregasi monitoring per kegiatan | `api/kegiatan/[id]/sampel/route.ts` (`?lihat=monitoring`, `?lihat=antrean`) |
| Monitoring Pengawas (mobile) | `(mobile)/pengawas/{page}.tsx`, `(mobile)/pengawas/[id]/page.tsx`, `api/pengawas/kegiatan` |

### A8. Mobile (Petugas & Pengawas)
| Fitur | File |
|---|---|
| Kerangka mobile (desktop: menu samping) | `app/(mobile)/layout.tsx`, `(mobile)/MobileShell.tsx`, `(mobile)/useDesktop.ts` |
| Pemilih tampilan + cookie `app_tampilan` | `(mobile)/tampilan/page.tsx`, `api/petugas/tampilan`, `lib/tampilan.ts` |
| Daftar & detail tugas petugas | `(mobile)/petugas/{page,[id]/page}.tsx`, `api/petugas/kegiatan`, `lib/sampel-mobile.ts` |

### A9. Tahap 4 — Laporan perjadin, SPJ, verifikasi
| Fitur | File |
|---|---|
| Wizard laporan 4 langkah (jam, desa, kendaraan, foto) | `(mobile)/petugas/laporan/{page,LaporanKegiatan,[id]/page,[id]/LaporanWizard,[id]/PerjadinFotoPanel}.tsx` (thumbnail via `kegiatan/[id]/FotoThumb.tsx`), `api/kegiatan/[id]/perjadin`, `.../perjadin/foto`, `lib/perjadin.ts`, `lib/perjadin-akses.ts`, `lib/foto-client.ts` |
| No/tgl SPD (pengelola) | `kegiatan/[id]/SpdPanel.tsx`, `api/kegiatan/[id]/perjadin` |
| Surat Tugas milik sendiri (mobile Pencacah & Pengawas) | `(mobile)/SuratTugasSaya.tsx`, `api/petugas/surat-tugas` |
| Cetak SPJ (Lap. Perjadin, Pernyataan, SPD, Kwitansi, DP Riil) | `api/kegiatan/[id]/spj`, `lib/spj.ts`, `lib/docgen.ts` |
| Rekap Translok (PDF/DOCX/XLSX) | `kegiatan/[id]/RekapTranslokPanel.tsx`, `api/kegiatan/[id]/rekap-translok`, `lib/rekap-translok.ts`, `lib/excel.ts` |
| Verifikasi laporan (SETUJUI/REVISI) | `kegiatan/[id]/VerifikasiPanel.tsx`, `(mobile)/pengawas/laporan/page.tsx`, `api/kegiatan/[id]/perjadin` |

### A10. Tahap 5 — Penilaian
| Fitur | File |
|---|---|
| Penilaian bintang 1–10 | `kegiatan/[id]/PenilaianPanel.tsx`, `(mobile)/pengawas/penilaian/page.tsx`, `api/kegiatan/[id]/penilaian`, `lib/penilaian.ts` |
| Rekap nilai Dashboard | `dashboard/RekapNilaiPanel.tsx`, `api/kegiatan/nilai`, `lib/rekap-nilai.ts` |

### A11. Database, konfigurasi, skrip
| Fitur | File (akar proyek) |
|---|---|
| Skema awal | `schema.sql` |
| Migrasi (urutan wajib) | `migrations/p2-2` → `p3-4` → `p4-3b` → `p5-3-viewer` → `p5-4-mode-cadangan` → `p6-1-perjadin-kegiatan` → `p6-1b-revisi-perjadin` → `p7-1-peran-supervisi` → `p7-2-selaraskan-skema` → `p7-3-aktifkan-rls` → `p8-1-role-ketua-tim` → `p8-2-spd-seragam` → `p8-3-pulsa` → `p8-4-pulsa-dikirim` → `p8-5-mitra-profil` |
| Klien Supabase (service_role, server-only) | `src/lib/supabase.ts` |
| Env | `.env.local` (rahasia, jangan dilampirkan/di-commit) |
| Token Google OAuth | `scripts/get-google-token.mjs` |
| Skrip tambalan lama P6.1 | `scripts/p6-1-patch.mjs` (sekali pakai, sudah tidak diperlukan) |
| Build/konfigurasi | `package.json`, `next.config.ts` (`cacheComponents: true`), `tsconfig.json`, `eslint.config.mjs`, `next-env.d.ts` |
| Gaya & layout akar | `src/app/globals.css`, `src/app/layout.tsx` |

## B. "Mau mengubah X → buka file apa" (tugas yang sering terjadi)
| Perubahan | Mulai dari | Lalu cek |
|---|---|---|
| Tombol/warna Berhasil-Non-respon petugas | `SampelTugasPanel.tsx` (desktop), `(mobile)/petugas/[id]/page.tsx` | `lib/sampel-status.ts` bila aturan berubah |
| Format jam 24 jam di laporan | `(mobile)/petugas/laporan/[id]/LaporanWizard.tsx` | `lib/perjadin.ts` (validasi jam) |
| Checkbox ST per orang tidak segar | `SuratTugasPanel.tsx` | `KegiatanDetailClient.tsx` (state tab) |
| Tombol "Choose file" sampel | `SampelPanel.tsx` | `lib/sampel-import.ts` (petunjuk kolom wajib) |
| Judul kartu monitoring terpotong di HP | `kegiatan/[id]/MonitoringKegiatanClient.tsx` ⚠, `MonitoringChart.tsx` | `(mobile)/pengawas/[id]/page.tsx` |
| Teks input login abu-abu / popup tampilan | `(auth)/login/page.tsx`, `globals.css` | `(mobile)/tampilan/page.tsx` |
| Thumbnail foto 429 | `kegiatan/[id]/FotoThumb.tsx`, `lib/sampel-foto.ts` (`daftarSumberThumb`) | `SampelFotoPanel.tsx`, `PerjadinFotoPanel.tsx` |
| Tambah jenis dokumen SPJ | `lib/spj.ts` (`KODE_SPJ_AKTIF`, `NAMA_SPJ`) | `api/kegiatan/[id]/spj/route.ts`, `Admin/template` |
| Tambah placeholder Docs | `lib/field-dokumen.ts` (`DAFTAR_FIELD` + `susunFieldDokumen`), bila perlu `lib/data-field-dokumen.ts` | Bagian 5 roadmap |
| Ubah rumus progres tahap | `lib/progres.ts`, `lib/progres-data.ts` | `KegiatanProgresClient.tsx`, `ProgresKomponen.tsx` |
| Ubah ambang status tempo / interval refresh | `lib/monitoring.ts` | `refresh-otomatis.ts` |
| Ubah aturan penilaian | `lib/penilaian.ts`, `api/kegiatan/[id]/penilaian` | `PenilaianPanel.tsx`, `lib/rekap-nilai.ts`, `RekapNilaiPanel.tsx`, migrasi `p7-1` |
| Ubah peran/hak akses | `lib/auth.ts` (`hitungHakKegiatan`), `middleware.ts` | route terkait, Aturan 17–19 roadmap |
| Ubah status tugas (mis. Pendataan→Pencacah) | `lib/validators.ts`, `PenugasanPanel.tsx`, `SuratTugasPanel.tsx`, `lib/monitoring.ts`, `lib/sampel-*.ts`, migrasi CHECK baru | ⚠ keputusan di backlog dulu |
| Kolom baru di tabel | migrasi baru + `schema.sql` tidak diubah + `lib/validators.ts` + route terkait | Bagian 4 roadmap |
| Ubah kolom template Excel | `lib/excel.ts` + `lib/sampel-import.ts` (sampel) | route `*/template` & `*/import` |

## C. Daftar lengkap file → peran (cek kelengkapan)
Akar: `.env.local` (rahasia) · `.gitignore` · `AGENTS.md` (instruksi agen Next.js bawaan) · `README.md` (bawaan Next) · `daftar_file.txt` (daftar file ini) · `eslint.config.mjs` · `next-env.d.ts` · `next.config.ts` · `package-lock.json` · `package.json` · `ROADMAP_MASTER (52).md` (salinan lama, abaikan) · `schema.sql` · `tsconfig.json` · `tsconfig.tsbuildinfo` (cache build) · `UJI_MANUAL_P7-2.md` (hasil uji manual).
`migrations/`: `p2-2-users-updated-at.sql` · `p3-4-seri-kegiatan.sql` · `p4-3b-dasar-surat.sql` · `p5-3-viewer.sql` · `p5-4-mode-cadangan.sql` · `p6-1-perjadin-kegiatan.sql` · `p6-1b-revisi-perjadin.sql` · `p7-1-peran-supervisi.sql` · `p7-2-selaraskan-skema.sql` · `p7-3-aktifkan-rls.sql` · `p8-1-role-ketua-tim.sql` · `p8-2-spd-seragam.sql` · `p8-3-pulsa.sql` · `p8-4-pulsa-dikirim.sql` · `p8-5-mitra-profil.sql`.
`public/`: `file.svg` · `globe.svg` · `next.svg` · `vercel.svg` · `window.svg` (aset bawaan Next, tidak dipakai logika).
`scripts/`: `get-google-token.mjs` · `p6-1-patch.mjs`.
`src/`: `middleware.ts` · `app/favicon.ico` · `app/globals.css` · `app/layout.tsx` · `app/page.tsx`.
`src/app/(auth)/`: `ganti-password/page.tsx` · `login/page.tsx`.
`src/app/(main)/`: `AppShell.tsx` · `layout.tsx` · `admin/{anggaran,indikator,instansi,sub-sls,template,users}/` (tiap folder `page.tsx` + klien: `AnggaranClient` · `IndikatorClient` · `InstansiForm` · `SubSlsClient` · `TemplateClient` · `KatalogField` · `PeriksaTemplate` · `UsersClient`) · `dashboard/{DashboardClient,page,RekapNilaiPanel,PulsaPengaturan}` · `monitoring/page.tsx` · `kegiatan/{KegiatanProgresClient,MonitoringChart,MonitoringTab,page,ProgresKomponen}` · `kegiatan/[id]/{AlokasiForm,isian-tugas,AntreanPengalihanPanel,KegiatanDetailClient,MonitoringKegiatanClient,page,FotoThumb,PenilaianPanel,PenugasanPanel,PulsaPanel,RekapTranslokPanel,SampelFotoPanel,SampelPanel,SampelTugasPanel,SpdPanel,SuratTugasPanel,VerifikasiPanel}` · `kegiatan/[id]/monitoring/page.tsx`.
`src/app/(mobile)/`: `layout.tsx` · `MobileShell.tsx` · `useDesktop.ts` · `PulsaKartu.tsx` · `PulsaBeranda.tsx` · `SuratTugasSaya.tsx` · `usePulsa.ts` · `petugas/pulsa/page` · `profil/{page,ProfilForm}` · `pengawas/{page,laporan/page,penilaian/page,[id]/page}` · `petugas/{page,[id]/page,laporan/page,laporan/LaporanKegiatan,laporan/[id]/{LaporanWizard,page,PerjadinFotoPanel}}` · `tampilan/page.tsx`.
`src/app/api/`: `admin/{anggaran(+import,template),arsip-tahun,indikator,instansi,jenis-upload,sub-sls(+import,template),tarif,template,users(+import,template)}` · `auth/{change-password,login,logout,reset-password}` · `mitra/{route,[id],profil,wilayah,impor/template}` · `kegiatan/{route,monitoring,nilai,opsi,progres}` · `kegiatan/[id]/{route,daftar-hadir,dokumen,duplikasi,penilaian,penugasan,perjadin(+foto),pulsa,rekap-translok,sampel(+foto,import,template),spj,surat-tugas}` · `pengawas/kegiatan` · `petugas/{kegiatan,pulsa,surat-tugas,tampilan}` (semua `route.ts`).
`src/lib/`: `auth` · `data-field-dokumen` · `field-dokumen` · `field-katalog` · `docgen` · `drive` · `excel` · `format-tanggal` · `foto-client` · `kegiatan-baru` · `kegiatan-duplikasi` · `data-kolom-petugas` · `kolom-petugas` · `mitra` · `mitra-data` · `mitra-impor` · `monitoring` · `penilaian` · `periksa-template` · `perjadin-akses` · `perjadin` · `progres-data` · `progres` · `pulsa` · `refresh-otomatis` · `rekap-nilai` · `rekap-translok` · `sampel-alih` · `sampel-foto` · `sampel-import` · `sampel-mobile` · `sampel-status` · `spj` · `supabase-util` · `supabase` · `tampilan` · `validators` (semua `.ts`).

## D. Catatan pemeliharaan
* Peta ini disusun dari `daftar_file.txt` + roadmap v6.4; kolom "Lampirkan"/pemetaan fungsi per lib bersumber dari log task, bukan dibaca ulang dari kode. Bila AI menemukan pemetaan salah, perbaiki baris ini di akhir task.
* Setiap task yang MENAMBAH/MENGHAPUS file wajib memperbarui Bagian A dan C file ini (selain `[UPDATE ROADMAP]`).
* Tidak ada rute `api/dev` (dihapus di P7.3a); jangan menambahkannya kembali di produksi.

## FD.6
* `app/(mobile)/petugas/laporan/DokumenLainModal.tsx` — modal "Dokumen lain"; dipakai `LaporanKegiatan.tsx`; data `terkunci` & `surat_tugas` dari GET `api/kegiatan/[id]/spj`.
* `app/(mobile)/petugas/laporan/PreviewCetakModal.tsx` — preview PDF + Cetak; PDF dari GET `api/kegiatan/[id]/spj?perjadin_id=&file=`.
* `app/(main)/kegiatan/[id]/CetakPanel.tsx` — tab "Cetak Dokumen" (FD.7).
* `app/(main)/kegiatan/[id]/RingkasanPenilaian.tsx` — ringkasan & progres PML tab Penilaian (PN.3).
* `app/(main)/Bintang.tsx` — bintang rata-rata (Dashboard & tab Penilaian).
