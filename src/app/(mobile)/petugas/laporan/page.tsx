"use client";
// P6.1 — /petugas/laporan : HP = pilih kegiatan; desktop (UI.7) = semua kegiatan beserta laporannya dalam tabel.
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { formatTanggalKegiatan } from "@/lib/format-tanggal";
import { NAMA_STATUS_LAPORAN, type StatusLaporan } from "@/lib/perjadin";
import { useDesktop } from "../../useDesktop";
import LaporanKegiatan from "./LaporanKegiatan";
import type { ItemLaporan } from "./[id]/LaporanWizard";

interface Kegiatan {
  kegiatan_id: string;
  nama_kegiatan: string;
  tgl_mulai: string | null;
  tgl_selesai: string | null;
}

export default function PilihKegiatanLaporan() {
  const [items, setItems] = useState<Kegiatan[] | null>(null);
  const [galat, setGalat] = useState("");
  const desktop = useDesktop();
  const [laporan, setLaporan] = useState<Record<string, ItemLaporan[]>>({});
  const [saring, setSaring] = useState("");
  const [formDi, setFormDi] = useState<string | null>(null);
  const [versi, setVersi] = useState(0);
  const terimaData = useCallback((id: string, daftar: ItemLaporan[]) => setLaporan((p) => ({ ...p, [id]: daftar })), []);

  useEffect(() => {
    let batal = false;
    (async () => {
      try {
        const r = await fetch("/api/petugas/kegiatan", { cache: "no-store" });
        const j = await r.json();
        if (batal) return;
        if (!r.ok) setGalat(j?.error ?? "Gagal memuat kegiatan.");
        else setItems(((j.items ?? []) as (Kegiatan & { ada_translok?: boolean })[]).filter((x) => x.ada_translok !== false));
      } catch {
        if (!batal) setGalat("Gagal memuat kegiatan.");
      }
    })();
    return () => {
      batal = true;
    };
  }, []);

  if (desktop === null) return <p className="p-4 text-sm text-gray-500">Memuat…</p>;

  if (desktop) {
    const semua = Object.values(laporan).flat();
    const chip = [["", "Semua"], ...(["DRAFT", "DIAJUKAN", "REVISI", "DISETUJUI"] as const).map((x) => [x, NAMA_STATUS_LAPORAN[x as StatusLaporan]])];
    return (
      <div className="space-y-4">
        {!formDi && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h1 className="text-lg font-semibold text-gray-900">Laporan Perjalanan Dinas</h1>
            <div className="flex flex-wrap gap-2">
              {chip.map(([kode, nama]) => (
                <button
                  key={kode}
                  type="button"
                  aria-pressed={saring === kode}
                  onClick={() => setSaring(kode)}
                  className={`rounded-full border px-3 py-1 text-sm ${saring === kode ? "border-blue-600 bg-blue-600 text-white" : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"}`}
                >
                  {nama} <b className="tabular-nums">{kode ? semua.filter((x) => x.status_laporan === kode).length : semua.length}</b>
                </button>
              ))}
            </div>
          </div>
        )}
        {galat && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{galat}</p>}
        {!items && !galat && <p className="text-sm text-gray-500">Memuat…</p>}
        {items && items.length === 0 && <p className="rounded-lg bg-gray-100 p-3 text-sm text-gray-600">Belum ada kegiatan Lapangan untuk Anda.</p>}
        {saring && !formDi && semua.every((x) => x.status_laporan !== saring) && <p className="text-sm text-slate-500">Tidak ada laporan berstatus ini.</p>}
        {items?.map((it) => (
          <LaporanKegiatan
            key={`${it.kegiatan_id}-${versi}`}
            id={it.kegiatan_id}
            gabungan
            saring={saring}
            tersembunyi={formDi !== null && formDi !== it.kegiatan_id}
            onData={terimaData}
            onForm={(terbuka) => setFormDi(terbuka ? it.kegiatan_id : null)}
            onPindah={() => setVersi((v) => v + 1)}
          />
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-3 p-4">
      <h1 className="text-lg font-semibold text-gray-900">Laporan Perjalanan Dinas</h1>
      <p className="text-sm text-gray-600">Pilih kegiatan untuk membuat atau melihat laporan Anda.</p>
      {galat && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{galat}</p>}
      {!items && !galat && <p className="text-sm text-gray-500">Memuat…</p>}
      {items && items.length === 0 && <p className="rounded-lg bg-gray-100 p-3 text-sm text-gray-600">Belum ada kegiatan Lapangan untuk Anda.</p>}
      {items?.map((it) => (
        <Link
          key={it.kegiatan_id}
          href={`/petugas/laporan/${it.kegiatan_id}`}
          className="block rounded-lg border border-gray-200 bg-white p-4 shadow-sm active:bg-gray-50"
        >
          <div className="font-medium text-gray-900">{it.nama_kegiatan}</div>
          <div className="mt-1 text-xs text-gray-500">{formatTanggalKegiatan(it.tgl_mulai ?? "", it.tgl_selesai ?? "")}</div>
        </Link>
      ))}
    </div>
  );
}
