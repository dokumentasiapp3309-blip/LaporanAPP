"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Dialog, JudulHalaman, KeadaanGagal, KeadaanKosong, Status, type JenisStatus } from "@/components/ui";
import { Sibuk, tanyaAlasan, toast } from "@/components/umpan-balik";
import { MemuatPanel } from "../Memuat";
import { formatTanggalKegiatan } from "@/lib/format-tanggal";
import { ambil, angka, INPUT, json, waktuWib } from "@/lib/persediaan/klien";

interface Ringkas {
  permintaan_id: string;
  nomor: string;
  status: string;
  diajukan_at: string;
  tim_nama: string;
  ketua_nama: string;
  jumlah_barang: number;
}

interface Item {
  barang_id: string;
  nama: string;
  satuan: string;
  jumlah_diminta: number;
  jumlah_diserahkan: number | null;
}

interface Terbaru {
  status: string;
  tanggal_serah: string | null;
  alasan_batal: string | null;
  dibatalkan_at: string | null;
  dibatalkan_nama: string | null;
}

const STATUS: Record<string, [JenisStatus, string]> = {
  DIAJUKAN: ["menunggu", "Diajukan"],
  DISERAHKAN: ["selesai", "Diserahkan"],
  BATAL: ["netral", "Batal"],
};

function Lencana({ status }: { status: string }) {
  const [jenis, teks] = STATUS[status] ?? ["netral", status];
  return <Status jenis={jenis}>{teks}</Status>;
}

type Halaman = { items: Ringkas[]; lanjut: boolean };
const muatHalaman = (lewati: number, cari: string) =>
  ambil<Halaman>(`/api/persediaan/permintaan?lewati=${lewati}&cari=${encodeURIComponent(cari)}`);

export default function RiwayatClient() {
  const [data, setData] = useState<Halaman | null>(null);
  const [galat, setGalat] = useState("");
  const [cari, setCari] = useState("");
  const [kata, setKata] = useState(""); // yang sudah dikirim ke server
  const [versi, setVersi] = useState(0);
  const [buka, setBuka] = useState<Ringkas | null>(null);
  const [galatLagi, setGalatLagi] = useState("");
  const [sedangLagi, setSedangLagi] = useState(false);
  const giliran = useRef(0); // jawaban untuk daftar lama diabaikan
  const berjalan = useRef(false);
  const ujung = useRef<HTMLDivElement>(null);

  /** Kosongkan daftar sebelum memuat dari awal. */
  const ulang = useCallback(() => {
    giliran.current++;
    berjalan.current = false;
    setData(null);
    setGalat("");
    setGalatLagi("");
    setSedangLagi(false);
  }, []);

  useEffect(() => {
    if (cari.trim() === kata) return;
    const t = setTimeout(() => {
      ulang();
      setKata(cari.trim());
    }, 400);
    return () => clearTimeout(t);
  }, [cari, kata, ulang]);

  useEffect(() => {
    const g = ++giliran.current;
    muatHalaman(0, kata)
      .then((j) => { if (g === giliran.current) { setGalat(""); setData(j); } })
      .catch((e: Error) => { if (g === giliran.current) setGalat(e.message); });
  }, [kata, versi]);

  const muatLagi = useCallback(async () => {
    if (!data?.lanjut || berjalan.current) return;
    berjalan.current = true;
    const g = giliran.current;
    setSedangLagi(true);
    setGalatLagi("");
    try {
      const j = await muatHalaman(data.items.filter((p) => p.status !== "DIAJUKAN").length, kata);
      if (g !== giliran.current) return;
      const ada = new Set(data.items.map((p) => p.permintaan_id));
      const baru = j.items.filter((p) => !ada.has(p.permintaan_id));
      // Tanpa baris baru, berhenti agar tidak meminta terus-menerus.
      setData({ items: [...data.items, ...baru], lanjut: j.lanjut && baru.length > 0 });
    } catch (e) {
      if (g === giliran.current) setGalatLagi((e as Error).message);
    }
    if (g === giliran.current) {
      berjalan.current = false;
      setSedangLagi(false);
    }
  }, [data, kata]);

  // Muat giliran berikutnya saat ujung daftar mendekati layar.
  useEffect(() => {
    const el = ujung.current;
    if (!el || galatLagi) return;
    const amati = new IntersectionObserver((x) => { if (x[0].isIntersecting) void muatLagi(); }, { rootMargin: "200px" });
    amati.observe(el);
    return () => amati.disconnect();
  }, [muatLagi, galatLagi]);

  function muatDariAwal() {
    ulang();
    setVersi((v) => v + 1);
  }

  const daftar = data?.items;
  return (
    <main className="mx-auto max-w-[90rem] space-y-4 p-4">
      <JudulHalaman judul="Riwayat saya" keterangan="Pengajuan persediaan yang Anda buat." />
      <div className="lg:w-96">
        <input type="search" value={cari} maxLength={50} onChange={(e) => setCari(e.target.value)} placeholder="Cari nomor, tim, Ketua, atau barang" aria-label="Cari pengajuan" className={INPUT} />
      </div>
      {galat ? (
        <KeadaanGagal pesan={galat} onCobaLagi={muatDariAwal} />
      ) : !daftar ? (
        <MemuatPanel nama="riwayat" baris={4} />
      ) : !daftar.length && kata ? (
        <KeadaanKosong>Tidak ada pengajuan yang cocok.</KeadaanKosong>
      ) : !daftar.length ? (
        <KeadaanKosong aksi={<Link href="/persediaan" className="ui-btn ui-btn-utama min-h-11">Pilih barang</Link>}>Belum ada pengajuan.</KeadaanKosong>
      ) : (
        <>
        <ul className="space-y-3 lg:hidden">
          {daftar.map((p) => (
            <li key={p.permintaan_id}>
              <button type="button" onClick={() => setBuka(p)} className="w-full rounded-xl border border-slate-200 bg-white p-4 text-left hover:border-slate-400 focus-visible:ring-2 focus-visible:ring-blue-600">
                <span className="flex flex-wrap items-center justify-between gap-2">
                  <span className="break-all text-sm font-semibold text-slate-900">{p.nomor}</span>
                  <Lencana status={p.status} />
                </span>
                <span className="mt-1 block text-sm text-slate-700">{p.jumlah_barang} barang, {p.tim_nama}</span>
                <span className="block text-xs text-slate-500">{waktuWib(p.diajukan_at)}, Ketua Tim {p.ketua_nama}</span>
              </button>
            </li>
          ))}
        </ul>
        <div className="hidden overflow-hidden rounded-xl border border-slate-200 bg-white lg:block">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 text-xs text-slate-500">
              <tr>
                <th scope="col" className="px-4 py-3 font-semibold">Nomor</th>
                <th scope="col" className="px-4 py-3 font-semibold">Diajukan</th>
                <th scope="col" className="px-4 py-3 font-semibold">Tim</th>
                <th scope="col" className="px-4 py-3 font-semibold">Ketua Tim</th>
                <th scope="col" className="px-4 py-3 text-right font-semibold">Barang</th>
                <th scope="col" className="px-4 py-3 font-semibold">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {daftar.map((p) => (
                <tr key={p.permintaan_id} onClick={() => setBuka(p)} className="cursor-pointer hover:bg-slate-50">
                  <td className="break-all px-4 py-1"><button type="button" className="min-h-11 text-left font-medium text-slate-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600">{p.nomor}</button></td>
                  <td className="px-4 py-1 text-slate-600">{waktuWib(p.diajukan_at)}</td>
                  <td className="break-words px-4 py-1">{p.tim_nama}</td>
                  <td className="break-words px-4 py-1">{p.ketua_nama}</td>
                  <td className="px-4 py-1 text-right tabular-nums">{p.jumlah_barang}</td>
                  <td className="px-4 py-1"><Lencana status={p.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {data.lanjut && (
          <div ref={ujung} className="flex flex-col items-center gap-2 py-2 text-sm text-slate-600">
            {galatLagi && <p role="alert" className="text-red-700">{galatLagi}</p>}
            {sedangLagi ? (
              <p role="status">Memuat pengajuan berikutnya…</p>
            ) : (
              <button type="button" onClick={() => void muatLagi()} className="ui-btn ui-btn-sekunder min-h-11">Muat lagi</button>
            )}
          </div>
        )}
        </>
      )}
      {buka && <Detail key={buka.permintaan_id} data={buka} onTutup={() => setBuka(null)} onBerubah={muatDariAwal} />}
    </main>
  );
}

function Detail({ data, onTutup, onBerubah }: { data: Ringkas; onTutup: () => void; onBerubah: () => void }) {
  const [items, setItems] = useState<Item[] | null>(null);
  // Status terbaru dari server; bisa lebih baru daripada daftar.
  const [terbaru, setTerbaru] = useState<Terbaru | null>(null);
  const [galat, setGalat] = useState("");
  const [versi, setVersi] = useState(0);
  const [sibuk, setSibuk] = useState(false);

  useEffect(() => {
    let lepas = false;
    ambil<{ items: Item[]; permintaan: Terbaru }>(`/api/persediaan/permintaan/${data.permintaan_id}`)
      .then((j) => {
        if (!lepas) {
          setGalat("");
          setItems(j.items);
          setTerbaru(j.permintaan);
        }
      })
      .catch((e: Error) => {
        if (!lepas) setGalat(e.message);
      });
    return () => {
      lepas = true;
    };
  }, [data.permintaan_id, versi]);

  async function batalkan() {
    const alasan = await tanyaAlasan({ judul: "Batalkan pengajuan ini?", pesan: `${data.nomor}\nNomor ini tidak dipakai lagi.`, labelYa: "Batalkan pengajuan", labelBatal: "Tidak", bahaya: true, isian: { label: "Alasan (boleh kosong)", maks: 200 } });
    if (alasan === null) return;
    setSibuk(true);
    try {
      await ambil(`/api/persediaan/permintaan/${data.permintaan_id}`, json("DELETE", { alasan }));
      toast("Pengajuan dibatalkan.");
    } catch (e) {
      toast((e as Error).message, { gagal: true });
    } finally {
      // Berhasil atau tidak, status di server bisa sudah berubah: muat ulang.
      onBerubah();
      onTutup();
    }
  }

  const status = terbaru?.status ?? data.status;
  const diajukan = status === "DIAJUKAN";
  return (
    <Dialog
      judul={data.nomor}
      onTutup={() => { if (!sibuk) onTutup(); }}
      aksi={
        <>
          <button type="button" disabled={sibuk} onClick={onTutup} className="ui-btn ui-btn-sekunder min-h-11">Tutup</button>
          {diajukan && (
            <>
              <button type="button" disabled={sibuk} onClick={() => void batalkan()} className="ui-btn ui-btn-bahaya min-h-11">{sibuk ? <Sibuk>Membatalkan…</Sibuk> : "Batalkan"}</button>
              <Link href={`/persediaan?ubah=${data.permintaan_id}`} className="ui-btn ui-btn-sekunder min-h-11">Ubah</Link>
            </>
          )}
          {!diajukan && <Link href={`/persediaan?ulang=${data.permintaan_id}`} className="ui-btn ui-btn-sekunder min-h-11">Ajukan lagi</Link>}
          {status !== "BATAL" && <Link href={`/persediaan/cetak/${data.permintaan_id}`} className="ui-btn ui-btn-utama min-h-11">Cetak</Link>}
        </>
      }
    >
      <div className="space-y-3 text-sm">
        <div className="flex flex-wrap items-center gap-2">
          <Lencana status={status} />
          <span className="text-slate-500">{waktuWib(data.diajukan_at)}</span>
        </div>
        <p>{data.tim_nama}, Ketua Tim {data.ketua_nama}</p>
        {status === "DISERAHKAN" && terbaru?.tanggal_serah && (
          <p>Diserahkan pada {formatTanggalKegiatan(terbaru.tanggal_serah, terbaru.tanggal_serah)}</p>
        )}
        {status === "BATAL" && terbaru?.dibatalkan_at && (
          <div className="break-words rounded-lg border border-slate-200 bg-slate-50 p-3">
            <p>Dibatalkan {waktuWib(terbaru.dibatalkan_at)}{terbaru.dibatalkan_nama && ` oleh ${terbaru.dibatalkan_nama}`}</p>
            <p>Alasan: {terbaru.alasan_batal ?? "tidak diisi"}</p>
          </div>
        )}
        {galat ? (
          <KeadaanGagal pesan={galat} onCobaLagi={() => setVersi((v) => v + 1)} />
        ) : !items ? (
          <MemuatPanel nama="rincian barang" />
        ) : (
          <ul className="divide-y divide-slate-200 rounded-lg border border-slate-200 px-3">
            {items.map((i) => (
              <li key={i.barang_id} className="flex justify-between gap-3 py-2">
                <span className="min-w-0 break-words">{i.nama}</span>
                <span className="shrink-0 text-right">
                  {angka(i.jumlah_diminta)} {i.satuan}
                  {i.jumlah_diserahkan !== null && <span className="block text-xs text-slate-500">Diserahkan {angka(i.jumlah_diserahkan)}</span>}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Dialog>
  );
}
