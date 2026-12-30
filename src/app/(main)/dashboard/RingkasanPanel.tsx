"use client";

import type { Ringkasan } from "@/lib/dashboard-ringkasan";

const kartu = "rounded-xl border border-slate-200 bg-white";

export function KartuRingkasan({ data }: { data: Ringkasan | null }) {
  const isi = [
    { nama: "Sedang berjalan", nilai: data?.aktif, warna: "text-slate-900" },
    { nama: "Lewat tenggat", nilai: data?.lewat, warna: data?.lewat ? "text-red-700" : "text-slate-900" },
    { nama: "Berakhir ≤7 hari", nilai: data?.segera, warna: data?.segera ? "text-amber-700" : "text-slate-900" },
    { nama: "Menunggu verifikasi", nilai: data?.totalMenunggu, warna: data?.totalMenunggu ? "text-blue-700" : "text-slate-900" },
  ];
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {isi.map((k) => (
        <div key={k.nama} className={`${kartu} p-4`}>
          <p className="text-xs font-medium text-slate-500">{k.nama}</p>
          <p className={`mt-1 text-2xl font-semibold tabular-nums ${k.warna}`}>{k.nilai ?? "—"}</p>
        </div>
      ))}
    </div>
  );
}

/** Saringan (L5): satu kartu per Ketua Tim; klik lagi untuk melihat semua. */
export function KartuKetua({ data, terpilih, onPilih }: { data: Ringkasan; terpilih: string; onPilih: (id: string) => void }) {
  if (!data.ketua.length) return null;
  return (
    <section aria-label="Ketua Tim">
      <h2 className="text-base font-semibold text-slate-900">Ketua Tim</h2>
      <div className="mt-2 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        {data.ketua.map((k) => {
          const aktif = terpilih === k.id;
          return (
            <button
              key={k.id}
              type="button"
              aria-pressed={aktif}
              onClick={() => onPilih(aktif ? "" : k.id)}
              className={`rounded-xl border p-3 text-left ${aktif ? "border-blue-600 bg-blue-50" : "border-slate-200 bg-white hover:border-blue-300"}`}
            >
              <span className="block truncate text-sm font-semibold text-slate-900">{k.nama}</span>
              <span className="mt-0.5 block text-xs text-slate-500">
                {k.aktif} berjalan
                {k.lewat > 0 && <span className="font-semibold text-red-700"> · {k.lewat} lewat tenggat</span>}
              </span>
              <span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-slate-200" aria-hidden="true">
                <span className="block h-full bg-blue-600" style={{ width: `${k.persen ?? 0}%` }} />
              </span>
              <span className="mt-1 block text-xs tabular-nums text-slate-500">{k.persen === null ? "Belum ada progres" : `Progres ${k.persen}%`}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
