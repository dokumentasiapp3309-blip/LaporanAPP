/** BA Hasil Opname Phisik (Stock Opname) Persediaan, mengikuti contoh 11-12-2026. */
import { formatTanggalKegiatan } from "@/lib/format-tanggal";
import { LOGO_BPS } from "./ba-logo";
import type { Identitas } from "./ttd";
import { Lembar, type Gaya } from "./xlsx-mini";

export interface DataBA {
  tanggal: string;
  nomor_ba: string;
  tanggal_ttd: string;
  kepala_nama: string;
  kepala_nip: string;
  pengelola_nama: string;
  pengelola_nip: string;
}
export interface BarisBA {
  nama: string;
  satuan: string;
  kelompok: string;
  harga: number;
  fisik_siap: number;
  fisik_rusak: number;
  fisik_usang: number;
}

const SATUAN = ["", "satu", "dua", "tiga", "empat", "lima", "enam", "tujuh", "delapan", "sembilan", "sepuluh", "sebelas"];
export function terbilang(n: number): string {
  const sambung = (a: string, sisa: number) => (sisa ? `${a} ${terbilang(sisa)}` : a);
  if (n < 12) return SATUAN[n];
  if (n < 20) return `${SATUAN[n - 10]} belas`;
  if (n < 100) return sambung(`${SATUAN[Math.floor(n / 10)]} puluh`, n % 10);
  if (n < 200) return sambung("seratus", n - 100);
  if (n < 1000) return sambung(`${SATUAN[Math.floor(n / 100)]} ratus`, n % 100);
  if (n < 2000) return sambung("seribu", n - 1000);
  return sambung(`${terbilang(Math.floor(n / 1000))} ribu`, n % 1000);
}

const KELOMPOK = [["REGULER", "Persediaan Reguler"], ["SISA_KEGIATAN", "Sisa Kegiatan Sensus dan Survey"]] as const;
const LEBAR = [4.7, 39.4, 9.8, 11.8, 9.4, 12.6, 9.6, 9.8, 9.3, 11.8];
const HALAMAN = 900; // perkiraan tinggi isi satu halaman (pt) setelah disesuaikan ke lebar A4

export function buatBA(o: DataBA, data: BarisBA[], kantor: Identitas): Buffer {
  const L = new Lembar();
  const kop: [string, Gaya][] = [
    ["BADAN PUSAT STATISTIK", { huruf: 14, tebal: true, miring: true }],
    [kantor.nama_kabupaten.toUpperCase(), { huruf: 14, tebal: true, miring: true }],
    [kantor.alamat, { huruf: 8 }],
    [[kantor.web && `Homepage: ${kantor.web}`, kantor.email && `E-mail : ${kantor.email}`].filter(Boolean).join("  "), { huruf: 8 }],
  ];
  kop.forEach(([teks, g], i) => {
    L.tinggi.set(i + 1, i < 2 ? 18 : 13);
    const gaya: Gaya = i === 3 ? { ...g, bingkai: "bawah" } : g;
    if (i === 3) L.isi(4, 1, null, gaya);
    L.gabung(i + 1, 2, i + 1, 10, teks, { ...gaya, rata: "left", inden: 8 });
  });

  L.gabung(6, 1, 6, 10, "BERITA ACARA HASIL OPNAME PHISIK (STOCK OPNAME) PERSEDIAAN", { huruf: 11, tebal: true, rata: "center" });
  L.gabung(7, 1, 7, 10, `Nomor: ${o.nomor_ba}`, { huruf: 10, rata: "center" });
  const [hari] = formatTanggalKegiatan(o.tanggal, o.tanggal).split(",");
  const [th, bl, tg] = o.tanggal.split("-").map(Number);
  const bulan = formatTanggalKegiatan(o.tanggal, o.tanggal).split(" ")[2];
  L.gabung(9, 1, 9, 10,
    `          Pada hari ini ${hari.toLowerCase()} tanggal ${terbilang(tg)} bulan ${bulan.toLowerCase()} tahun ${terbilang(th)}, kami telah melaksanakan opname phisik barang persediaan dengan hasil rincian sebagai berikut :`,
    { rata: "left", bungkus: true, atas: true });
  L.tinggi.set(9, 27);
  if (bl < 1) throw new Error("Tanggal opname tidak sah.");

  const J: Gaya = { tebal: true, rata: "center", bungkus: true, bingkai: "kotak" };
  L.gabung(11, 1, 12, 1, "No.", J);
  L.gabung(11, 2, 12, 2, "Uraian Barang", J);
  L.gabung(11, 3, 12, 3, "Satuan", J);
  L.gabung(11, 4, 12, 4, "Harga Beli Satuan (Rupiah)", J);
  L.gabung(11, 5, 11, 6, "Total Persediaan", J);
  L.gabung(11, 7, 11, 8, "Barang Rusak", J);
  L.gabung(11, 9, 11, 10, "Barang Usang", J);
  [5, 7, 9].forEach((c) => {
    L.isi(12, c, "Jumlah", J);
    L.isi(12, c + 1, "Harga Total (Rupiah)", J);
  });
  ["(1)", "(2)", "(3)", "(4)", "(5)", "(6) = (4) x (5)", "(7)", "(8) = (4) x (7)", "(9)", "(10) = (4) x (9)"]
    .forEach((t, i) => L.isi(13, i + 1, t, { huruf: 7, rata: "center", bingkai: "kotak" }));
  L.tinggi.set(11, 16);
  L.tinggi.set(12, 36);

  const K: Gaya = { huruf: 8, bingkai: "kotak" };
  const A: Gaya = { ...K, angka: true, rata: "right" };
  const T: Gaya = { ...K, rata: "center", angka: true };
  const total = [0, 0, 0, 0, 0, 0]; // kolom E..J
  let r = 14;
  let no = 0;
  // Baris yang habis (jumlah 0) tidak dicetak.
  const ada = data.filter((x) => x.fisik_siap + x.fisik_rusak + x.fisik_usang > 0);
  for (const [kode, judul] of KELOMPOK) {
    L.isi(r, 1, null, K);
    L.isi(r, 2, judul, { tebal: true, bingkai: "kotak" });
    for (let c = 3; c <= 10; c++) L.isi(r, c, null, K);
    L.tinggi.set(r++, 16);
    for (const x of ada.filter((b) => b.kelompok === kode)) {
      const jml = x.fisik_siap + x.fisik_rusak + x.fisik_usang;
      L.isi(r, 1, ++no, T);
      L.isi(r, 2, x.nama, { ...K, bungkus: true });
      L.isi(r, 3, x.satuan, K);
      L.isi(r, 4, x.harga, A);
      ([[5, jml], [7, x.fisik_rusak], [9, x.fisik_usang]] as const).forEach(([c, n]) => {
        const huruf = String.fromCharCode(64 + c);
        L.isi(r, c, n || null, T);
        L.isi(r, c + 1, n ? { rumus: `D${r}*${huruf}${r}`, nilai: x.harga * n } : null, A);
        total[c - 5] += n;
        total[c - 4] += x.harga * n;
      });
      L.tinggi.set(r++, x.nama.length > 44 ? 24 : 16);
    }
  }

  const akhir = r - 1;
  const barisTotal = r;
  L.gabung(r, 1, r, 4, "Total", { rata: "center", bingkai: "kotak" });
  total.forEach((nilai, i) =>
    L.isi(r, i + 5, { rumus: `SUM(${"EFGHIJ"[i]}14:${"EFGHIJ"[i]}${akhir})`, nilai }, { rata: i % 2 ? "right" : "center", angka: true, bingkai: "kotak" }));
  L.tinggi.set(r++, 16);
  L.gabung(r, 1, r, 5, "Total Persediaan - Barang Rusak - Barang Usang = (11) - (12) - (13)", { rata: "center", bingkai: "kotak" });
  L.gabung(r, 6, r, 10, { rumus: `F${barisTotal}-H${barisTotal}-J${barisTotal}`, nilai: total[1] - total[3] - total[5] }, { rata: "left", angka: true, bingkai: "kotak" });
  L.tinggi.set(r++, 16);

  const C: Gaya = { rata: "center" };
  const N: Gaya = { rata: "center", tebal: true };
  const ttd = (kiri: string, kanan: string, g: Gaya = C) => {
    if (kiri) L.gabung(r, 1, r, 2, kiri, g);
    if (kanan) L.gabung(r, 8, r, 10, kanan, g);
    L.tinggi.set(r++, 14);
  };
  const tglTtd = formatTanggalKegiatan(o.tanggal_ttd, o.tanggal_ttd).replace(/^[^,]+,\s*/, "");
  ttd("", "");
  ttd("", `${kantor.kota_ttd}, ${tglTtd}`);
  ttd("Mengetahui,", "Petugas Pengelola Persediaan");
  ttd("Penanggungjawab KPB", "");
  ttd(`Kepala BPS ${kantor.nama_kabupaten}`, "");
  for (let i = 0; i < 5; i++) ttd("", "");
  ttd(o.kepala_nama, o.pengelola_nama, N);
  ttd(`NIP. ${o.kepala_nip}`, `NIP. ${o.pengelola_nip}`);

  // Bila tanda tangan terpotong ke halaman berikutnya, pindahkan bersama 3 baris barang terakhir.
  const tinggi = (a: number, b: number) => {
    let n = 0;
    for (let i = a; i <= b; i++) n += L.tinggi.get(i) ?? 12;
    return n;
  };
  const ulang = tinggi(11, 13);
  let pakai = 0;
  const pindah = barisTotal - 4;
  for (let i = 1; i < r; i++) {
    const t = L.tinggi.get(i) ?? 12;
    if (pakai + t > HALAMAN) pakai = ulang;
    if (i === pindah + 1 && pakai + tinggi(i, r - 1) > HALAMAN && pindah > 16) {
      L.jeda.push(pindah);
      break;
    }
    pakai += t;
  }

  return L.berkas({ nama: "BA Opname", lebar: LEBAR, ulang: [11, 13], gambar: { png: Buffer.from(LOGO_BPS, "base64"), cx: 950000, cy: 712000 } });
}
