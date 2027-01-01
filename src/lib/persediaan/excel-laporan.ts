/** Berkas Excel halaman Laporan: bulanan, kartu stok, pemakaian per tim. Isinya sama dengan lembar cetak. */
import { NextResponse } from "next/server";
import { LOGO_BPS } from "./ba-logo";
import { hariIni, KELOMPOK, tanggal, tanggalPanjang, uraianMutasi } from "./klien";
import type { ttdLaporan } from "./ttd";
import { kolom, Lembar, type Gaya, type Isi } from "./xlsx-mini";

type Ttd = Awaited<ReturnType<typeof ttdLaporan>>;

export interface Rekap {
  nama: string; satuan: string; kelompok: string; harga: number;
  awal: number; masuk: number; keluar: number; penyesuaian: number; dihapus: number; akhir: number; rusak_usang: number;
}
export interface BarisKartu { tanggal: string; jenis: string; harga: number; keterangan: string; masuk: number; keluar: number; ditandai: number; saldo: number }
export interface PakaiTim { tim: string; barang: { barang_id: string; nama: string; satuan: string; jumlah: number }[] }

const K: Gaya = { huruf: 8, bingkai: "kotak" };
const C: Gaya = { ...K, rata: "center" };
const U: Gaya = { ...K, bungkus: true };
const A: Gaya = { ...K, rata: "right", angka: true };
const J: Gaya = { tebal: true, rata: "center", bungkus: true, bingkai: "kotak" };
const B: Gaya = { huruf: 8, bingkai: "kotak", tebal: true };
const BA: Gaya = { ...A, tebal: true };
const BARIS_JUDUL = 9;

/** Tinggi baris (pt) dari perkiraan panjang teks pada kolom selebar `lebar`. */
const tinggiTeks = (teks: string, lebar: number) => Math.max(1, Math.ceil(teks.length / (lebar * 1.1))) * 12 + 2;

/** Kop, judul, dan baris judul tabel. Data dimulai di baris BARIS_JUDUL + 1. */
function awal(ttd: Ttd, judul: string, sub: string, judulKolom: string[]) {
  const L = new Lembar();
  const n = judulKolom.length;
  const k = ttd.kantor;
  const kop: [string, Gaya][] = [
    ["BADAN PUSAT STATISTIK", { huruf: 14, tebal: true, miring: true }],
    [k.nama_kabupaten.toUpperCase(), { huruf: 14, tebal: true, miring: true }],
    [k.alamat, { huruf: 8 }],
    [[k.web && `Homepage: ${k.web}`, k.email && `E-mail : ${k.email}`].filter(Boolean).join("  "), { huruf: 8 }],
  ];
  kop.forEach(([teks, g], i) => {
    L.tinggi.set(i + 1, i < 2 ? 18 : 13);
    const gaya: Gaya = i === 3 ? { ...g, bingkai: "bawah" } : g;
    if (i === 3) L.isi(4, 1, null, gaya);
    L.gabung(i + 1, 2, i + 1, n, teks, { ...gaya, rata: "left", inden: 8 });
  });
  L.gabung(6, 1, 6, n, judul.toUpperCase(), { huruf: 12, tebal: true, rata: "center" });
  L.gabung(7, 1, 7, n, sub, { huruf: 10, rata: "center" });
  judulKolom.forEach((t, i) => L.isi(BARIS_JUDUL, i + 1, t, J));
  L.tinggi.set(BARIS_JUDUL, 30);
  return L;
}

/** Catatan dan tanda tangan mulai baris `r`, lalu jadikan berkas. */
function selesai(L: Lembar, r: number, lebar: number[], ttd: Ttd, tglTtd: string, nama: string, catatan?: string, mendatar?: boolean) {
  const n = lebar.length;
  if (catatan) L.gabung(r, 1, r++, n, catatan, { huruf: 7 });
  r++;
  // Kiri dan kanan selebar kira-kira 35 karakter.
  let kiri = 1;
  for (let w = lebar[0]; w < 35 && kiri < n; w += lebar[kiri++]);
  let kanan = n;
  for (let w = lebar[n - 1]; w < 35 && kanan > kiri + 1; w += lebar[--kanan - 1]);
  const baris = (a: string, b: string, g: Gaya = {}) => {
    L.gabung(r, 1, r, kiri, a, { ...g, rata: "center" });
    L.gabung(r, kanan, r, n, b, { ...g, rata: "center" });
    L.tinggi.set(r++, 14);
  };
  baris("Mengetahui,", `${ttd.kantor.kota_ttd}, ${tanggalPanjang(tglTtd)}`);
  baris(`Kepala BPS ${ttd.kantor.nama_kabupaten}`, "Petugas Pengelola Persediaan");
  for (let i = 0; i < 4; i++) baris("", "");
  baris(ttd.kepala?.nama ?? "", ttd.pengelola?.nama ?? "", { tebal: true });
  baris(`NIP. ${ttd.kepala?.nip ?? ""}`, `NIP. ${ttd.pengelola?.nip ?? ""}`);
  return L.berkas({ nama, lebar, mendatar, ulang: [BARIS_JUDUL, BARIS_JUDUL], gambar: { png: Buffer.from(LOGO_BPS, "base64"), cx: 950000, cy: 712000 } });
}

const isiBaris = (L: Lembar, r: number, sel: [Isi, Gaya][]) => sel.forEach(([isi, g], i) => L.isi(r, i + 1, isi, g));

/** Tanggal tanda tangan: akhir periode, atau hari ini bila periodenya belum selesai. */
const tglTandaTangan = (sampai: string) => (sampai < hariIni() ? sampai : hariIni());

export function excelBulanan(bulan: string, sampai: string, items: Rekap[], ttd: Ttd): Buffer {
  const lebar = [4.7, 34, 9, 12, 9, 9, 9, 12.5, 9, 9, 9, 14];
  const namaBulan = tanggalPanjang(`${bulan}-01`).replace(/^\d+\s/, "");
  const L = awal(ttd, "Laporan Persediaan Bulanan", `Bulan ${namaBulan}`,
    ["No.", "Uraian Barang", "Satuan", "Harga Satuan (Rp)", "Saldo Awal", "Masuk", "Keluar", "Penyesuaian", "Dihapus", "Saldo Akhir", "Rusak/ Usang", "Nilai Akhir (Rp)"]);
  const angkaKolom = (i: Rekap) => [i.awal, i.masuk, i.keluar, i.penyesuaian, i.dihapus, i.akhir, i.rusak_usang];
  const total = [0, 0, 0, 0, 0, 0, 0, 0]; // kolom E..L
  const barisBarang: number[] = [];
  let r = BARIS_JUDUL + 1;
  let no = 0;
  for (const [kode, judul] of KELOMPOK) {
    const isi = items.filter((i) => i.kelompok === kode);
    if (!isi.length) continue;
    L.gabung(r++, 1, r - 1, 12, judul, B);
    for (const i of isi) {
      const nilai = [...angkaKolom(i), i.akhir * i.harga];
      nilai.forEach((v, n) => (total[n] += v));
      isiBaris(L, r, [
        [++no, C], [i.nama, U], [i.satuan, C], [i.harga, A],
        ...angkaKolom(i).map((v): [Isi, Gaya] => [v, A]),
        [{ rumus: `J${r}*D${r}`, nilai: i.akhir * i.harga }, A],
      ]);
      L.tinggi.set(r, tinggiTeks(i.nama, lebar[1]));
      barisBarang.push(r++);
    }
  }
  // Baris judul kelompok tidak berisi angka, jadi SUM atas seluruh rentang aman.
  L.gabung(r, 1, r, 4, "Total", { ...B, rata: "center" });
  total.forEach((nilai, n) => {
    const h = kolom(n + 5);
    L.isi(r, n + 5, barisBarang.length ? { rumus: `SUM(${h}${BARIS_JUDUL + 1}:${h}${r - 1})`, nilai } : nilai, BA);
  });
  return selesai(L, r + 1, lebar, ttd, tglTandaTangan(sampai), "Laporan Bulanan", "Saldo mencakup barang rusak dan usang yang belum dihapus.", true);
}

export function excelKartu(barang: { nama: string; satuan: string }, dari: string, sampai: string, saldoAwal: number, baris: BarisKartu[], ttd: Ttd): Buffer {
  const lebar = [4.7, 12, 38, 12, 9, 9, 10];
  const L = awal(ttd, "Kartu Stok Persediaan", `Periode ${tanggalPanjang(dari)} sampai ${tanggalPanjang(sampai)}`,
    ["No.", "Tanggal", "Uraian", "Harga Satuan (Rp)", "Masuk", "Keluar", "Saldo"]);
  L.gabung(8, 1, 8, 7, `Nama Barang: ${barang.nama} (${barang.satuan})`, { huruf: 10, tebal: true });
  let r = BARIS_JUDUL + 1;
  isiBaris(L, r++, [[null, K], [null, K], ["Saldo awal periode", B], [null, K], [null, K], [null, K], [saldoAwal, BA]]);
  baris.forEach((b, n) => {
    const uraian = uraianMutasi(b);
    isiBaris(L, r, [[n + 1, C], [tanggal(b.tanggal), C], [uraian, U], [b.harga, A], [b.masuk || "-", A], [b.keluar || "-", A], [b.saldo, A]]);
    L.tinggi.set(r++, tinggiTeks(uraian, lebar[2]));
  });
  const jumlah = (k: "masuk" | "keluar") => baris.reduce((n, b) => n + b[k], 0);
  L.gabung(r, 1, r, 4, "Jumlah dan saldo akhir", { ...B, rata: "center" });
  isiSisa(L, r, [jumlah("masuk"), jumlah("keluar"), baris.at(-1)?.saldo ?? saldoAwal]);
  return selesai(L, r + 1, lebar, ttd, tglTandaTangan(sampai), "Kartu Stok");
}

const isiSisa = (L: Lembar, r: number, nilai: number[]) => nilai.forEach((v, i) => L.isi(r, i + 5, v, BA));

export function excelTim(dari: string, sampai: string, data: PakaiTim[], ttd: Ttd): Buffer {
  const lebar = [6, 50, 16, 16];
  const L = awal(ttd, "Rekap Pemakaian Persediaan per Tim", `Periode ${tanggalPanjang(dari)} sampai ${tanggalPanjang(sampai)}`,
    ["No.", "Uraian Barang", "Satuan", "Jumlah"]);
  let r = BARIS_JUDUL + 1;
  for (const t of data) {
    L.gabung(r++, 1, r - 1, 4, t.tim, B);
    t.barang.forEach((b, n) => {
      isiBaris(L, r, [[n + 1, C], [b.nama, U], [b.satuan, C], [b.jumlah, A]]);
      L.tinggi.set(r++, tinggiTeks(b.nama, lebar[1]));
    });
  }
  return selesai(L, r, lebar, ttd, tglTandaTangan(sampai), "Pemakaian per Tim", "Dihitung dari pengajuan yang sudah diserahkan, menurut tanggal serah.");
}

export function jawabExcel(berkas: Buffer, nama: string) {
  const aman = nama.replace(/[^A-Za-z0-9 ._-]+/g, " ").replace(/\s+/g, " ").trim();
  return new NextResponse(new Uint8Array(berkas), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${aman}.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
}
