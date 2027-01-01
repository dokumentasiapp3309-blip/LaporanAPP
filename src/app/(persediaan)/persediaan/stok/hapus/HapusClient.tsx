"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { JudulHalaman, KeadaanGagal, KeadaanKosong } from "@/components/ui";
import { TombolProses, konfirmasi, toast } from "@/components/umpan-balik";
import { MemuatPanel } from "../../Memuat";
import { ambil, angka, hariIni, INPUT, json, tanggal } from "@/lib/persediaan/klien";

interface Item { stok_id: string; jenis: "RUSAK" | "USANG"; jumlah: number; nama: string; satuan: string; harga: number; tanggal_masuk: string }
interface Dokumen { nomor: string; tanggal: string; nilai: number; baris: { jenis: Item["jenis"]; jumlah: number; harga: number; nama: string; satuan: string }[] }

const API = "/api/persediaan/hapus-rusak";
const kunci = (x: Item) => `${x.stok_id}:${x.jenis}`;
export default function HapusClient() {
  const [tanggalHapus, setTanggalHapus] = useState(hariIni);
  const [nomor, setNomor] = useState("");
  const [items, setItems] = useState<Item[] | null>(null);
  const [isi, setIsi] = useState<Record<string, string>>({});
  const [gagal, setGagal] = useState("");
  const [galatSimpan, setGalatSimpan] = useState("");
  const [sibuk, setSibuk] = useState(false);
  const [cari, setCari] = useState("");
  const permintaan = useRef(0); // abaikan jawaban tanggal lama

  const muat = useCallback(async () => {
    const ke = ++permintaan.current;
    setItems(null);
    setIsi({});
    setGagal("");
    if (!tanggalHapus) return;
    try {
      const d = await ambil<{ items: Item[] }>(`${API}?tanggal=${tanggalHapus}`);
      if (ke === permintaan.current) setItems(d.items);
    } catch (e) {
      if (ke === permintaan.current) setGagal((e as Error).message);
    }
  }, [tanggalHapus]);
  useEffect(() => { void muat(); }, [muat]);

  const [riwayat, setRiwayat] = useState<Dokumen[] | null>(null);
  const [gagalRiwayat, setGagalRiwayat] = useState("");
  const muatRiwayat = useCallback(async () => {
    setGagalRiwayat("");
    try {
      setRiwayat((await ambil<{ dokumen: Dokumen[] }>(`${API}?riwayat=1`)).dokumen);
    } catch (e) {
      setGagalRiwayat((e as Error).message);
    }
  }, []);
  useEffect(() => { void muatRiwayat(); }, [muatRiwayat]);
  const terakhir = riwayat?.[0];

  const dipilih = (items ?? []).filter((x) => Number(isi[kunci(x)]) > 0);
  const nilai = dipilih.reduce((n, x) => n + Number(isi[kunci(x)]) * x.harga, 0);

  const kata = cari.toLowerCase().split(/\s+/).filter(Boolean);
  const tampil = (items ?? []).filter((i) => kata.every((k) => i.nama.toLowerCase().includes(k)));

  async function gantiTanggal(baru: string) {
    if (dipilih.length > 0 && !(await konfirmasi({ judul: "Ganti tanggal?", pesan: "Jumlah yang sudah diisi akan dikosongkan.", labelYa: "Ganti tanggal", labelBatal: "Tidak" }))) return;
    setTanggalHapus(baru);
    setGalatSimpan("");
  }

  async function simpan(e: FormEvent) {
    e.preventDefault();
    if (sibuk || dipilih.length === 0) return;
    const ya = await konfirmasi({
      judul: "Hapus barang ini?",
      pesan: `${dipilih.length} baris senilai Rp${angka(nilai)} dikeluarkan dari persediaan per ${tanggal(tanggalHapus)}. Penghapusan tidak bisa dibatalkan.`,
      labelYa: "Hapus barang",
      labelBatal: "Tidak",
      bahaya: true,
    });
    if (!ya) return;
    setSibuk(true);
    setGalatSimpan("");
    try {
      await ambil(API, json("POST", { tanggal: tanggalHapus, nomor, items: dipilih.map((x) => ({ stok_id: x.stok_id, jenis: x.jenis, jumlah: Number(isi[kunci(x)]) })) }));
      toast("Barang sudah dihapus dari persediaan.");
      setNomor("");
      await Promise.all([muat(), muatRiwayat()]);
    } catch (err) {
      setGalatSimpan((err as Error).message);
    } finally {
      setSibuk(false);
    }
  }

  return (
    <main className="mx-auto max-w-[90rem] space-y-4 p-4">
      <JudulHalaman judul="Penghapusan rusak/usang" keterangan="Isi jumlah yang dihapus. Boleh sebagian." kembali={{ href: "/persediaan/stok", label: "Stok" }} />
      <div className="space-y-4 lg:grid lg:grid-cols-[minmax(0,1fr)_24rem] lg:items-start lg:gap-6 lg:space-y-0">
      <form onSubmit={simpan} className="min-w-0 space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm text-slate-700">Tanggal penghapusan
            <input type="date" required max={hariIni()} value={tanggalHapus} disabled={sibuk} onChange={(e) => void gantiTanggal(e.target.value)} className={`mt-1 ${INPUT}`} />
          </label>
          <div>
            <label className="text-sm text-slate-700">Nomor dokumen penghapusan
              <input type="text" required maxLength={100} value={nomor} onChange={(e) => setNomor(e.target.value)} aria-describedby={terakhir ? "nomor-terakhir" : undefined} className={`mt-1 ${INPUT}`} />
            </label>
            {terakhir && <p id="nomor-terakhir" className="mt-1 break-words text-xs text-slate-500">Nomor terakhir: {terakhir.nomor} ({tanggal(terakhir.tanggal)})</p>}
          </div>
        </div>
        {gagal && <KeadaanGagal pesan={gagal} onCobaLagi={muat} />}
        {!items && !gagal && tanggalHapus && <MemuatPanel nama="barang rusak/usang" />}
        {items?.length === 0 && <KeadaanKosong>Tidak ada barang rusak/usang pada tanggal ini.</KeadaanKosong>}
        {items && items.length > 0 && (
            <input type="search" value={cari} onChange={(e) => setCari(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }} aria-label="Cari barang" placeholder="Cari barang…" className={`mt-1 ${INPUT}`} />
        )}
        {items && items.length > 0 && tampil.length === 0 && <KeadaanKosong>Barang tidak ditemukan.</KeadaanKosong>}
        {tampil.length > 0 && (
          <ul className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
            {tampil.map((x) => (
              <li key={kunci(x)} className="flex items-center justify-between gap-3 px-4 py-2">
                <span className="min-w-0">
                  <span className="block break-words text-sm font-medium text-slate-900">{x.nama}</span>
                  <span className="block text-xs text-slate-500">{x.jenis === "RUSAK" ? "Rusak" : "Usang"} {angka(x.jumlah)} {x.satuan} @ Rp{angka(x.harga)}, masuk {tanggal(x.tanggal_masuk)}</span>
                </span>
                <span className="flex shrink-0 items-center gap-2">
                <button type="button" disabled={sibuk} onClick={() => setIsi((v) => ({ ...v, [kunci(x)]: String(x.jumlah) }))} aria-label={`Isi semua: ${x.nama}, ${x.jumlah} ${x.satuan}`} className="ui-btn ui-btn-link min-h-11">Semua</button>
                <input type="number" inputMode="numeric" min={0} max={x.jumlah} step={1} placeholder="0" disabled={sibuk} value={isi[kunci(x)] ?? ""}
                  onChange={(e) => setIsi((v) => ({ ...v, [kunci(x)]: e.target.value }))}
                  aria-label={`Jumlah dihapus: ${x.nama}, ${x.jenis.toLowerCase()}, Rp${angka(x.harga)}`} className={`${INPUT} !w-20 shrink-0`} />
                </span>
              </li>
            ))}
          </ul>
        )}
        {galatSimpan && (
          <p role="alert" className="text-sm text-red-700">
            {galatSimpan} <button type="button" onClick={() => { setGalatSimpan(""); void muat(); void muatRiwayat(); }} className="ui-btn ui-btn-link min-h-11">Muat ulang daftar</button>
          </p>
        )}
        {items && items.length > 0 && (
          <div className="sticky bottom-[calc(var(--bar-bawah)+0.5rem)] flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
            <span className="text-sm text-slate-700">{dipilih.length} baris, Rp{angka(nilai)}</span>
            <TombolProses type="submit" sibuk={sibuk} teksSibuk="Menghapus…" disabled={dipilih.length === 0} className="ui-btn ui-btn-bahaya">Hapus barang</TombolProses>
          </div>
        )}
      </form>
      <section aria-labelledby="judul-riwayat" className="min-w-0 space-y-2">
        <h2 id="judul-riwayat" className="text-base font-semibold text-slate-900">Riwayat penghapusan</h2>
        {gagalRiwayat && <KeadaanGagal pesan={gagalRiwayat} onCobaLagi={muatRiwayat} />}
        {!riwayat && !gagalRiwayat && <MemuatPanel nama="riwayat penghapusan" />}
        {riwayat?.length === 0 && <KeadaanKosong>Belum ada penghapusan.</KeadaanKosong>}
        {riwayat && riwayat.length > 0 && (
          <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
            {riwayat.map((d) => (
              <details key={JSON.stringify([d.tanggal, d.nomor])}>
                <summary className="min-h-11 cursor-pointer px-4 py-2">
                  <span className="break-words text-sm font-medium text-slate-900">{d.nomor}</span>
                  <span className="block text-xs text-slate-500">{tanggal(d.tanggal)}, {d.baris.length} baris, Rp{angka(d.nilai)}</span>
                </summary>
                <ul className="space-y-2 px-4 pb-3">
                  {d.baris.map((x, i) => (
                    <li key={i} className="break-words text-sm text-slate-700">
                      {x.nama}
                      <span className="block text-xs text-slate-500">{x.jenis === "RUSAK" ? "Rusak" : "Usang"} {angka(x.jumlah)} {x.satuan} @ Rp{angka(x.harga)}</span>
                    </li>
                  ))}
                </ul>
              </details>
            ))}
          </div>
        )}
      </section>
      </div>
    </main>
  );
}
