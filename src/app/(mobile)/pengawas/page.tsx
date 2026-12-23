"use client";

import SuratTugasSaya from "../SuratTugasSaya";
import Link from "next/link";
import PulsaBeranda from "../PulsaBeranda";
import { useEffect, useState } from "react";

/** P5.3c — /pengawas: kegiatan Lapangan tempat saya Pengawas (binaan) dan/atau Supervisi (semua petugas), dengan progres pendataan. */

interface ItemKegiatan {
  kegiatan_id: string;
  nama_kegiatan: string;
  tgl_mulai: string | null;
  tgl_selesai: string | null;
  status_kegiatan: string;
  peran: string[];
  jumlah_petugas: number;
  progres: { ditangani: number; utama: number; persen: number };
}

function tgl(v: string | null): string {
  if (!v) return "";
  const d = new Date(`${v.slice(0, 10)}T00:00:00`);
  return Number.isNaN(d.getTime()) ? v : d.toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" });
}

export default function PengawasBeranda() {
  const [items, setItems] = useState<ItemKegiatan[] | null>(null);
  const [galat, setGalat] = useState<string | null>(null);

  useEffect(() => {
    let batal = false;
    (async () => {
      try {
        const res = await fetch("/api/pengawas/kegiatan", { cache: "no-store" });
        const j = await res.json().catch(() => null);
        if (batal) return;
        if (!res.ok) setGalat(j?.error ?? "Gagal memuat daftar kegiatan.");
        else setItems((j?.items as ItemKegiatan[]) ?? []);
      } catch {
        if (!batal) setGalat("Gagal memuat daftar kegiatan. Periksa koneksi Anda.");
      }
    })();
    return () => {
      batal = true;
    };
  }, []);

  return (
    <div className="space-y-3">
      <div className="lg:col-span-2">
        <h1 className="text-lg font-bold text-slate-900">Monitoring Kegiatan</h1>
        <p className="text-xs text-slate-500">Pilih kegiatan untuk melihat progres pendataan petugas.</p>
      </div>

      <SuratTugasSaya />

      <PulsaBeranda />

      {galat && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{galat}</p>}
      {!items && !galat && <p className="text-sm text-slate-500">Memuat…</p>}
      {items && items.length === 0 && (
        <p className="rounded-xl border border-dashed border-slate-300 bg-white p-4 text-sm text-slate-500">
          Belum ada kegiatan lapangan yang Anda awasi atau supervisi.
        </p>
      )}

      {items?.map((k) => {
        const p = k.progres;
        const selesai = p.utama > 0 && p.persen === 100;
        return (
          <Link key={k.kegiatan_id} href={`/pengawas/${k.kegiatan_id}`} className="block rounded-2xl border border-slate-200 bg-white p-4 shadow-sm active:bg-slate-50 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_200px] lg:items-center lg:gap-8 lg:hover:border-blue-300">
            <div>
            <div className="flex flex-wrap items-center gap-1.5">
              {k.peran.map((r) => (
                <span key={r} className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${r === "SUPERVISI" ? "bg-indigo-100 text-indigo-800" : "bg-blue-100 text-blue-800"}`}>
                  {r === "SUPERVISI" ? "Supervisor" : "Pengawas"}
                </span>
              ))}
            </div>
            <p className="mt-1 text-base font-semibold leading-snug text-slate-900">{k.nama_kegiatan}</p>
            <p className="mt-0.5 text-xs text-slate-500">
              {[tgl(k.tgl_mulai), tgl(k.tgl_selesai)].filter(Boolean).filter((v, i, a) => a.indexOf(v) === i).join(" – ") || "Tanggal belum diisi"}
              {" · "}
              {k.jumlah_petugas} petugas
            </p>
            </div>
            <div className="mt-3 lg:mt-0">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-700">{p.utama > 0 ? `Ditangani ${p.ditangani} / ${p.utama} sampel` : "Belum ada sampel"}</span>
                <span className="font-semibold text-slate-900">{p.persen}%</span>
              </div>
              <div className="mt-1 h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                <div className={`h-full rounded-full ${selesai ? "bg-emerald-500" : "bg-blue-500"}`} style={{ width: `${p.persen}%` }} />
              </div>
            </div>
            <p className="mt-3 text-right text-sm font-medium text-blue-700 lg:mt-0">Lihat monitoring →</p>
          </Link>
        );
      })}
    </div>
  );
}
