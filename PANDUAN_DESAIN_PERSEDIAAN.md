# PANDUAN DESAIN: Modul Persediaan
Lampirkan di setiap sesi UI Persediaan. Panduan aplikasi utama hanya rujukan; untuk `/persediaan`, berkas ini yang berlaku.

## 1. Pengguna
| Peran | Perangkat (asumsi) | Pekerjaan |
|---|---|---|
| Operator (pengelola/Admin) | Laptop di meja, HP di gudang | Serahkan barang, stok masuk, opname, laporan |
| Pemohon (ASN) | HP | Pilih barang, ajukan, cek status, cetak |

Bila bertabrakan, operator didahulukan. Pemohon tetap harus bisa mengajukan tanpa belajar.

## 2. Prinsip operator
1. **Antrean dulu.** Jumlah pengajuan menunggu terlihat dari halaman mana pun.
2. **Sedikit ketukan.** Alur harian selesai tanpa pindah halaman: cetak formulir dan serahkan dari dialog yang sama.
3. **Isian tidak hilang.** Galat, muat ulang, atau pindah menu tidak menghapus ketikan tanpa peringatan.
4. **Salah ketuk tidak berbahaya.** Tombol merah tidak bersebelahan dengan tombol biru.
5. **Posisi tetap.** Setelah menyimpan, cari, saringan, dan posisi gulir tidak kembali ke awal.
6. **Angka mudah dibandingkan.** Rata kanan, `tabular-nums`, satuan selalu tampak.

## 3. Navigasi
| Lebar | Operator | Pemohon |
|---|---|---|
| 1024px ke atas | Sidebar kiri | Sidebar kiri |
| Di bawah 1024px | Bar bawah: Antrean, Stok, Opname, Laporan, Lainnya | Bar bawah: Barang, Riwayat |

- Sidebar operator: kelompok **Kerja** (Antrean, Stok, Opname, Laporan), **Permintaan saya** (Barang, Riwayat), lalu Pengaturan dan Ke PANDU.
- "Lainnya" berisi Barang, Riwayat, Pengaturan, Ke PANDU.
- Menu aktif wajib ditandai (latar, tebal, `aria-current`).
- Antrean memakai lencana angka. Angka 0 tidak ditampilkan.
- Header cukup satu baris: nama modul dan nama pengguna.

## 4. Warna dan token
- Teal hanya identitas modul (header dan menu aktif). Aksi selalu `blue-600`, termasuk tombol Cetak.
- Netral `slate-*`. Latar `slate-50`, kartu putih berbingkai `slate-200`.
- Judul `text-xl font-semibold`; isi `text-sm`; terkecil `text-xs`.
- Kotak isian di HP `text-base` (16px) agar iPhone tidak memperbesar layar.
- Sudut: kontrol `rounded-lg`, kartu `rounded-xl`, dialog `rounded-2xl`.
- Lebar: daftar dan form `max-w-3xl`; lembar cetak dan katalog `max-w-[90rem]`.
- Satu variabel `--bar-bawah` (tinggi bar, 0 di desktop). Semua elemen `sticky` di bawah memakainya.

## 5. Pola
| Pola | Aturan |
|---|---|
| Baris daftar | Seluruh baris bisa diketuk, minimal 56px. Kiri nama dan keterangan, kanan angka atau status |
| Cari dan saring | Di atas daftar, menempel saat digulir bila daftar panjang |
| Rincian | `Dialog`; di HP tinggi penuh, tombol aksi menempel di bawah |
| Aksi berbahaya | Terpisah dari aksi utama (di dasar isi), selalu dengan konfirmasi |
| Isian angka | `inputMode="numeric"`, Enter pindah ke isian berikutnya |
| Simpan | Bar menempel: kiri ringkasan, kanan tombol |
| Sesudah sukses | Toast, lalu tawarkan langkah berikutnya |
| Kosong / gagal | `KeadaanKosong` dengan aksi, `KeadaanGagal` dengan "Coba lagi" |

## 6. Status
| Data | Status | Tampilan |
|---|---|---|
| Pengajuan | Diajukan / Diserahkan / Batal | menunggu / selesai / netral |
| Opname | Draf / Selesai / Batal | menunggu / selesai / netral |
| Stok | Habis | teks merah dan kata "Habis" |
| Antrean | Stok kurang | belum (amber) |

Selalu ikon atau kata, tidak hanya warna.

## 7. Istilah
Pakai satu kata untuk satu hal: **Pengajuan**, **Serahkan**, **Stok masuk**, **Rusak/usang**, **Penghapusan**, **Opname**, **Kartu stok**. "Katalog" diganti **Barang**.

## 8. Batas
- Sesi UI tidak mengubah API, SQL, validasi, hak akses, atau alur simpan.
- Lembar cetak (formulir, laporan, kartu) dan BA Excel tidak diubah bentuknya.
- Lulus: 360px tanpa geser samping (kecuali pratinjau cetak), target sentuh 44px, fokus terlihat, satu tombol biru per area.
