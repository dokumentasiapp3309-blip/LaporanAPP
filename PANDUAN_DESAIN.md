# PANDUAN DESAIN LaporanAPP
Lampirkan di setiap sesi U (dan sesi perbaikan yang menyentuh layar). Warna, font, dan kelas `ui-btn` yang sudah ada di `globals.css` tetap dipakai; yang diseragamkan adalah cara memakainya.

## 1. Tiga Prinsip
1. Sekali lirik tahu: saya di mana, apa yang belum, apa langkah berikutnya.
2. Satu arti = satu bentuk di semua halaman.
3. Biru penuh hanya untuk satu aksi berikutnya per area. Selebihnya tenang.

## 2. Token
| Hal | Aturan |
|---|---|
| Warna | Netral `slate-*` (jangan campur `gray-*`); aksi `blue-600`; status hijau/amber/merah |
| Latar | Halaman `slate-50`, kartu putih berbingkai `slate-200` |
| Judul halaman | `text-xl font-semibold text-slate-900` |
| Judul bagian | `text-base font-semibold text-slate-900` |
| Isi / keterangan | `text-sm` / `text-xs text-slate-500`; tidak ada teks di bawah 12px |
| Sudut | Kontrol `rounded-lg`, kartu `rounded-xl`, dialog `rounded-2xl`, badge `rounded-full` |
| Jarak | Antar bagian `space-y-4`, isi kartu `p-4` |
| Lebar | Desktop `max-w-[90rem]` (1440px), halaman form `max-w-3xl`, HP `max-w-xl` |

## 3. Hirarki Navigasi (Tiap Tingkat Beda Bentuk)
| Tingkat | Bentuk | Contoh |
|---|---|---|
| L1 menu | Sidebar / bar bawah | Dashboard, Kegiatan |
| L2 tahap | Stepper bernomor dengan status | Tahap 1-5 |
| L3 tab halaman | Garis bawah tebal 3px, teks `text-base` (16px), hitungan "n kurang" | Dokumen, Sesi & daftar hadir |
| L4 ganti tampilan | Segmented (kotak abu `slate-100`, pilihan aktif putih) | Aktif/Arsip, Per orang/Lampiran |
| L5 saringan/pilihan | Chip atau kartu berbingkai | Pilih sesi |

Pil biru penuh tidak dipakai sebagai tab.

## 4. Status
| Status | Warna | Ikon | Contoh teks |
|---|---|---|---|
| Belum | amber | lingkaran putus-putus | Belum diunggah |
| Perlu diperbaiki | merah | segitiga seru | Revisi |
| Menunggu | biru muda | jam | Menunggu verifikasi |
| Selesai | hijau | centang | Disetujui |
| Netral | abu | lingkaran garis datar | Diganti, Tidak digunakan |

Empat status pertama untuk pekerjaan; Netral hanya untuk data yang tidak lagi dihitung. Status sampel: Belum = Belum, Berhasil = Selesai, Non-respon = Perlu diperbaiki, Diganti dan Tidak digunakan = Netral. Nama status aslinya tetap ditampilkan.

Fase kegiatan (Draft, Aktif, Selesai, Arsip) bukan status tugas: pakai `LencanaKegiatan`.

Selalu ikon + teks + warna. "Wajib/Opsional" adalah judul kelompok, bukan status. Progres ditulis "1 dari 3", persen hanya pada grafik.

## 5. Komponen Bersama (Dibuat di U0, `src/components/`)
| Komponen | Kontrak & Isi Minimal |
|---|---|
| `JudulHalaman` | Kembali, judul, keterangan, maks. 1 aksi utama (`ui-btn-utama`) di kanan |
| `TabHalaman` | L3 (`text-base`), indikator garis bawah 3px, opsional hitungan "n kurang" |
| `Segmen` | L4, untuk ganti tampilan atau mode daftar |
| `Status` | Empat status baku (ikon + teks + warna), wajib terbaca di mode hitam-putih |
| `BarisTugas` | Ikon status, nama tugas, keterangan singkat, satu aksi di kanan |
| `Dialog` | Satu kerangka modal: fokus terkunci, `Esc` menutup (kecuali sedang menyimpan), tombol aksi di bawah |
| `KeadaanKosong`, `KeadaanGagal` | Keadaan kosong dan gagal (+ tombol "Coba lagi"); muat tetap `MemuatPanel` |
| `LencanaKegiatan` | Penanda fase kegiatan (Draft, Aktif, Selesai, Arsip) — terpisah dari `Status` |

Tombol:
- `ui-btn-utama`: maksimal **satu** per area/layar (dan per kartu aksi di HP).
- `ui-btn-sekunder`: untuk aksi pendamping, toolbar massal (impor, unduh, cetak, ekspor).
- `ui-btn-bahaya`: hanya untuk aksi hapus/pembatalan permanen.
- `ui-btn-link`: untuk navigasi ringan di dalam baris atau tabel.

Tabel daftar memakai `ui-daftar` dengan `data-label` di tiap sel (di bawah 640px menjadi kartu). Tabel lain (pratinjau impor, rekap) dibungkus `overflow-x-auto`.

## 6. Kerangka Halaman
- **Daftar:** `JudulHalaman`, tab/segmen, cari + saring, daftar/tabel `ui-daftar`, paging.
- **Detail:** `JudulHalaman`, stepper (jika ada), `TabHalaman`, isi (yang belum di atas/menonjol, opsional di bawah).
- **Form:** kelompok berjudul, satu kolom di HP, tombol simpan menempel di bawah (`sticky`), tidak tertutup bar bawah HP maupun area aman perangkat.
- **HP (360px):** blok "Perlu dikerjakan" paling atas, target sentuh minimal `44x44px`, satu aksi utama per kartu.

## 7. Tulisan & Format Data
- Tombol berupa kata kerja ("Unggah", "Ajukan", "Simpan", "Unduh").
- Istilah konsisten di semua halaman.
- Pesan gagal selalu menyebut apa yang harus dilakukan pengguna.
- Notifikasi sukses lewat *toast*, bukan spanduk menetap.
- Format angka, tanggal, dan rupiah mengikuti helper yang sudah ada di `src/lib/`.

## 8. Batas Teknis, Cetak & Aksesibilitas
- **Aksesibilitas:** wajib `focus-visible` yang jelas pada semua kontrol interaktif, dan `aria-label` pada tombol ikon-saja.
- **Tabel di layar 360px:** ikuti aturan tabel di bagian 5; `body` tidak boleh bergeser ke samping.
- **Safe-list (boleh disentuh sesi U):** layout, token `slate-*`, hirarki navigasi L1–L5, komponen bersama di `src/components/`, dan teks/label UI.
- **No-touch (dilarang diubah):** endpoint `/api/*`, validasi, aturan hak akses/Viewer, serta logika *draft*/autosave dan alur penyimpanan data.

## 9. Lulus Uji & Laporan Akhir (Tiap Sesi U)
- Tanpa membaca detail, terlihat mana yang belum dan apa aksinya (uji lirik 5 detik).
- Hanya satu tombol biru penuh (`ui-btn-utama`) per area.
- Lebar 360px tidak bergeser ke samping (`horizontal overflow = 0`).
- Status tetap terbaca jelas dalam mode hitam-putih.
- Tidak mengubah logika, API, atau hak akses (peran Viewer tetap tanpa tombol tulis).
- Laporan akhir sesi wajib menyertakan: daftar file yang diubah, apa yang sudah diperiksa (dan caranya), serta apa yang masih harus diuji pemilik (termasuk peran Viewer dan tampilan 360px & desktop bila belum bisa diperiksa).
