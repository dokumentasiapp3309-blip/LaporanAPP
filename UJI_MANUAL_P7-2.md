# Uji Manual P7.2 (belum dijalankan; isi kolom Hasil: OK / GAGAL + pesan galat)

## 0. Persiapan
1. Cadangkan database, atau pakai proyek Supabase uji.
2. Pastikan migrasi sudah jalan, berurutan: p2-2, p3-4, p4-3b, p5-3, p5-4, p6-1, p6-1b, p7-1, **p7-2**, **p7-3** (RLS).
3. `npm run build` harus lolos (sudah lolos di P7.3). Pastikan folder `src/app/api/dev` tidak ada.
4. Admin mengisi: instansi (Tahun Aktif, PPK, Bendahara, kecamatan asal), template Docs (semua kode), jenis upload, anggaran, tarif, Sub SLS, indikator PETUGAS+PENILAIAN dan PENGAWAS+SUPERVISI.
5. Akun: Admin, KetuaA, KetuaB, Operator, Pengawas, Petugas, Supervisi, Viewer.

| No | Langkah | Harapan | Hasil |
|----|---------|---------|-------|
| **A. RAPAT_RUTIN** ||||
| A1 | Admin tambah jenis upload wajib di Tahap 1 | Tersimpan | OK |
| A2 | KetuaA buat kegiatan Rapat Rutin | Hanya Tahap 1, progres 0% | OK |
| A3 | Daftar Hadir mode Kosong dan Terisi | PDF dan DOCX terbuka, tabel terisi | OK | Perbaikan misal data misal {{nama_kegiatan}} agar bisa kapital semua gimana?misalnya untuk judul. Sama jika ingin membuat baris tanda tangan kanan kiri bagaimana?misal no urut 1 di rata kiri no urut 2 di tengah, 3 balik kiri lagi. biasanya daftar hadir begitu. sama kalau ingin ada kolom yg di ulangi bagaimana?misal kolom no, nama, jabatan agar jika pindah halaman ikut tercetak di halaman baru
| A4 | Unggah semua dokumen wajib, lalu hapus satu dan unggah lagi | 100%, turun, 100% lagi | OK |
| A5 | Duplikasi ke periode berikutnya | Kegiatan baru tanpa dokumen | OK |
| **B. LAPANGAN** ||||
| B1 | KetuaA buat kegiatan (dasar surat, wajib foto) | Tahap 1–5 | OK | Cek optimalisasi. apa bisa jika ada pilihan memilih tahap mana saja yang di gunakan?karena ada kegiatan yang tanpa pelatihan ada yang tanpa laporan translok
| B2 | Penugasan: Petugas (pengawas = Pengawas), Pengawas, Supervisi; tambah Operator | Tersimpan | OK | Tersimpan semuanya. apa bisa di buat lebih enak untuk pengalokasiannya?misal di buat gmn agar bisa langsung terhubung antara PML dan PPL nya. maksudku formnya di perbarui. dan kalau sekarang pengawas dan supervisi masih ada kolom pengawas. Saat kolom pengawas di isi seharusnya orangnya langsung otomatis jadi pengawas kan?coba cari metode paling efektif untuk ini. dan ini ada tombol cepat nya. karena seharusnya alokasi ini sebelum tahap 1. Status Tugas "Pendataan" apa bisa di rubah Pencacah?
| B3 | ST per orang dan lampiran | PDF dan DOCX benar | OK | Surat tugas yang sudah pernah di buat di per orang ketika pindah ke lampiran sudah disable tapi status masih tercentang. kemungkinan karena tidak refresh 
| B4 | Impor sampel, sebagian tanpa id_pegawai_petugas | Berhasil (butuh p7-2) | OK | Catatan : tombol chosen file tidak kelihatan karena hanya berupa tulisan tanpa button. dan tambahan. di berikan akses untuk alokasi melalui UI. jadi jika ada perubahan atau alokasi yang masih kosong bisa langsung tanpa import baru. utuk kolom yang wajib di template import di beri keterangan
| B5 | Petugas (HP): foto, Berhasil, Non-respon, ganti cadangan | Progres naik; Berhasil terkunci tanpa foto | OK | di tampilan petugas. seharusnya jika berhasil maka tombol non responnya hilang. dan jika non respon tombol ok nya hilang. ini muncul terus. dan saya ingin jika berhasil di beri backgroung hijau begitu juga kalau non respon di beri warna yang sesuai agar bisa langsung kelihatan bedanya
| B6 | Petugas: laporan perjadin, foto, Ajukan | Status Diajukan, tanpa nominal | OK | jam sekarang dalam waktu AM PM?gunakan format 24 jam
| B7 | Pengawas: Revisi; Petugas perbaiki; Pengawas Setujui | Status mengikuti | OK | Sudah Jalan. Tapi seharusnya yang mengkonfirmasi adalah operator atau ketua tim. Pengawas, Pendata, Supervisi bisa mengirimkan laporan masing masing untuk di periksa Operator atau ketua tim. untuk persetujuan ketua tim sudah ok
| B8 | Pengelola: nomor SPD, cetak SPJ, Rekap Translok PDF/DOCX/XLSX | Semua terbuka, angka benar | OK | Apa bisa di beri pilihan nomor dan tanggalnya di buat sama semua jadi tidak memakai {{n}}
| B9 | Pengawas menilai Petugas; Supervisi menilai Pengawas; KetuaA menilai Petugas | Tersimpan, Tahap 5 lengkap | OK | Untuk penilaian Pengawas hanya menilai petugas yang di awasi kan?kalau supervisor ini bisa mengawasi petugas siapa saja sebenarnya. tapi kalau di tampilkan semua kelihatannya akan memakan tempat ya?jadi supervisi bukan menilai pengawas tapi menilai pendata
| B10 | Dashboard KetuaA | Kartu "Rata-rata Nilai" dan panel "Rekap nilai" sesuai B9 (rata-rata antar penilai) | OK |
| B11 | Dashboard Petugas, Pengawas, Supervisi | Kartu "—", tanpa panel rekap | ok | mungkin di hilangkan rekap penilaian per orang di dashboard, cuma nilai rata rata saja di tampilkan dalam nilai 2 angka di belakang koma. dan kalau bisa di beri animali bintang penuh 10 dengan grafik nilainya warna kuning yang kosong abu abu. misal nilai rata2 8 maka 8 bintang berwarna 2 bintang abu2. atau di buat 5 bintang saja ya biar irit tempat. jadi bertumpuk 5 bintang pertama warna kuning nanti kalau lebih dari 5 maka warnanya hijau sesuai dengan nilai rata2nya. kamu paham?mungkin di Dashboard di tampilkan saja progres pml menilai dalam bentuk bar. agar bisa melihat PML yang belum menilai. untuk penilaian ini sebenarnya hanya untuk mitra. untuk asn tidak di nilai. tapi kadang mitra juga ada yang jadi pengawas. kalau pengawas mitra seharusnya yang menilai Ketua Tim
| B12 | Dashboard di layar HP | Panel terbaca, tidak melebar | OK | Monitoring sudah aman dalam tampilan HP. hanya yang card bagian atas. yang judul kegiatan dan periode terpotong kebawah jadi memanjang ke bawah. mungkin terdorong tombol layar penuh dan segarkan
| **C. Isolasi 2 Ketua Tim** (A punya kegiatan A, B punya kegiatan B) ||||
| C1 | Dashboard, /kegiatan, tab Monitoring, Rekap nilai milik KetuaB | Tidak ada data A | OK |
| C2 | KetuaB membuka /kegiatan/ID-A | 404 | OK |
| C3 | Login KetuaB, jalankan skrip konsol di bawah | Semua 403/404; progres `items` kosong; nilai tanpa A | OK |
| C4 | Ulangi C1–C3 dibalik (KetuaA terhadap B) | Sama | OK |
| C5 | Operator hanya di A; Viewer | Operator hanya A; Viewer semua, tanpa tombol tulis | OK |
| **D. Ganti tahun / arsip** ||||
| D1 | KetuaA arsipkan 1 kegiatan | Pindah ke tab Arsip; rekap tab Aktif ikut berubah | OK |
| D2 | Admin "Arsipkan Tahun Sebelumnya" (tahun + 1) | Semua kegiatan lama ARSIP, Tahun Aktif berubah | OK |
| D3 | Tab Arsip + filter tahun | Daftar dan rekap nilai tahun itu tampil | OK |
| D4 | Pada kegiatan ARSIP: unggah, ubah sampel, ajukan laporan, simpan nilai | Ditolak (409), hanya-lihat | OK |
| D5 | Buat kegiatan baru | Tahun = Tahun Aktif baru, kode mulai dari 001 | OK |
| D6 | KetuaB membuka arsip | Tetap hanya milik B | OK |

| **E. RLS (setelah p7-3)** ||||
| E1 | Jalankan skrip PowerShell E1 di bawah (anon / publishable key) | Tiap tabel 0 baris atau ditolak (401/403) | OK | 401
| E2 | Login Admin, buka Petugas, Sub SLS, Tarif & Anggaran, Template, Indikator | Data tetap tampil; simpan 1 perubahan berhasil | OK |

## Skrip PowerShell E1
Isi URL dan key dari dashboard Supabase. Pakai **anon / publishable key**, JANGAN service_role, dan jangan simpan key ini di `.env` aplikasi.
```powershell
$url = "https://PROYEK.supabase.co"
$key = "ANON_KEY"
foreach ($t in "users","master_kecamatan","master_desa","master_sub_sls","master_tarif_transport","master_anggaran","master_jenis_upload","master_template_doc","master_indikator_nilai") {
  try {
    $r = Invoke-WebRequest -UseBasicParsing "$url/rest/v1/$($t)?select=*&limit=1" -Headers @{ apikey = $key }
    "$t $($r.StatusCode) $($r.Content)"
  } catch { "$t ditolak: $($_.Exception.Message)" }
}
```
`[]` berarti tidak ada baris yang terbaca. Pesan "Invalid API key" berarti key salah, bukan lolos uji.

## Skrip konsol C3 (ganti ID_A)
```js
const id = "ID_A";
for (const u of ["", "/dokumen", "/penugasan", "/surat-tugas", "/sampel", "/sampel?lihat=tugas", "/sampel?lihat=monitoring", "/perjadin", "/spj", "/rekap-translok", "/penilaian", "/daftar-hadir"]) {
  const r = await fetch(`/api/kegiatan/${id}${u}`);
  console.log(u || "(detail)", r.status);
}
console.log(await (await fetch(`/api/kegiatan/progres?ids=${id}`)).json());
console.log(await (await fetch(`/api/kegiatan/nilai`)).json());
```


Catatan tambahan :
- Tulisan yang di ketikkan saat login abu abu. jadi kurang kelihatan (hanya di beberapa broser. saya pindah komputer aman)
- saat pertama login di mobile habis ganti password loping di 
ws://localhost:3000/_next/hmr?id=wokSoMieJFq6CAcBLYfki
Request method
GET
Status code
101 Switching Protocols
(hanya di beberapa broser. saya pindah komputer aman)
- saat login biasa di mobile tampilan awal langsung pop up user jadi tidak bisa di klik apa apa (hanya di beberapa broser. saya pindah komputer aman)
- review foto dari google sering memberikan respon seperti ini
Request URL
https://lh3.googleusercontent.com/d/1mWCgrle6bdVYxjJPYuZZQn-nC0IaUnED=w320
Request method
GET
Status code
429 Too Many Requests
Referrer policy
strict-origin-when-cross-origin
- untuk tampilan petugas apakah bisa di buat dinamis jika di buat di mobile atau destop?jadi jika di destop kan lebih lebar, layoutnya bisa menyesuaikan.
- misal bisa di beri menu sendiri di side bar untuk monitoring
- apa bisa pemilihan Tahap 1 - 5 di buat opsional tergantung kebutuhan?