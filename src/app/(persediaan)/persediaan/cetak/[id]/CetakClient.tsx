"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import { formatTanggalKegiatan } from "@/lib/format-tanggal";
import { hariIniWIB } from "@/lib/tanggal";
import { ambil } from "@/lib/persediaan/klien";
import type { Identitas } from "@/lib/persediaan/ttd";
import { MemuatPanel } from "../../Memuat";

type Orang = { nama: string; nip: string } | null;
type Item = { nama: string; satuan: string; kode: string | null; jumlah_diminta: number; jumlah_diserahkan: number | null };
type Data = {
  permintaan: {
    nomor: string; status: string; tim_nama: string; diajukan_at: string;
    pemohon_nama: string; ketua_nama: string; ketua_nip: string;
  };
  items: Item[];
  kantor: Identitas;
  ttd: { pengelola: Orang; kasubbag: Orang };
};

const BARIS = 9;
const KOLOM = [["No", 5], ["Nama Barang", 42], ["Kode Barang", 19], ["Banyaknya", 10], ["Satuan", 9], ["Ket", 15]] as const;

// Tinggi bagian sedikit di bawah 148,5mm agar pembulatan printer tidak menambah halaman kosong.
const CSS = `
.lembar { width: 210mm; margin: 0 auto 16px; background: #fff; color: #000; box-shadow: 0 1px 6px rgba(0,0,0,.2);
  font-family: Arial, Helvetica, sans-serif; line-height: 1.2; }
.bagian { box-sizing: border-box; height: 148.2mm; padding: 5mm 8mm; overflow: hidden; }
.lembar.a4 { height: 296.6mm; }
.kop { display: flex; align-items: center; gap: 4mm; font-size: 18pt; font-weight: 700; line-height: 1.1; }
.kop img { height: 14mm; width: auto; }
.judul { text-align: center; font-weight: 700; margin: 2mm 0 1.5mm; line-height: 1.3; }
.tabel { width: 100%; border-collapse: collapse; table-layout: fixed; font-size: 10pt; }
.tabel th, .tabel td { border: 1px solid #000; height: 17pt; padding: 0 1mm; text-align: center; line-height: 1.05; overflow-wrap: anywhere; }
.tabel th { padding: 0; font-size: 9pt; }
.tabel td.nama { text-align: left; }
.tabel td.nama.panjang, .tabel td.kecil { font-size: 8pt; }
.tabel td.nama.sangat-panjang { font-size: 7pt; }
.tanggal { margin: 2mm 0 0; text-align: right; padding-right: 8mm; font-size: 10pt; }
.ttd { display: grid; grid-template-columns: repeat(3, 1fr); gap: 4mm; text-align: center; font-size: 9pt; }
.ttd .ruang { height: 13.5mm; }
.ttd .nama-ttd { font-weight: 700; text-decoration: underline; min-height: 1.2em; }
.catatan { margin: 2mm 0 0; font-size: 8pt; }
@media print {
  html, body { margin: 0 !important; padding: 0 !important; background: #fff !important; }
  .lembar { margin: 0; box-shadow: none; print-color-adjust: exact; -webkit-print-color-adjust: exact; }
  .lembar + .lembar { break-before: page; }
}
`;

function potong<T>(arr: T[], n: number): T[][] {
  const hasil: T[][] = [];
  for (let i = 0; i < arr.length; i += n) hasil.push(arr.slice(i, i + n));
  return hasil;
}

function Ttd({ jabatan, orang }: { jabatan: string; orang: Orang }) {
  return (
    <div>
      <div>{jabatan}</div>
      <div className="ruang" />
      <div className="nama-ttd">{orang?.nama ?? "\u00a0"}</div>
      <div>NIP. {orang?.nip ?? ""}</div>
    </div>
  );
}

function Bagian({ data, items, awal }: { data: Data; items: Item[]; awal: number }) {
  const p = data.permintaan;
  const waktu = Date.parse(p.diajukan_at);
  // "Jumat, 1 Januari 2027" -> "1 Januari 2027"
  const hari = hariIniWIB(waktu);
  const tanggal = formatTanggalKegiatan(hari, hari).replace(/^[^,]+,\s*/, "");
  const jam = new Date(waktu + 7 * 3600_000).toISOString().slice(11, 16);

  // Pengaman: bila isi lebih tinggi dari setengah A4, perkecil seluruhnya agar tidak ada yang terpotong.
  const bagianRef = useRef<HTMLElement>(null);
  const isiRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const luar = bagianRef.current;
    const isi = isiRef.current;
    if (!luar || !isi) return;
    isi.style.transform = isi.style.width = "";
    const gaya = getComputedStyle(luar);
    const muat = luar.clientHeight - parseFloat(gaya.paddingTop) - parseFloat(gaya.paddingBottom);
    if (isi.offsetHeight <= muat) return;
    const skala = muat / isi.offsetHeight;
    isi.style.width = `${100 / skala}%`;
    isi.style.transform = `scale(${skala})`;
    isi.style.transformOrigin = "top left";
  });

  return (
    <section className="bagian" ref={bagianRef}>
      {/* flow-root: margin paragraf terakhir ikut terukur. */}
      <div ref={isiRef} style={{ display: "flow-root" }}>
      <div className="kop">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logo-bps.png" alt="Logo BPS" />
        <div>BADAN PUSAT STATISTIK<br />{data.kantor.nama_kabupaten.toUpperCase()}</div>
      </div>
      <div className="judul">
        <div style={{ fontSize: "14pt" }}>FORMULIR PERMINTAAN BARANG</div>
        <div style={{ fontSize: "12pt" }}>Nomor : {p.nomor}</div>
        <div style={{ fontSize: "10pt" }}>Tim : {p.tim_nama}</div>
      </div>
      <table className="tabel">
        <colgroup>{KOLOM.map(([k, w]) => <col key={k} style={{ width: `${w}%` }} />)}</colgroup>
        <thead><tr>{KOLOM.map(([k]) => <th key={k}>{k}</th>)}</tr></thead>
        <tbody>
          {Array.from({ length: BARIS }, (_, i) => {
            const it = items[i];
            return (
              <tr key={i}>
                <td>{it ? awal + i + 1 : ""}</td>
                <td className={`nama${it && it.nama.length > 90 ? " sangat-panjang" : it && it.nama.length > 40 ? " panjang" : ""}`}>{it?.nama}</td>
                <td className="kecil">{it?.kode}</td>
                <td>{it?.jumlah_diminta}</td>
                <td>{it?.satuan}</td>
                <td className="kecil">{p.status === "DISERAHKAN" && it && it.jumlah_diserahkan !== null && it.jumlah_diserahkan !== it.jumlah_diminta ? `Diserahkan: ${it.jumlah_diserahkan}` : ""}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="tanggal">{data.kantor.kota_ttd}, {tanggal}</p>
      <div className="ttd">
        <Ttd jabatan="Pengelola Barang" orang={data.ttd.pengelola} />
        <Ttd jabatan="Ka. Subbag Umum" orang={data.ttd.kasubbag} />
        <Ttd jabatan="Penerima Barang" orang={{ nama: p.ketua_nama, nip: p.ketua_nip }} />
      </div>
      <p className="catatan">Diajukan oleh: {p.pemohon_nama}, {tanggal} pukul {jam} WIB</p>
      </div>
    </section>
  );
}

export default function CetakClient({ id }: { id: string }) {
  const [data, setData] = useState<Data | null>(null);
  const [galat, setGalat] = useState("");

  useEffect(() => {
    let batal = false;
    ambil<Data>(`/api/persediaan/permintaan/${encodeURIComponent(id)}`)
      .then((j) => { if (!batal) setData(j); })
      .catch((e: Error) => { if (!batal) setGalat(e.message); });
    return () => { batal = true; };
  }, [id]);

  const pesan = galat || (data?.permintaan.status === "BATAL" ? "Pengajuan ini sudah dibatalkan, jadi tidak bisa dicetak." : "");

  // Antrean membuka halaman ini di tab baru dengan ?dari=antrean.
  const dariAntrean = typeof window !== "undefined" && new URLSearchParams(window.location.search).get("dari") === "antrean";
  const asal = dariAntrean ? { href: "/persediaan/antrean", nama: "Antrean" } : { href: "/persediaan/riwayat", nama: "Riwayat" };

  if (pesan) {
    return (
      <div className="m-4 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
        <p>{pesan}</p>
        <Link href={asal.href} className="mt-2 inline-flex min-h-11 items-center font-medium underline">Kembali ke {asal.nama}</Link>
      </div>
    );
  }
  if (!data) return <MemuatPanel nama="formulir" />;

  const bagian = potong(data.items, BARIS);
  const setengah = bagian.length <= 1;
  const lembar = potong(bagian.length ? bagian : [[]], 2);

  const p = data.permintaan;
  const pesanWa = `Halo, saya ${p.pemohon_nama} mengajukan permintaan barang nomor ${p.nomor} (${data.items.length} barang, tim ${p.tim_nama}). Mohon disiapkan.`;

  return (
    <main className="p-4 print:p-0">
      <style>{`@page { size: ${setengah ? "210mm 148.5mm" : "A4 portrait"}; margin: 0; }\n${CSS}`}</style>
      <div className="mb-4 flex flex-wrap items-center gap-2 print:hidden">
        <button type="button" onClick={() => window.print()} className="ui-btn ui-btn-utama min-h-11">Cetak</button>
        <Link href={asal.href} className="ui-btn ui-btn-sekunder min-h-11">Kembali ke {asal.nama}</Link>
        <p className="text-xs text-slate-500">
          Kertas: {setengah ? "210 × 148,5 mm (setengah A4)" : `A4, ${lembar.length} lembar`}. Di dialog cetak, pakai skala 100%.
        </p>
      </div>
      {p.status === "DIAJUKAN" && !dariAntrean && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white p-3 text-sm text-slate-800 print:hidden">
          <p>Cetak, tanda tangani, lalu bawa formulir ke pengelola barang untuk mengambil barang.</p>
          <a href={`https://wa.me/?text=${encodeURIComponent(pesanWa)}`} target="_blank" rel="noopener noreferrer" className="ui-btn ui-btn-sekunder min-h-11">Kabari lewat WhatsApp</a>
        </div>
      )}
      {(!data.ttd.pengelola || !data.ttd.kasubbag) && (
        <p className="mb-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800 print:hidden">
          Penandatangan belum lengkap, jadi nama dan NIP-nya kosong di formulir. Minta pengelola persediaan mengaturnya di Pengaturan.
        </p>
      )}
      <div className="overflow-x-auto print:overflow-visible">
        {lembar.map((l, i) => (
          <div key={i} className={`lembar${setengah ? "" : " a4"}`}>
            {l.map((items, j) => <Bagian key={j} data={data} items={items} awal={(i * 2 + j) * BARIS} />)}
          </div>
        ))}
      </div>
    </main>
  );
}
