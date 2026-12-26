"use client";

import { createContext, useContext, useState } from "react";

/** 10.3b — false bila translok nonaktif: isian maks. perjadin disembunyikan (nilainya tetap). */
export const TranslokAktif = createContext(true);

/** AL.4/AL.7 — isian per status (uraian, tanggal, maks. perjadin): nilai otomatis, penanda beda, dan blok formnya. */

export interface Isian {
  uraian_kegiatan: string;
  tgl_mulai_tugas: string;
  tgl_selesai_tugas: string;
  max_perjadin: string;
}
export interface TugasIsian {
  status_tugas: string;
  uraian_kegiatan: string;
  tgl_mulai_tugas: string;
  tgl_selesai_tugas: string;
  max_perjadin: number;
}

function terbanyak<T>(daftar: T[], kunci: (x: T) => string): T | undefined {
  const hitung = new Map<string, number>();
  for (const x of daftar) hitung.set(kunci(x), (hitung.get(kunci(x)) ?? 0) + 1);
  let hasil: T | undefined;
  let n = 0;
  for (const x of daftar) {
    const c = hitung.get(kunci(x))!;
    if (c > n) [hasil, n] = [x, c];
  }
  return hasil;
}
const tanggal = (i: TugasIsian) => `${i.tgl_mulai_tugas}|${i.tgl_selesai_tugas}`;

/** Nilai terbanyak pada status yang sama; belum ada: uraian kosong, tanggal kegiatan, perjadin 0. */
export function isianBawaan(items: TugasIsian[], status: string, tglMulai: string, tglSelesai: string): Isian {
  const sama = items.filter((i) => i.status_tugas === status);
  const tgl = terbanyak(sama, tanggal);
  return {
    uraian_kegiatan: terbanyak(sama, (i) => i.uraian_kegiatan)?.uraian_kegiatan ?? "",
    tgl_mulai_tugas: tgl?.tgl_mulai_tugas ?? tglMulai,
    tgl_selesai_tugas: tgl?.tgl_selesai_tugas ?? tglSelesai,
    max_perjadin: String(terbanyak(sama, (i) => String(i.max_perjadin))?.max_perjadin ?? 0),
  };
}

/** Kolom yang berbeda dari mayoritas statusnya. */
export function bedaDari(items: TugasIsian[], i: TugasIsian): string[] {
  const m = isianBawaan(items, i.status_tugas, "", "");
  return [
    i.uraian_kegiatan !== m.uraian_kegiatan && "uraian",
    tanggal(i) !== `${m.tgl_mulai_tugas}|${m.tgl_selesai_tugas}` && "tanggal",
    String(i.max_perjadin) !== m.max_perjadin && "perjadin",
  ].filter((x): x is string => !!x);
}

export const isianLengkap = (v: Isian) => v.uraian_kegiatan.trim().length >= 3;

const INPUT = "mt-1 block w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500";

export function BlokIsian({ judul, nilai, maks, onUbah }: { judul?: string; nilai: Isian; maks: number; onUbah: (u: Partial<Isian>) => void }) {
  const adaTranslok = useContext(TranslokAktif);
  return (
    <fieldset className="grid gap-3 text-xs font-medium text-gray-700 sm:grid-cols-2">
      {judul && <legend className="mb-2 text-sm font-semibold text-gray-900">{judul}</legend>}
      <label className="sm:col-span-2">
        Uraian kegiatan
        <textarea rows={2} maxLength={500} value={nilai.uraian_kegiatan} onChange={(e) => onUbah({ uraian_kegiatan: e.target.value })} className={INPUT} />
      </label>
      <label>
        Tanggal mulai tugas
        <input type="date" value={nilai.tgl_mulai_tugas} onChange={(e) => onUbah({ tgl_mulai_tugas: e.target.value })} className={INPUT} />
      </label>
      <label>
        Tanggal selesai tugas
        <input type="date" value={nilai.tgl_selesai_tugas} onChange={(e) => onUbah({ tgl_selesai_tugas: e.target.value })} className={INPUT} />
      </label>
      {adaTranslok && <label>
        Maks. perjadin (0–{maks})
        <input type="number" min={0} max={maks} value={nilai.max_perjadin} onChange={(e) => onUbah({ max_perjadin: e.target.value })} className={INPUT} />
        <span className="mt-1 block font-normal text-gray-500">Isi 0 berarti petugas tidak bisa membuat laporan perjadin.</span>
      </label>}
    </fieldset>
  );
}

export const tglSingkat = (a: string, b: string) => {
  const f = (s: string) => s.split("-").reverse().map(Number).join("/");
  return a === b ? f(a) : `${f(a)} – ${f(b)}`;
};

/** Blok isian terlipat jadi satu baris; terbuka sendiri bila uraian belum lengkap. */
export function LipatIsian({ judul, ...p }: { judul: string; nilai: Isian; maks: number; onUbah: (u: Partial<Isian>) => void }) {
  const adaTranslok = useContext(TranslokAktif);
  const [buka, setBuka] = useState(!isianLengkap(p.nilai));
  if (!buka && !isianLengkap(p.nilai)) setBuka(true);
  const v = p.nilai;
  return (
    <div className="rounded-lg border border-gray-200 bg-white p-2 text-xs">
      <button type="button" aria-expanded={buka} onClick={() => setBuka(!buka)} className="flex min-h-11 w-full items-center gap-2 text-left sm:min-h-8">
        <span className="shrink-0 font-semibold text-gray-900">{judul}</span>
        <span className="min-w-0 flex-1 truncate text-gray-600">
          {tglSingkat(v.tgl_mulai_tugas, v.tgl_selesai_tugas)}
          {adaTranslok ? ` · ${v.max_perjadin} perjadin` : ""} · {v.uraian_kegiatan || "uraian belum diisi"}
        </span>
        <span className="shrink-0 font-medium text-blue-700">{buka ? "Tutup" : "Ubah"}</span>
      </button>
      {buka && <div className="mt-2"><BlokIsian {...p} /></div>}
    </div>
  );
}
