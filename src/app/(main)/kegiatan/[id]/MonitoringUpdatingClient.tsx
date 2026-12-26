"use client";

import PilihCari from "@/components/PilihCari";
import { Spinner } from "@/components/umpan-balik";
import { useCallback, useEffect, useRef, useState } from "react";
import { INTERVAL_REFRESH_MS } from "@/lib/monitoring";
import { useRefreshOtomatis } from "@/lib/refresh-otomatis";
import { LABEL_STATUS_UPDATING, type StatusUpdating } from "@/lib/updating";
import { BarPersen, BarSebaran, BarTumpukSeratus, DonutSampel, LegendaDonut } from "../MonitoringChart";

/** 12.2c — Monitoring Updating SLS: susunan sama dengan monitoring lapangan (pengawas -> petugas -> SLS). Hanya-lihat. */

interface Item {
  id_sub_sls: string;
  nama_sls: string;
  nama_desa: string;
  nama_kec: string;
  tugas_id: string | null;
  nama_petugas: string;
  pengawas_id: string | null;
  nama_pengawas: string;
  status: StatusUpdating;
  status_at: string | null;
}

interface Hitung {
  total: number;
  selesai: number;
  sedang: number;
  belum: number;
}
interface Petugas extends Hitung {
  id: string;
  nama: string;
  pengawas: string;
  items: Item[];
}

const MENIT = Math.round(INTERVAL_REFRESH_MS / 60000);
const TANPA = "__tanpa__";
const TENGAH = LABEL_STATUS_UPDATING.SEDANG;
const TOMBOL = "rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-40 sm:text-sm";
const INPUT = "rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:border-blue-500 focus:outline-none";
const WARNA: Record<StatusUpdating, string> = { BELUM: "bg-gray-100 text-gray-700", SEDANG: "bg-amber-100 text-amber-800", SELESAI: "bg-green-100 text-green-700" };

const persen = (h: Hitung) => (h.total > 0 ? Math.floor((h.selesai / h.total) * 100) : 0);

function hitung(items: Item[]): Hitung {
  const h = { total: items.length, selesai: 0, sedang: 0, belum: 0 };
  for (const x of items) h[x.status === "SELESAI" ? "selesai" : x.status === "SEDANG" ? "sedang" : "belum"]++;
  return h;
}

function waktu(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleString("id-ID", { timeZone: "Asia/Jakarta", dateStyle: "medium", timeStyle: "short" });
}

function Kartu({ judul, nilai, ket, bahaya = false }: { judul: string; nilai: string; ket?: string; bahaya?: boolean }) {
  return (
    <div className="rounded-lg border border-gray-200 bg-white p-3.5 shadow-sm sm:p-4">
      <p className="text-[11px] font-medium uppercase tracking-wide text-gray-500">{judul}</p>
      <p className={`mt-1.5 text-2xl font-semibold tabular-nums ${bahaya ? "text-red-600" : "text-gray-900"}`}>{nilai}</p>
      {ket && <p className="mt-1 text-[11px] text-gray-500">{ket}</p>}
    </div>
  );
}

export default function MonitoringUpdatingClient({ kegiatanId, namaKegiatan }: { kegiatanId: string; namaKegiatan: string }) {
  const [items, setItems] = useState<Item[] | null>(null);
  const [memuat, setMemuat] = useState(true);
  const [galat, setGalat] = useState("");
  const [diperbarui, setDiperbarui] = useState<Date | null>(null);
  const [mode, setMode] = useState<"pengawas" | "petugas">("pengawas");
  const [qNama, setQNama] = useState("");
  const [pengawas, setPengawas] = useState("");
  const [hanyaBelum, setHanyaBelum] = useState(false);
  const [tertutup, setTertutup] = useState<Record<string, boolean>>({});
  const [terbuka, setTerbuka] = useState<string | null>(null);
  const [penuh, setPenuh] = useState(false);
  const [bisaPenuh, setBisaPenuh] = useState(false);
  const akar = useRef<HTMLElement>(null);

  const muat = useCallback(async () => {
    setMemuat(true);
    setGalat("");
    try {
      const res = await fetch(`/api/kegiatan/${kegiatanId}/updating`, { cache: "no-store" });
      if (res.status === 401) window.location.href = "/login";
      const j = (await res.json().catch(() => null)) as { items?: Item[]; error?: string } | null;
      if (!res.ok || !j?.items) setGalat(j?.error ?? "Gagal memuat data updating.");
      else {
        setItems(j.items);
        setDiperbarui(new Date());
      }
    } catch {
      setGalat("Gagal memuat data updating. Periksa koneksi Anda.");
    }
    setMemuat(false);
  }, [kegiatanId]);

  useEffect(() => {
    void muat();
  }, [muat]);

  useRefreshOtomatis({ muat, memuat, galat: !!galat, diperbarui, aktif: true, elemenRef: akar });

  useEffect(() => {
    setBisaPenuh(!!document.fullscreenEnabled);
    const ubah = () => setPenuh(!!akar.current && document.fullscreenElement === akar.current);
    document.addEventListener("fullscreenchange", ubah);
    return () => document.removeEventListener("fullscreenchange", ubah);
  }, []);

  async function ubahLayarPenuh() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await akar.current?.requestFullscreen();
    } catch {
      /* ditolak peramban: abaikan */
    }
  }

  const semua = items ?? [];
  const g = hitung(semua);

  const perTugas = new Map<string, Item[]>();
  for (const x of semua) {
    const k = x.tugas_id ?? TANPA;
    const d = perTugas.get(k);
    if (d) d.push(x);
    else perTugas.set(k, [x]);
  }
  const petugas: Petugas[] = Array.from(perTugas, ([id, isi]) => ({
    id,
    nama: id === TANPA ? "Tanpa petugas" : isi[0].nama_petugas || "-",
    pengawas: isi[0].pengawas_id ?? TANPA,
    items: isi,
    ...hitung(isi),
  })).sort((a, b) => a.nama.localeCompare(b.nama, "id"));

  const namaPengawas = new Map<string, string>();
  for (const x of semua) namaPengawas.set(x.pengawas_id ?? TANPA, x.pengawas_id ? x.nama_pengawas || "-" : "Tanpa pengawas");
  const daftarPengawas = Array.from(namaPengawas, ([id, nama]) => ({ id, nama, ...hitung(semua.filter((x) => (x.pengawas_id ?? TANPA) === id)) })).sort((a, b) =>
    a.nama.localeCompare(b.nama, "id"),
  );

  const qn = qNama.trim().toLowerCase();
  const pengawasAktif = namaPengawas.has(pengawas) ? pengawas : "";
  const tampil = petugas.filter(
    (p) => (!pengawasAktif || p.pengawas === pengawasAktif) && (!qn || p.nama.toLowerCase().includes(qn)) && (!hanyaBelum || p.selesai < p.total),
  );
  const orang = petugas.filter((p) => p.id !== TANPA);
  const belumMulai = orang.filter((p) => p.belum === p.total).length;
  const sebaran = [
    { rentang: "0-24", min: 0, maks: 24 },
    { rentang: "25-49", min: 25, maks: 49 },
    { rentang: "50-74", min: 50, maks: 74 },
    { rentang: "75-99", min: 75, maks: 99 },
    { rentang: "100", min: 100, maks: 100 },
  ].map((r) => ({ rentang: r.rentang, jumlah: orang.filter((p) => persen(p) >= r.min && persen(p) <= r.maks).length }));
  const tumpuk = (mode === "pengawas" ? daftarPengawas : tampil).map((x) => ({
    id: x.id,
    label: x.nama,
    sublabel: `${x.total} SLS`,
    selesai: x.selesai,
    nonRespon: x.sedang,
    belum: x.belum,
  }));

  return (
    <section ref={akar} className={`space-y-4 ${penuh ? "overflow-y-auto bg-gray-50 p-4 sm:p-6" : ""}`}>
      <header className="flex flex-wrap items-start justify-between gap-3 rounded-lg border border-gray-200 bg-white p-4 shadow-sm sm:p-5">
        <div className="min-w-0 flex-1 basis-64">
          <h1 className="break-words text-lg font-semibold text-gray-900 sm:text-xl">{namaKegiatan}</h1>
          <p className="mt-0.5 text-xs text-gray-500 sm:text-sm">Updating SLS · hanya SLS yang sudah dibagi</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs text-gray-500">
          {diperbarui && (
            <span className="whitespace-nowrap rounded-full bg-gray-50 px-2.5 py-1 ring-1 ring-inset ring-gray-200">
              {diperbarui.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta" })} WIB ·{" "}
              {galat ? "otomatis berhenti" : `tiap ${MENIT} mnt`}
            </span>
          )}
          {bisaPenuh && (
            <button type="button" onClick={() => void ubahLayarPenuh()} aria-pressed={penuh} className={TOMBOL}>
              {penuh ? "Keluar layar penuh" : "Layar penuh"}
            </button>
          )}
          <button type="button" onClick={() => void muat()} disabled={memuat} className={TOMBOL}>
            {memuat && <span className="mr-1.5 inline-block align-middle"><Spinner /></span>}
            Segarkan
          </button>
        </div>
      </header>

      {galat && (
        <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">
          {galat}{" "}
          <button type="button" onClick={() => void muat()} className="font-medium underline">
            Coba lagi
          </button>
        </p>
      )}
      {!items && memuat && <div className="h-48 animate-pulse rounded-lg bg-slate-200" />}
      {items && g.total === 0 && (
        <p className="rounded-lg border border-gray-200 bg-white px-4 py-6 text-center text-sm text-gray-500 shadow-sm">
          Belum ada SLS yang dibagi. Bagikan lewat tab Alokasi.
        </p>
      )}

      {g.total > 0 && (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Kartu judul="Selesai" nilai={`${persen(g)}%`} ket={`${g.selesai} dari ${g.total} SLS`} />
            <Kartu judul={TENGAH} nilai={String(g.sedang)} ket="SLS" />
            <Kartu judul="Belum" nilai={String(g.belum)} ket="SLS" />
            <Kartu judul="Belum mulai" nilai={`${belumMulai} petugas`} ket={`dari ${orang.length} petugas`} bahaya={belumMulai > 0} />
          </div>


          <div className="grid gap-4 rounded-lg border border-gray-200 bg-white p-4 shadow-sm lg:grid-cols-2">
            <div className="flex flex-wrap items-center gap-5">
              {/* Angka tengah = persen Selesai; segmen tengah = sedang didata. */}
              <DonutSampel utama={g.total} ditangani={g.selesai + g.sedang} nonRespon={g.sedang} persen={persen(g)} ukuran={120} tebal={13} judul={namaKegiatan} namaUtama="Selesai" namaTengah={TENGAH} satuan="SLS" />
              <div className="min-w-[12rem] flex-1 space-y-2">
                <LegendaDonut namaUtama="Selesai" namaTengah={TENGAH} />
                <p className="text-xs tabular-nums text-gray-600">
                  {g.selesai} selesai · {g.sedang} sedang didata · {g.belum} belum
                </p>
              </div>
            </div>
            <div className="border-t border-gray-100 pt-4 lg:border-l lg:border-t-0 lg:pl-5 lg:pt-0">
              <BarSebaran
                sebaran={sebaran}
                judul="Sebaran petugas menurut persen SLS selesai"
                keterangan="Klik batang untuk melihat petugas."
                petugas={orang.map((p) => ({ id: p.id, nama: p.nama, pengawas: namaPengawas.get(p.pengawas), persen: persen(p), selesai: p.selesai, total: p.total }))}
              />
            </div>
          </div>

          <div className="space-y-3 rounded-lg border border-gray-200 bg-white p-4 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">Perbandingan proporsi (100%)</p>
              <div className="inline-flex rounded-full bg-gray-100 p-0.5 text-xs" role="tablist" aria-label="Pengelompokan grafik proporsi">
                {(["pengawas", "petugas"] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    role="tab"
                    aria-selected={mode === m}
                    onClick={() => setMode(m)}
                    className={`rounded-full px-3 py-1 font-medium ${mode === m ? "bg-white text-blue-700 shadow-sm" : "text-gray-600"}`}
                  >
                    {m === "pengawas" ? "Pengawas" : "Petugas"}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input type="search" value={qNama} onChange={(e) => setQNama(e.target.value)} placeholder="Cari nama petugas" aria-label="Cari nama petugas" className="min-h-11 w-full rounded-lg border border-gray-300 px-3 text-sm sm:min-h-9 sm:w-48" />
              <div className="w-full sm:w-52">
                <PilihCari
                    label="Filter pengawas"
                    value={pengawasAktif}
                    onChange={setPengawas}
                    kosong="Semua pengawas"
                    opsi={daftarPengawas.map((x) => ({ value: x.id, label: x.nama }))}
                    className="min-h-11 w-full rounded-lg border border-gray-300 bg-white px-3 text-sm sm:min-h-9"
                  />
              </div>
              <label className="flex min-h-11 items-center gap-2 text-sm text-gray-700 sm:min-h-9">
                  <input type="checkbox" checked={hanyaBelum} onChange={(e) => setHanyaBelum(e.target.checked)} />
                  Hanya yang belum selesai
                </label>
            </div>
            <BarTumpukSeratus items={tumpuk} judul={`Proporsi SLS per ${mode}`} namaUtama="Selesai" namaTengah={TENGAH} satuan="SLS" />
          </div>

          {tampil.length === 0 && (
            <p className="rounded-lg border border-gray-200 bg-white px-4 py-6 text-center text-sm text-gray-500 shadow-sm">Tidak ada petugas yang cocok dengan filter.</p>
          )}

          {daftarPengawas.map((w) => {
            const binaan = tampil.filter((p) => p.pengawas === w.id);
            if (!binaan.length) return null;
            const lipat = tertutup[w.id] === true;
            return (
              <section key={w.id} className="overflow-hidden rounded-lg border border-gray-200 bg-white shadow-sm">
                <button type="button" onClick={() => setTertutup((p) => ({ ...p, [w.id]: !lipat }))} aria-expanded={!lipat} className="block w-full px-4 py-3 text-left hover:bg-gray-50">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="text-sm font-semibold text-gray-900">{w.nama}</h2>
                      <p className="text-xs tabular-nums text-gray-500">
                        {w.selesai}/{w.total} SLS selesai · {w.sedang} sedang didata
                      </p>
                    </div>
                    <span className="text-xs text-gray-400">{lipat ? "▸ Buka" : "▾ Lipat"}</span>
                  </div>
                  <div className="mt-2">
                    <BarPersen persen={persen(w)} label={`Updating tim ${w.nama}`} />
                  </div>
                </button>
                {!lipat && (
                  <ul className="divide-y divide-gray-100 border-t border-gray-200">
                    {binaan.map((p) => {
                      const buka = terbuka === p.id;
                      return (
                        <li key={p.id}>
                          <button type="button" onClick={() => setTerbuka(buka ? null : p.id)} aria-expanded={buka} className={`block w-full px-4 py-2.5 text-left ${buka ? "bg-blue-50/40" : "hover:bg-blue-50/30"}`}>
                            <div className="grid grid-cols-1 items-center gap-2 sm:grid-cols-[minmax(0,12rem)_minmax(0,1fr)]">
                              <p className="break-words text-sm text-gray-900">{p.nama}</p>
                              <BarPersen persen={persen(p)} label={`Updating ${p.nama}`} />
                            </div>
                            <p className="mt-1 text-xs tabular-nums text-gray-500">
                              {p.selesai}/{p.total} selesai · {p.sedang} sedang · {p.belum} belum
                              <span className="text-gray-400"> · {buka ? "▾ Tutup rincian" : "▸ Rincian"}</span>
                            </p>
                          </button>
                          {buka && (
                            <ul className="max-h-72 divide-y divide-gray-100 overflow-y-auto border-t border-gray-100 bg-gray-50 text-xs">
                              {p.items.map((x) => (
                                <li key={x.id_sub_sls} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2">
                                  <span>
                                    <span className="block font-medium text-gray-900">{[x.nama_sls, x.nama_desa, x.nama_kec].filter(Boolean).join(", ") || x.id_sub_sls}</span>
                                    <span className="block text-gray-500">{x.id_sub_sls}</span>
                                  </span>
                                  <span className="text-right">
                                    <span className={`inline-block rounded px-1.5 py-0.5 font-medium ${WARNA[x.status]}`}>{LABEL_STATUS_UPDATING[x.status]}</span>
                                    {x.status_at && <span className="mt-0.5 block text-[11px] text-gray-400">{waktu(x.status_at)}</span>}
                                  </span>
                                </li>
                              ))}
                            </ul>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            );
          })}
        </>
      )}
    </section>
  );
}
