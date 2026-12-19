"use client";

import type { ItemProgres, StatusTahap, TahapProgres } from "@/lib/progres";
import { NAMA_STATUS_TAHAP } from "@/lib/progres";

/**
 * P3.3 — Komponen tampilan progres tahap (dipakai halaman /kegiatan dan halaman detail).
 * Hanya presentasi; data dihitung server (lib/progres.ts, GET /api/kegiatan/progres).
 */

export const GAYA_STATUS: Record<StatusTahap, { bar: string; teks: string; titik: string }> = {
  LENGKAP: { bar: "bg-green-500", teks: "text-green-700", titik: "bg-green-500" },
  SEBAGIAN: { bar: "bg-amber-500", teks: "text-amber-700", titik: "bg-amber-500" },
  BELUM: { bar: "bg-red-400", teks: "text-red-600", titik: "bg-red-400" },
  TIDAK_ADA_TARGET: { bar: "bg-gray-300", teks: "text-gray-500", titik: "bg-gray-300" },
  MENYUSUL: { bar: "bg-gray-300", teks: "text-gray-500", titik: "bg-gray-300" },
};

export function labelPersen(t: Pick<TahapProgres, "persen" | "status">): string {
  if (t.persen !== null) return `${t.persen}%`;
  return t.status === "MENYUSUL" ? "Menyusul" : "—";
}

/** Satu baris/blok bar untuk satu tahap. */
export function BarTahap({
  t,
  terpilih = false,
  onKlik,
}: {
  t: TahapProgres;
  terpilih?: boolean;
  onKlik?: () => void;
}) {
  const g = GAYA_STATUS[t.status];
  const lebar = t.persen ?? 0;
  const isi = (
    <>
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="truncate font-medium text-gray-700">
          {t.tahap}. {t.nama}
        </span>
        <span className={`shrink-0 font-semibold ${g.teks}`}>{labelPersen(t)}</span>
      </div>
      <div
        className="mt-1 h-2 w-full overflow-hidden rounded-full bg-gray-100"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={t.persen ?? undefined}
        aria-label={`Progres tahap ${t.tahap} ${t.nama}`}
      >
        <div className={`h-full rounded-full ${g.bar}`} style={{ width: `${lebar}%` }} />
      </div>
      <p className="mt-1 truncate text-[11px] text-gray-500">{NAMA_STATUS_TAHAP[t.status]}</p>
    </>
  );
  const kelas = `block w-full rounded-lg border p-2 text-left ${terpilih ? "border-blue-400 bg-blue-50/40" : "border-gray-200 bg-white"}`;
  if (!onKlik) return <div className={kelas}>{isi}</div>;
  return (
    <button type="button" onClick={onKlik} aria-pressed={terpilih} className={`${kelas} hover:border-blue-300`}>
      {isi}
    </button>
  );
}

function IkonItem({ i }: { i: ItemProgres }) {
  if (!i.tersedia) {
    return <span className="mt-0.5 inline-block h-4 w-4 shrink-0 rounded-full border border-dashed border-gray-300" aria-hidden="true" />;
  }
  const lengkap = i.total > 0 && i.selesai >= i.total;
  if (lengkap) {
    return (
      <span className="mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-green-500 text-[10px] leading-none text-white" aria-hidden="true">
        ✓
      </span>
    );
  }
  return <span className="mt-0.5 inline-block h-4 w-4 shrink-0 rounded-full border-2 border-amber-400" aria-hidden="true" />;
}

/** Daftar item checklist satu tahap: apa yang sudah / belum diisi. */
export function ChecklistTahap({ t }: { t: TahapProgres }) {
  if (t.items.length === 0) {
    return (
      <p className="text-xs text-gray-500">
        Tidak ada target wajib pada tahap ini.
        {t.jumlah_file > 0 ? ` ${t.jumlah_file} file sudah diunggah.` : ""}
      </p>
    );
  }
  return (
    <ul className="space-y-2">
      {t.items.map((i) => (
        <li key={i.kode} className="flex items-start gap-2 text-xs">
          <IkonItem i={i} />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-baseline justify-between gap-x-2">
              <span className={i.tersedia ? "text-gray-800" : "text-gray-400"}>{i.label}</span>
              <span className={i.tersedia ? "font-medium text-gray-600" : "text-gray-400"}>
                {i.tersedia ? (i.total > 0 ? `${i.selesai}/${i.total}` : "belum ada target") : "menyusul"}
              </span>
            </div>
            {i.tersedia && i.catatan && <p className="text-gray-500">{i.catatan}</p>}
            {i.tersedia && i.kurang && i.kurang.length > 0 && (
              <p className="text-amber-700">
                Belum: {i.kurang.join(", ")}
                {i.kurangSisa ? ` (+${i.kurangSisa} lagi)` : ""}
              </p>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}
