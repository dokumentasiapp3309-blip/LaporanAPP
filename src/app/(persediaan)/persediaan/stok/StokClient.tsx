"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Dialog, JudulHalaman, KeadaanGagal, KeadaanKosong, Segmen } from "@/components/ui";
import { TombolProses, konfirmasi, toast } from "@/components/umpan-balik";
import { MemuatPanel } from "../Memuat";
import { ambil, ambilSimpan, angka, hariIni, INPUT, json, tanggal, tersimpan } from "@/lib/persediaan/klien";
import FormBarang from "./FormBarang";

interface Barang { barang_id: string; nama: string; satuan: string; kelompok: string; kode: string | null; aktif: boolean; stok: number; stok_minimum: number | null }
interface Lapisan { stok_id: string; tanggal: string; harga: number; jumlah: number; sisa: number; keterangan: string | null }
interface Rusak { rusak_id: string; stok_id: string; jenis: "RUSAK" | "USANG"; jumlah: number; tanggal: string; keterangan: string | null; dibatalkan_at: string | null }

const API = "/api/persediaan/stok";
const NAMA_JENIS = { RUSAK: "Rusak", USANG: "Usang" } as const;
type Saring = "SEMUA" | "HABIS" | "MENIPIS";
const menipis = (b: Barang) => b.aktif && b.stok_minimum != null && b.stok <= b.stok_minimum;
export default function StokClient() {
  // Data terakhir tampil dulu, lalu diperbarui di belakang.
  const [barang, setBarang] = useState<Barang[] | null>(() => tersimpan<{ barang: Barang[] }>(API)?.barang ?? null);
  const [gagal, setGagal] = useState("");
  const [cari, setCari] = useState("");
  const [pilih, setPilih] = useState<Barang | null>(null);
  const [saring, setSaring] = useState<Saring>("SEMUA");

  const muat = useCallback(async () => {
    setGagal("");
    try {
      setBarang((await ambilSimpan<{ barang: Barang[] }>(API)).barang);
    } catch (e) {
      setGagal((e as Error).message);
    }
  }, []);
  useEffect(() => { void muat(); }, [muat]);

  const kata = cari.toLowerCase().split(/\s+/).filter(Boolean);
  const habis = (barang ?? []).filter((b) => b.stok === 0).length;
  const tipis = (barang ?? []).filter(menipis).length;
  const tampil = (barang ?? []).filter((b) => (saring === "SEMUA" || (saring === "HABIS" ? b.stok === 0 : menipis(b))) && kata.every((k) => b.nama.toLowerCase().includes(k)));

  return (
    <main className="mx-auto max-w-[90rem] space-y-4 p-4">
      <JudulHalaman judul="Stok" keterangan="Pilih barang untuk melihat lapisan harga." aksi={<div className="flex w-full flex-wrap gap-2 sm:w-auto"><Link href="/persediaan/stok/hapus" className="ui-btn ui-btn-sekunder min-h-11 flex-1 sm:flex-none">Penghapusan rusak/usang</Link><Link href="/persediaan/stok/masuk" className="ui-btn ui-btn-utama min-h-11 flex-1 sm:flex-none">Stok masuk</Link></div>} />
      {/* Menempel di bawah header agar bisa mencari dari posisi mana pun. */}
      <div className="sticky top-14 z-10 -mx-4 space-y-2 bg-slate-50 px-4 py-2 lg:flex lg:items-center lg:gap-3 lg:space-y-0">
        <div className="lg:w-96">
          <input type="search" value={cari} onChange={(e) => setCari(e.target.value)} aria-label="Cari barang" placeholder="Cari barang…" className={`mt-1 ${INPUT}`} />
        </div>
        <Segmen<Saring> label="Saring stok" aktif={saring} onPilih={setSaring}
          pilihan={[{ id: "SEMUA", nama: "Semua" }, { id: "HABIS", nama: habis ? `Habis (${habis})` : "Habis" }, { id: "MENIPIS", nama: tipis ? `Menipis (${tipis})` : "Menipis" }]} />
      </div>
      {gagal && <KeadaanGagal pesan={gagal} onCobaLagi={muat} />}
      {!barang && !gagal && <MemuatPanel nama="stok" />}
      {barang && tampil.length === 0 && <KeadaanKosong>{cari || saring === "SEMUA" ? "Barang tidak ditemukan." : saring === "HABIS" ? "Tidak ada barang yang habis." : "Tidak ada barang yang menipis. Stok minimum diisi di rincian barang."}</KeadaanKosong>}
      {tampil.length > 0 && (
        <ul className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white lg:hidden">
          {tampil.map((b) => (
            <li key={b.barang_id}>
              <button type="button" onClick={() => setPilih(b)} className="flex min-h-14 w-full items-center justify-between gap-3 px-4 py-2 text-left hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600">
                <span className="min-w-0">
                  <span className="block break-words text-sm font-medium text-slate-900">{b.nama}</span>
                  {b.kelompok === "SISA_KEGIATAN" && <span className="block text-xs text-slate-500">Sisa kegiatan</span>}
                  {!b.aktif && <span className="block text-xs text-amber-700">Nonaktif, masih ada stok</span>}
                </span>
                <span className={`shrink-0 text-sm tabular-nums ${b.stok ? "text-slate-700" : "font-semibold text-red-700"}`}>{b.stok ? `${angka(b.stok)} ${b.satuan}` : "Habis"}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {tampil.length > 0 && (
        <div className="hidden overflow-hidden rounded-xl border border-slate-200 bg-white lg:block">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 text-xs text-slate-500">
              <tr>
                <th scope="col" className="px-4 py-3 font-semibold">Nama barang</th>
                <th scope="col" className="px-4 py-3 font-semibold">Kelompok</th>
                <th scope="col" className="px-4 py-3 text-right font-semibold">Stok siap pakai</th>
                <th scope="col" className="px-4 py-3 font-semibold">Satuan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {tampil.map((b) => (
                <tr key={b.barang_id} onClick={() => setPilih(b)} className="cursor-pointer hover:bg-slate-50">
                  <td className="break-words px-4 py-1"><button type="button" className="min-h-11 text-left font-medium text-slate-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600">{b.nama}{!b.aktif && <span className="block text-xs font-normal text-amber-700">Nonaktif, masih ada stok</span>}</button></td>
                  <td className="px-4 py-1 text-slate-600">{b.kelompok === "SISA_KEGIATAN" ? "Sisa kegiatan" : "Reguler"}</td>
                  <td className={`px-4 py-1 text-right tabular-nums ${b.stok ? "text-slate-700" : "font-semibold text-red-700"}`}>{b.stok ? angka(b.stok) : "Habis"}</td>
                  <td className="px-4 py-1 text-slate-600">{b.satuan}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {pilih && <DetailBarang key={pilih.barang_id} barang={barang?.find((b) => b.barang_id === pilih.barang_id) ?? pilih} onTutup={() => setPilih(null)} onBerubah={muat} />}
    </main>
  );
}

function DetailBarang({ barang, onTutup, onBerubah }: { barang: Barang; onTutup: () => void; onBerubah: () => void | Promise<void> }) {
  const [lapisan, setLapisan] = useState<Lapisan[] | null>(null);
  const [rusak, setRusak] = useState<Rusak[]>([]);
  const [asal, setAsal] = useState<Lapisan | null>(null); // lapisan yang sedang ditandai rusak/usang
  const [gagal, setGagal] = useState("");
  const [sibuk, setSibuk] = useState(false);
  const [lihat, setLihat] = useState<"LAPISAN" | "RUSAK">("LAPISAN");
  const [terkunci, setTerkunci] = useState(true);
  const [ubahBarang, setUbahBarang] = useState(false);

  const muat = useCallback(async () => {
    setGagal("");
    try {
      const d = await ambil<{ lapisan: Lapisan[]; rusak: Rusak[]; terkunci: boolean }>(`${API}?barang_id=${barang.barang_id}`);
      setLapisan(d.lapisan);
      setRusak(d.rusak);
      setTerkunci(d.terkunci);
    } catch (e) {
      setGagal((e as Error).message);
    }
  }, [barang.barang_id]);
  useEffect(() => { void muat(); }, [muat]);

  async function batalkan(r: Rusak) {
    const ya = await konfirmasi({ judul: "Batalkan catatan ini?", pesan: `${angka(r.jumlah)} ${barang.satuan} kembali menjadi stok siap pakai.`, labelYa: "Batalkan catatan", labelBatal: "Tidak", bahaya: true });
    if (!ya) return;
    setSibuk(true);
    try {
      await ambil(`${API}/rusak`, json("DELETE", { rusak_id: r.rusak_id }));
      toast("Catatan dibatalkan.");
    } catch (err) {
      toast((err as Error).message, { gagal: true });
    } finally {
      onBerubah();
      await muat();
      setSibuk(false);
    }
  }

  async function nonaktifkan() {
    const ya = await konfirmasi({ judul: `Nonaktifkan ${barang.nama}?`, pesan: "Barang hilang dari katalog, Stok, dan Stok masuk. Riwayat dan laporan tetap ada.", labelYa: "Nonaktifkan", labelBatal: "Tidak", bahaya: true });
    if (!ya) return;
    setSibuk(true);
    try {
      await ambil(API, json("DELETE", { barang_id: barang.barang_id }));
      toast("Barang dinonaktifkan.");
      onBerubah();
      onTutup();
    } catch (err) {
      toast((err as Error).message, { gagal: true });
      setSibuk(false);
    }
  }

  async function aktifkan() {
    setSibuk(true);
    try {
      await ambil(API, json("PATCH", { barang_id: barang.barang_id, aktif: true }));
      toast("Barang diaktifkan lagi.");
      onBerubah();
    } catch (err) {
      toast((err as Error).message, { gagal: true });
    }
    setSibuk(false);
  }

  // null = belum diketik, ikuti data barang.
  const [isiMinimum, setIsiMinimum] = useState<string | null>(null);
  const minimumLama = String(barang.stok_minimum ?? "");
  const minimum = isiMinimum ?? minimumLama;

  async function simpanMinimum(e: FormEvent) {
    e.preventDefault();
    if (sibuk || minimum === minimumLama) return;
    setSibuk(true);
    try {
      await ambil(API, json("PATCH", { barang_id: barang.barang_id, stok_minimum: minimum === "" ? null : Number(minimum) }));
      toast("Stok minimum disimpan.");
      await onBerubah();
      setIsiMinimum(null);
    } catch (err) {
      toast((err as Error).message, { gagal: true });
    }
    setSibuk(false);
  }

  const tutup = () => { if (!sibuk) onTutup(); };
  const ada = (lapisan ?? []).filter((x) => x.sisa > 0);
  const total = ada.reduce((n, x) => n + x.sisa, 0);

  return (
    <>
    <Dialog
      judul={barang.nama}
      onTutup={tutup}
      aksi={
        <>
          <button type="button" onClick={asal ? () => setAsal(null) : tutup} disabled={sibuk} className="ui-btn ui-btn-sekunder min-h-11">{asal ? "Batal" : "Tutup"}</button>
          {asal ? (
            <TombolProses type="submit" form="form-rusak" sibuk={sibuk} teksSibuk="Menyimpan…">Catat rusak/usang</TombolProses>
          ) : (
            <>
              <Link href={`/persediaan/laporan?barang_id=${barang.barang_id}`} className="ui-btn ui-btn-sekunder min-h-11">Lihat kartu stok</Link>
              {barang.aktif && <Link href={`/persediaan/stok/masuk?barang_id=${barang.barang_id}`} className="ui-btn ui-btn-utama min-h-11">Tambah stok</Link>}
            </>
          )}
        </>
      }
    >
      <div className="space-y-4">
        {gagal && <KeadaanGagal pesan={gagal} onCobaLagi={muat} />}
        {!lapisan && !gagal && <MemuatPanel nama="lapisan harga" baris={2} />}
        {!asal && (
          <Segmen<"LAPISAN" | "RUSAK"> label="Isi rincian" aktif={lihat} onPilih={setLihat}
            pilihan={[{ id: "LAPISAN", nama: "Lapisan harga" }, { id: "RUSAK", nama: "Rusak/usang" }]} />
        )}
        {lapisan && (asal || lihat === "LAPISAN") && (
          <section>
            <p className="text-sm text-slate-700">Siap pakai: {angka(total)} {barang.satuan}. Keluar dari atas lebih dulu.</p>
            {ada.length > 0 && (
              <ul className="mt-2 divide-y divide-slate-200 rounded-xl border border-slate-200">
                {ada.map((x) => (
                  <li key={x.stok_id} className="flex justify-between gap-3 px-3 py-2">
                    <span className="min-w-0">
                      <span className="block text-sm text-slate-900">Rp{angka(x.harga)}</span>
                      <span className="block break-words text-xs text-slate-500">{tanggal(x.tanggal)}{x.keterangan && `, ${x.keterangan}`}</span>
                    </span>
                    <span className="shrink-0 text-right">
                      <span className="block text-sm text-slate-900">{angka(x.sisa)}</span>
                      <span className="block text-xs text-slate-500">dari {angka(x.jumlah)}</span>
                      <button type="button" disabled={sibuk} onClick={() => setAsal(x)} className="ui-btn ui-btn-link min-h-11">Rusak/usang</button>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}
        {asal && (
          <FormRusak
            key={asal.stok_id}
            lapisan={asal}
            satuan={barang.satuan}
            sibuk={sibuk}
            setSibuk={setSibuk}
            onSelesai={async (berhasil) => {
              if (berhasil) { setAsal(null); setLihat("RUSAK"); }
              onBerubah();
              await muat();
            }}
          />
        )}
        {lapisan && !asal && lihat === "RUSAK" && rusak.length === 0 && (
          <KeadaanKosong>Belum ada catatan. Buka Lapisan harga, lalu tekan Rusak/usang pada lapisannya.</KeadaanKosong>
        )}
        {!asal && lihat === "RUSAK" && rusak.length > 0 && (
          <section>
            <ul className="divide-y divide-slate-200 rounded-xl border border-slate-200">
              {rusak.map((r) => {
                const harga = lapisan?.find((x) => x.stok_id === r.stok_id)?.harga;
                return (
                  <li key={r.rusak_id} className="flex items-center justify-between gap-3 px-3 py-2">
                    <span className="min-w-0">
                      <span className={`block text-sm ${r.dibatalkan_at ? "text-slate-500 line-through" : "text-slate-900"}`}>
                        {NAMA_JENIS[r.jenis]}: {angka(r.jumlah)} {barang.satuan}{harga !== undefined && ` @ Rp${angka(harga)}`}
                      </span>
                      <span className="block break-words text-xs text-slate-500">{tanggal(r.tanggal)}{r.keterangan && `, ${r.keterangan}`}</span>
                    </span>
                    {r.dibatalkan_at ? (
                      <span className="shrink-0 text-xs text-slate-500">Dibatalkan</span>
                    ) : (
                      <button type="button" disabled={sibuk} onClick={() => batalkan(r)} className="ui-btn ui-btn-link min-h-11 shrink-0">Batalkan</button>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        )}
        {lapisan && !asal && barang.aktif && (
          <form onSubmit={simpanMinimum} className="border-t border-slate-200 pt-3">
            <label htmlFor="stok-minimum" className="text-sm text-slate-700">Stok minimum ({barang.satuan})</label>
            <div className="mt-1 flex gap-2">
              <input id="stok-minimum" type="number" inputMode="numeric" min={0} max={1000000} step={1} disabled={sibuk} value={minimum} onChange={(e) => setIsiMinimum(e.target.value)} aria-describedby="ket-minimum" className={`${INPUT} !w-32`} />
              <button type="submit" disabled={sibuk || minimum === minimumLama} className="ui-btn ui-btn-sekunder min-h-11">Simpan</button>
            </div>
            <p id="ket-minimum" className="mt-1 text-xs text-slate-500">Masuk saringan Menipis bila stok siap pakai sama atau di bawah angka ini. Kosongkan bila tidak perlu.</p>
          </form>
        )}
        {lapisan && !asal && (
          <div className="flex flex-wrap gap-2 border-t border-slate-200 pt-3">
            <button type="button" disabled={sibuk} onClick={() => setUbahBarang(true)} className="ui-btn ui-btn-sekunder min-h-11">Ubah barang</button>
            {barang.aktif ? (
              <button type="button" disabled={sibuk} onClick={() => void nonaktifkan()} className="ui-btn ui-btn-bahaya min-h-11">Nonaktifkan</button>
            ) : (
              <button type="button" disabled={sibuk} onClick={() => void aktifkan()} className="ui-btn ui-btn-sekunder min-h-11">Aktifkan lagi</button>
            )}
          </div>
        )}
      </div>
    </Dialog>
    {ubahBarang && <FormBarang barang={barang} terkunci={terkunci} onTutup={() => setUbahBarang(false)} onSimpan={() => { setUbahBarang(false); onBerubah(); }} />}
    </>
  );
}

function FormRusak({ lapisan, satuan, sibuk, setSibuk, onSelesai }: { lapisan: Lapisan; satuan: string; sibuk: boolean; setSibuk: (v: boolean) => void; onSelesai: (berhasil: boolean) => Promise<void> }) {
  const [jenis, setJenis] = useState("RUSAK");
  const [jumlah, setJumlah] = useState("");
  const [tanggalCatat, setTanggalCatat] = useState(hariIni);
  const [keterangan, setKeterangan] = useState("");
  const [galatSimpan, setGalatSimpan] = useState("");

  async function simpan(e: FormEvent) {
    e.preventDefault();
    if (sibuk) return;
    setSibuk(true);
    setGalatSimpan("");
    try {
      await ambil(`${API}/rusak`, json("POST", { stok_id: lapisan.stok_id, jenis, jumlah: Number(jumlah), tanggal: tanggalCatat, keterangan }));
      toast("Barang rusak/usang dicatat.");
      await onSelesai(true);
    } catch (err) {
      setGalatSimpan((err as Error).message);
      await onSelesai(false);
    } finally {
      setSibuk(false);
    }
  }

  return (
    <form id="form-rusak" onSubmit={simpan} className="grid gap-3 sm:grid-cols-2">
      <h3 className="text-base font-semibold text-slate-900 sm:col-span-2">Rusak/usang dari lapisan Rp{angka(lapisan.harga)}, {tanggal(lapisan.tanggal)}</h3>
      <label className="text-sm text-slate-700">Jenis
        <select value={jenis} onChange={(e) => setJenis(e.target.value)} className={`mt-1 ${INPUT}`}>
          <option value="RUSAK">Rusak</option>
          <option value="USANG">Usang</option>
        </select>
      </label>
      <label className="text-sm text-slate-700">Jumlah ({satuan}, maksimal {angka(lapisan.sisa)})
        <input type="number" inputMode="numeric" required autoFocus min={1} max={lapisan.sisa} step={1} value={jumlah} onChange={(e) => setJumlah(e.target.value)} className={`mt-1 ${INPUT}`} />
      </label>
      <label className="text-sm text-slate-700">Tanggal
        <input type="date" required min={lapisan.tanggal} max={hariIni()} value={tanggalCatat} onChange={(e) => setTanggalCatat(e.target.value)} className={`mt-1 ${INPUT}`} />
      </label>
      <label className="text-sm text-slate-700">Keterangan (boleh kosong)
        <input type="text" maxLength={200} value={keterangan} onChange={(e) => setKeterangan(e.target.value)} className={`mt-1 ${INPUT}`} />
      </label>
      {galatSimpan && <p role="alert" className="text-sm text-red-700 sm:col-span-2">{galatSimpan}</p>}
    </form>
  );
}
