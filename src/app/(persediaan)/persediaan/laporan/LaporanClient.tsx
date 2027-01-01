"use client";

import { Fragment, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import PilihCari from "@/components/PilihCari";
import { JudulHalaman, KeadaanGagal, KeadaanKosong, Segmen, TabHalaman } from "@/components/ui";
import { MemuatPanel } from "../Memuat";
import { ambil, angka, hariIni, INPUT, KELOMPOK, tanggal, tanggalPanjang, uraianMutasi } from "@/lib/persediaan/klien";
import type { Identitas } from "@/lib/persediaan/ttd";

type Orang = { nama: string; nip: string } | null;
type Ttd = { kepala: Orang; pengelola: Orang; kantor: Identitas };

interface Rekap {
  barang_id: string;
  harga: number;
  nama: string;
  satuan: string;
  kelompok: string;
  awal: number;
  masuk: number;
  keluar: number;
  penyesuaian: number;
  dihapus: number;
  akhir: number;
  rusak_usang: number;
}
interface Barang { barang_id: string; nama: string; satuan: string; aktif: boolean }
interface PakaiTim { tim: string; barang: { barang_id: string; nama: string; satuan: string; jumlah: number }[] }
interface Kartu {
  ttd: Ttd;
  saldo_awal: number;
  baris: { tanggal: string; jenis: string; harga: number; keterangan: string; masuk: number; keluar: number; ditandai: number; saldo: number }[];
}

const namaBulan = (b: string) => new Date(`${b}-01T00:00:00Z`).toLocaleDateString("id-ID", { timeZone: "UTC", month: "long", year: "numeric" });

/** Muat JSON; `url` kosong = belum perlu. Hasil lama tidak ditampilkan saat url berganti. */
function useData<T>(url: string) {
  const [hasil, setHasil] = useState<{ kunci: string; data?: T; galat?: string } | null>(null);
  const [versi, setVersi] = useState(0);
  const kunci = `${url}#${versi}`;
  useEffect(() => {
    if (!url) return;
    let lepas = false;
    ambil<T>(url)
      .then((j) => {
        if (!lepas) setHasil({ kunci, data: j });
      })
      .catch((e: Error) => {
        if (!lepas) setHasil({ kunci, galat: e.message });
      });
    return () => {
      lepas = true;
    };
  }, [url, kunci]);
  const kini = hasil?.kunci === kunci ? hasil : null;
  return { data: kini?.data, galat: kini?.galat, ulang: () => setVersi((v) => v + 1) };
}

/** Geser "YYYY-MM" sebanyak n bulan. */
const geserBulan = (b: string, n: number) => {
  const [y, m] = b.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7);
};
const akhirBulanDari = (b: string) => {
  const [y, m] = b.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
};

type Periode = "BULAN_INI" | "BULAN_LALU" | "TAHUN_INI";
function rentang(p: Periode): [string, string] {
  const kini = hariIni();
  if (p === "BULAN_INI") return [`${kini.slice(0, 7)}-01`, kini];
  if (p === "TAHUN_INI") return [`${kini.slice(0, 4)}-01-01`, kini];
  const lalu = geserBulan(kini.slice(0, 7), -1);
  return [`${lalu}-01`, akhirBulanDari(lalu)];
}

/** Ringkasan di HP, di atas pratinjau lembar yang lebar. Tidak ikut tercetak. */
function Ringkasan({ isi }: { isi: [string, string][] }) {
  return (
    <dl className="grid grid-cols-2 gap-3 sm:hidden print:hidden">
      {isi.map(([label, nilai]) => (
        <div key={label} className="min-w-0 rounded-xl border border-slate-200 bg-white p-3">
          <dt className="text-xs text-slate-500">{label}</dt>
          <dd className="break-words text-xl font-semibold tabular-nums text-slate-900">{nilai}</dd>
        </div>
      ))}
    </dl>
  );
}

// Lembar di layar sama dengan hasil cetak.
const CSS = `
.kertas { box-sizing: border-box; margin: 0 auto; padding: 10mm; background: #fff; color: #000; box-shadow: 0 1px 6px rgba(0,0,0,.2); font-family: Arial, Helvetica, sans-serif; line-height: 1.25; }
.kertas.tegak { width: 210mm; }
.kertas.lebar { width: 297mm; }
.kertas .kop { display: flex; align-items: center; gap: 4mm; border-bottom: 2px solid #000; padding-bottom: 2mm; font-size: 14pt; font-weight: 700; font-style: italic; line-height: 1.15; }
.kertas .kop img { height: 16mm; width: auto; }
.kertas .kop small { display: block; font-size: 8pt; font-weight: 400; font-style: normal; }
.kertas h2 { margin: 4mm 0 1mm; text-align: center; font-size: 12pt; font-weight: 700; text-transform: uppercase; }
.kertas .sub { margin: 0 0 3mm; text-align: center; font-size: 10pt; }
.kertas table { width: 100%; border-collapse: collapse; font-size: 8.5pt; }
.kertas th, .kertas td { border: 1px solid #000; padding: 1mm 1.2mm; vertical-align: middle; }
.kertas th { background: #e5e7eb; text-align: center; font-weight: 700; }
.kertas td.n { text-align: right; white-space: nowrap; }
.kertas td.c { text-align: center; }
.kertas td.u { overflow-wrap: anywhere; }
.kertas tr.tebal td { font-weight: 700; }
.kertas tr { break-inside: avoid; }
.kertas .catatan { margin: 1.5mm 0 0; font-size: 7.5pt; }
.kertas .ttd { display: flex; justify-content: space-between; margin-top: 6mm; text-align: center; font-size: 10pt; break-inside: avoid; break-before: avoid; }
.kertas .ttd > div { width: 75mm; }
.kertas .ttd .ruang { height: 22mm; }
.kertas .ttd .nama { font-weight: 700; text-decoration: underline; min-height: 1.25em; }
@media print {
  html, body { margin: 0 !important; padding: 0 !important; background: #fff !important; }
  .kertas, .kertas.tegak, .kertas.lebar { width: auto; margin: 0; padding: 0 0.5mm; box-shadow: none; }
  .kertas, .kertas * { print-color-adjust: exact; -webkit-print-color-adjust: exact; }
}
`;

function Tanda({ atas, jabatan, orang }: { atas: string[]; jabatan?: string; orang: Orang }) {
  return (
    <div>
      {atas.map((t) => <div key={t}>{t}</div>)}
      {jabatan && <div>{jabatan}</div>}
      <div className="ruang" />
      <div className="nama">{orang?.nama ?? "\u00a0"}</div>
      <div>NIP. {orang?.nip ?? ""}</div>
    </div>
  );
}

/** Lembar cetak: kop, judul, isi, tanda tangan Kepala (kiri) dan Pengelola (kanan). */
function Lembar({ lebar, excel, judul, sub, tglTtd, ttd, children }: { lebar?: boolean; excel: string; judul: string; sub: string; tglTtd: string; ttd: Ttd; children: React.ReactNode }) {
  return (
    <>
      <style>{`@page { size: A4 ${lebar ? "landscape" : "portrait"}; margin: 10mm; }\n${CSS}`}</style>
      <div className="flex flex-wrap items-center gap-2 print:hidden">
        <button type="button" onClick={() => window.print()} className="ui-btn ui-btn-utama min-h-11">Cetak</button>
        <a href={excel} download className="ui-btn ui-btn-sekunder min-h-11">Unduh Excel</a>
        <p className="text-xs text-slate-500">Kertas A4 {lebar ? "mendatar" : "tegak"}. Di dialog cetak, pakai skala 100%.</p>
      </div>
      {(!ttd.kepala || !ttd.pengelola) && (
        <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800 print:hidden">
          Penanda tangan belum lengkap. Pilih Kepala BPS dan Pengelola Barang di Pengaturan, tab Penanda tangan.
        </p>
      )}
      <div className="overflow-x-auto print:overflow-visible">
        <div className={`kertas ${lebar ? "lebar" : "tegak"}`}>
          <div className="kop">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo-bps.png" alt="Logo BPS" />
            <div>
              BADAN PUSAT STATISTIK<br />{ttd.kantor.nama_kabupaten.toUpperCase()}
              {ttd.kantor.alamat && <small>{ttd.kantor.alamat}</small>}
              <small>{[ttd.kantor.web && `Homepage: ${ttd.kantor.web}`, ttd.kantor.email && `E-mail : ${ttd.kantor.email}`].filter(Boolean).join(" ")}</small>
            </div>
          </div>
          <h2>{judul}</h2>
          <p className="sub">{sub}</p>
          {children}
          <div className="ttd">
            <Tanda atas={["Mengetahui,"]} jabatan={`Kepala BPS ${ttd.kantor.nama_kabupaten}`} orang={ttd.kepala} />
            <Tanda atas={[`${ttd.kantor.kota_ttd}, ${tanggalPanjang(tglTtd)}`]} jabatan="Petugas Pengelola Persediaan" orang={ttd.pengelola} />
          </div>
        </div>
      </div>
    </>
  );
}

export default function LaporanClient() {
  // Dari halaman Stok: ?barang_id= langsung membuka kartu barang itu.
  const barangAwal = useSearchParams().get("barang_id") ?? "";
  const [tab, setTab] = useState(barangAwal ? "kartu" : "bulanan");
  const [barangId, setBarangId] = useState(barangAwal);
  const [dariUrl, setDariUrl] = useState(barangAwal);
  if (barangAwal !== dariUrl) {
    setDariUrl(barangAwal);
    if (barangAwal) {
      setBarangId(barangAwal);
      setTab("kartu");
    }
  }
  const pilihBarang = (v: string) => {
    setBarangId(v);
    window.history.replaceState(null, "", v ? `?barang_id=${v}` : window.location.pathname);
  };
  return (
    <main className="mx-auto max-w-[90rem] space-y-4 p-4 print:m-0 print:max-w-none print:space-y-0 print:p-0">
      <div className="print:hidden">
        <JudulHalaman judul="Laporan" keterangan="Saldo mencakup barang rusak dan usang yang belum dihapus, sama dengan BA." />
      </div>
      <div className="print:hidden">
        <TabHalaman aktif={tab} onPilih={setTab} tab={[{ id: "bulanan", nama: "Laporan bulanan" }, { id: "kartu", nama: "Kartu stok" }, { id: "tim", nama: "Pemakaian tim" }]} />
      </div>
      {tab === "bulanan" ? <Bulanan /> : tab === "tim" ? <PerTim /> : <KartuStok barangId={barangId} onPilih={pilihBarang} />}
    </main>
  );
}

function Bulanan() {
  const [bulan, setBulan] = useState(() => hariIni().slice(0, 7));
  const { data, galat, ulang } = useData<{ items: Rekap[]; ttd: Ttd }>(bulan ? `/api/persediaan/laporan?bulan=${bulan}` : "");
  const items = data?.items ?? [];
  const kolom: [string, (i: Rekap) => number][] = [
    ["Saldo Awal", (i) => i.awal], ["Masuk", (i) => i.masuk], ["Keluar", (i) => i.keluar], ["Penye\u00adsuaian", (i) => i.penyesuaian],
    ["Dihapus", (i) => i.dihapus], ["Saldo Akhir", (i) => i.akhir], ["Rusak/ Usang", (i) => i.rusak_usang],
  ];
  const jumlah = (f: (i: Rekap) => number) => items.reduce((n, i) => n + f(i), 0);
  // Tanda tangan bertanggal akhir bulan, atau hari ini bila bulannya belum selesai.
  const akhirBulan = () => {
    const t = akhirBulanDari(bulan);
    return t < hariIni() ? t : hariIni();
  };
  let no = 0;
  return (
    <section className="space-y-4 print:space-y-0">
      <div className="flex max-w-sm items-end gap-2 print:hidden">
        <button type="button" aria-label="Bulan sebelumnya" disabled={!bulan} onClick={() => setBulan(geserBulan(bulan, -1))} className="ui-btn ui-btn-sekunder min-h-11 min-w-11">‹</button>
        <label className="block min-w-0 flex-1 text-sm">
          <span className="font-medium">Bulan</span>
          <input type="month" value={bulan} max={hariIni().slice(0, 7)} onChange={(e) => setBulan(e.target.value)} className={`mt-1 ${INPUT}`} />
        </label>
        <button type="button" aria-label="Bulan berikutnya" disabled={!bulan || bulan >= hariIni().slice(0, 7)} onClick={() => setBulan(geserBulan(bulan, 1))} className="ui-btn ui-btn-sekunder min-h-11 min-w-11">›</button>
      </div>
      {!bulan ? (
        <KeadaanKosong>Pilih bulan.</KeadaanKosong>
      ) : galat ? (
        <KeadaanGagal pesan={galat} onCobaLagi={ulang} />
      ) : !data ? (
        <MemuatPanel nama="laporan" baris={5} />
      ) : !items.length ? (
        <KeadaanKosong>Tidak ada persediaan pada bulan ini.</KeadaanKosong>
      ) : (
        <>
        <Ringkasan isi={[["Saldo akhir", angka(jumlah((i) => i.akhir))], ["Nilai akhir", `Rp${angka(jumlah((i) => i.akhir * i.harga))}`]]} />
        <Lembar lebar excel={`/api/persediaan/laporan?bulan=${bulan}&xlsx=1`} judul="Laporan Persediaan Bulanan" sub={`Bulan ${namaBulan(bulan)}`} tglTtd={akhirBulan()} ttd={data.ttd}>
          <table>
            <thead>
              <tr>
                <th>No.</th>
                <th>Uraian Barang</th>
                <th>Satuan</th>
                <th>Harga Satuan (Rp)</th>
                {kolom.map(([k]) => <th key={k}>{k}</th>)}
                <th>Nilai Akhir (Rp)</th>
              </tr>
            </thead>
            <tbody>
              {KELOMPOK.map(([kode, judul]) => {
                const isi = items.filter((i) => i.kelompok === kode);
                if (!isi.length) return null;
                return (
                  <Fragment key={kode}>
                    <tr className="tebal"><td colSpan={kolom.length + 5}>{judul}</td></tr>
                    {isi.map((i) => (
                      <tr key={`${i.barang_id}|${i.harga}`}>
                        <td className="c">{++no}</td>
                        <td className="u">{i.nama}</td>
                        <td className="c">{i.satuan}</td>
                        <td className="n">{angka(i.harga)}</td>
                        {kolom.map(([k, f]) => <td key={k} className="n">{angka(f(i))}</td>)}
                        <td className="n">{angka(i.akhir * i.harga)}</td>
                      </tr>
                    ))}
                  </Fragment>
                );
              })}
              <tr className="tebal">
                <td colSpan={4} className="c">Total</td>
                {kolom.map(([k, f]) => <td key={k} className="n">{angka(jumlah(f))}</td>)}
                <td className="n">{angka(jumlah((i) => i.akhir * i.harga))}</td>
              </tr>
            </tbody>
          </table>
          <p className="catatan">Saldo mencakup barang rusak dan usang yang belum dihapus.</p>
        </Lembar>
        </>
      )}
    </section>
  );
}

function KartuStok({ barangId, onPilih }: { barangId: string; onPilih: (id: string) => void }) {
  const [dari, setDari] = useState(() => `${hariIni().slice(0, 7)}-01`);
  const [sampai, setSampai] = useState(hariIni);
  const daftar = useData<{ barang: Barang[] }>("/api/persediaan/stok?semua=1");
  const sah = !!dari && !!sampai && dari <= sampai;
  const { data, galat, ulang } = useData<Kartu>(barangId && sah ? `/api/persediaan/kartu?barang_id=${barangId}&dari=${dari}&sampai=${sampai}` : "");
  const barang = daftar.data?.barang.find((b) => b.barang_id === barangId);
  return (
    <section className="space-y-4 print:space-y-0">
      <div className="grid gap-3 sm:grid-cols-[2fr_1fr_1fr] print:hidden">
        <div className="text-sm">
          <label htmlFor="barang" className="font-medium">Barang</label>
          <div className="mt-1">
            <PilihCari id="barang" value={barangId} kosong="(Pilih barang)" className={INPUT} onChange={(v) => onPilih(v ?? "")}
              opsi={(daftar.data?.barang ?? []).map((b) => ({ value: b.barang_id, label: `${b.nama} (${b.satuan})${b.aktif ? "" : " - nonaktif"}` }))} />
          </div>
        </div>
        <IsianTanggal dari={dari} sampai={sampai} setDari={setDari} setSampai={setSampai} />
      </div>
      <PilihPeriode dari={dari} sampai={sampai} setDari={setDari} setSampai={setSampai} />
      {daftar.galat ? (
        <KeadaanGagal pesan={daftar.galat} onCobaLagi={daftar.ulang} />
      ) : !barangId ? (
        <KeadaanKosong>Pilih barang untuk melihat kartu stok.</KeadaanKosong>
      ) : !sah ? (
        <KeadaanKosong>Periksa tanggal awal dan akhir.</KeadaanKosong>
      ) : galat ? (
        <KeadaanGagal pesan={galat} onCobaLagi={ulang} />
      ) : !data ? (
        <MemuatPanel nama="kartu stok" baris={4} />
      ) : (
        <>
        <Ringkasan isi={[["Saldo akhir", `${angka(data.baris.at(-1)?.saldo ?? data.saldo_awal)} ${barang?.satuan ?? ""}`], ["Masuk / keluar", `${angka(data.baris.reduce((n, b) => n + b.masuk, 0))} / ${angka(data.baris.reduce((n, b) => n + b.keluar, 0))}`]]} />
        <Lembar excel={`/api/persediaan/kartu?barang_id=${barangId}&dari=${dari}&sampai=${sampai}&xlsx=1`} judul="Kartu Stok Persediaan" sub={`Periode ${tanggalPanjang(dari)} sampai ${tanggalPanjang(sampai)}`} tglTtd={sampai < hariIni() ? sampai : hariIni()} ttd={data.ttd}>
          <p style={{ margin: "0 0 2mm", fontSize: "10pt" }}>Nama Barang: <b>{barang?.nama}</b><br />Satuan: {barang?.satuan}</p>
          <table>
            <thead>
              <tr>
                <th>No.</th>
                <th>Tanggal</th>
                <th>Uraian</th>
                <th>Harga Satuan (Rp)</th>
                <th>Masuk</th>
                <th>Keluar</th>
                <th>Saldo</th>
              </tr>
            </thead>
            <tbody>
              <tr className="tebal">
                <td />
                <td />
                <td>Saldo awal periode</td>
                <td />
                <td />
                <td />
                <td className="n">{angka(data.saldo_awal)}</td>
              </tr>
              {data.baris.map((b, n) => (
                <tr key={n}>
                  <td className="c">{n + 1}</td>
                  <td className="c" style={{ whiteSpace: "nowrap" }}>{tanggal(b.tanggal)}</td>
                  <td className="u">{uraianMutasi(b)}</td>
                  <td className="n">{angka(b.harga)}</td>
                  <td className="n">{b.masuk ? angka(b.masuk) : "-"}</td>
                  <td className="n">{b.keluar ? angka(b.keluar) : "-"}</td>
                  <td className="n">{angka(b.saldo)}</td>
                </tr>
              ))}
              <tr className="tebal">
                <td colSpan={4} className="c">Jumlah dan saldo akhir</td>
                <td className="n">{angka(data.baris.reduce((n, b) => n + b.masuk, 0))}</td>
                <td className="n">{angka(data.baris.reduce((n, b) => n + b.keluar, 0))}</td>
                <td className="n">{angka(data.baris.at(-1)?.saldo ?? data.saldo_awal)}</td>
              </tr>
            </tbody>
          </table>
        </Lembar>
        </>
      )}
    </section>
  );
}

interface PropPeriode { dari: string; sampai: string; setDari: (v: string) => void; setSampai: (v: string) => void }

function IsianTanggal({ dari, sampai, setDari, setSampai }: PropPeriode) {
  return (
    <>
      <label className="block text-sm">
        <span className="font-medium">Dari</span>
        <input type="date" value={dari} max={sampai} onChange={(e) => setDari(e.target.value)} className={`mt-1 ${INPUT}`} />
      </label>
      <label className="block text-sm">
        <span className="font-medium">Sampai</span>
        <input type="date" value={sampai} min={dari} onChange={(e) => setSampai(e.target.value)} className={`mt-1 ${INPUT}`} />
      </label>
    </>
  );
}

function PilihPeriode({ dari, sampai, setDari, setSampai }: PropPeriode) {
  return (
    <div className="print:hidden">
      <Segmen<Periode | "">
        label="Pilih cepat periode"
        aktif={(["BULAN_INI", "BULAN_LALU", "TAHUN_INI"] as const).find((p) => rentang(p).join() === `${dari},${sampai}`) ?? ""}
        onPilih={(p) => {
          if (!p) return;
          const [a, b] = rentang(p);
          setDari(a);
          setSampai(b);
        }}
        pilihan={[{ id: "BULAN_INI", nama: "Bulan ini" }, { id: "BULAN_LALU", nama: "Bulan lalu" }, { id: "TAHUN_INI", nama: "Tahun ini" }]}
      />
    </div>
  );
}

/** Jumlah barang yang sudah diserahkan, dikelompokkan per tim. */
function PerTim() {
  const [dari, setDari] = useState(() => `${hariIni().slice(0, 7)}-01`);
  const [sampai, setSampai] = useState(hariIni);
  const sah = !!dari && !!sampai && dari <= sampai;
  const url = `/api/persediaan/laporan/tim?dari=${dari}&sampai=${sampai}`;
  const { data, galat, ulang } = useData<{ tim: PakaiTim[]; ttd: Ttd }>(sah ? url : "");
  return (
    <section className="space-y-4 print:space-y-0">
      <div className="grid max-w-xl gap-3 sm:grid-cols-2 print:hidden">
        <IsianTanggal dari={dari} sampai={sampai} setDari={setDari} setSampai={setSampai} />
      </div>
      <PilihPeriode dari={dari} sampai={sampai} setDari={setDari} setSampai={setSampai} />
      {!sah ? (
        <KeadaanKosong>Periksa tanggal awal dan akhir.</KeadaanKosong>
      ) : galat ? (
        <KeadaanGagal pesan={galat} onCobaLagi={ulang} />
      ) : !data ? (
        <MemuatPanel nama="pemakaian tim" baris={4} />
      ) : !data.tim.length ? (
        <KeadaanKosong>Tidak ada barang yang diserahkan pada periode ini.</KeadaanKosong>
      ) : (
        <Lembar excel={`${url}&xlsx=1`} judul="Rekap Pemakaian Persediaan per Tim" sub={`Periode ${tanggalPanjang(dari)} sampai ${tanggalPanjang(sampai)}`} tglTtd={sampai < hariIni() ? sampai : hariIni()} ttd={data.ttd}>
          <table>
            <thead>
              <tr>
                <th>No.</th>
                <th>Uraian Barang</th>
                <th>Satuan</th>
                <th>Jumlah</th>
              </tr>
            </thead>
            <tbody>
              {data.tim.map((t) => (
                <Fragment key={t.tim}>
                  <tr className="tebal"><td colSpan={4}>{t.tim}</td></tr>
                  {t.barang.map((b, n) => (
                    <tr key={b.barang_id}>
                      <td className="c">{n + 1}</td>
                      <td className="u">{b.nama}</td>
                      <td className="c">{b.satuan}</td>
                      <td className="n">{angka(b.jumlah)}</td>
                    </tr>
                  ))}
                </Fragment>
              ))}
            </tbody>
          </table>
          <p className="catatan">Dihitung dari pengajuan yang sudah diserahkan, menurut tanggal serah.</p>
        </Lembar>
      )}
    </section>
  );
}
