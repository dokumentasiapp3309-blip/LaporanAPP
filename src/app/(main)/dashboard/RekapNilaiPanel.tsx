"use client";

import Link from "next/link";
import { useState } from "react";
import Bintang from "../Bintang";
import type { OrangRekap, RekapNilai } from "@/lib/rekap-nilai";

/* P7.2 — Rekap nilai di Dashboard (presentasi saja; data diambil DashboardClient). */

const BATAS = 10;
const angka = (n: number | null) => (n === null ? "—" : n.toLocaleString("id-ID", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));

function TabelOrang({ judul, baris }: { judul: string; baris: OrangRekap[] }) {
  const [semua, setSemua] = useState(false);
  return (
    <div className="min-w-0">
      <h3 className="mb-1.5 text-xs font-semibold text-gray-700">{judul}</h3>
      {baris.length === 0 ? (
        <p className="text-xs text-gray-400">Belum ada nilai.</p>
      ) : (
        <ul className="divide-y divide-gray-100 text-sm">
          {(semua ? baris : baris.slice(0, BATAS)).map((o) => (
            <li key={o.user_id} className="flex items-center justify-between gap-3 py-1.5">
              <span className="min-w-0">
                <span className="block truncate">{o.nama}</span>
              </span>
              <Bintang nilai={o.rata} />
            </li>
          ))}
        </ul>
      )}
      {baris.length > BATAS && (
        <button type="button" onClick={() => setSemua(!semua)} className="mt-1 text-xs font-medium text-blue-700">
          {semua ? "Ringkas" : `Tampilkan semua (${baris.length})`}
        </button>
      )}
    </div>
  );
}

export default function RekapNilaiPanel({ data, galat }: { data: RekapNilai | null; galat: string }) {
  if (!data && !galat) return null;
  return (
    <details className="rounded-lg border border-gray-200 bg-white p-4 shadow-sm lg:p-5" open={!!galat || undefined}>
      <summary className="cursor-pointer text-sm font-semibold text-gray-900">
        Rekap nilai
        {data && (
          <span className="ml-2 text-xs font-normal text-gray-500">
            Petugas <Bintang nilai={data.rata_petugas} /> · Pengawas <Bintang nilai={data.rata_pengawas} />
          </span>
        )}
      </summary>
      {galat && <p className="mt-2 text-sm text-red-700">{galat}</p>}
      {data && (
        <>
          <p className="my-3 text-xs text-gray-500">Skala 1–10.</p>
          <div className="grid gap-4 md:grid-cols-2">
            <TabelOrang judul="Penilaian petugas" baris={data.petugas} />
            <TabelOrang judul="Supervisi pengawas" baris={data.pengawas} />
          </div>
          {data.kegiatan.length > 0 && (
            <details className="mt-4">
              <summary className="cursor-pointer text-xs font-semibold text-gray-700">Per kegiatan ({data.kegiatan.length})</summary>
              <ul className="mt-1 divide-y divide-gray-100 text-sm">
                {data.kegiatan.map((k) => (
                  <li key={k.kegiatan_id} className="py-1.5">
                    <Link href={`/kegiatan/${k.kegiatan_id}?tahap=5`} className="hover:text-blue-700 hover:underline">
                      {k.nama_kegiatan}
                    </Link>
                    <p className="text-[11px] text-gray-500">
                      Petugas {angka(k.rata_petugas)} ({k.petugas_dinilai} orang) · Pengawas {angka(k.rata_pengawas)} ({k.pengawas_disupervisi} orang)
                    </p>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </>
      )}
    </details>
  );
}
