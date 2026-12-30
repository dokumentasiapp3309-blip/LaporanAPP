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
  BELUM: { bar: "bg-slate-400", teks: "text-slate-700", titik: "bg-slate-400" },
  TIDAK_ADA_TARGET: { bar: "bg-green-500", teks: "text-green-700", titik: "bg-green-500" },
  TIDAK_AKTIF: { bar: "bg-slate-300", teks: "text-slate-500", titik: "bg-slate-300" },
};

export function labelPersen(t: Pick<TahapProgres, "persen">): string {
  if (t.persen !== null) return `${t.persen}%`;
  return "—";
}

/** Blok satu tahap. Tanpa target dianggap hijau (tidak ada yang kurang). */
export function BarTahap({ t, terpilih = false, onKlik }: { t: TahapProgres; terpilih?: boolean; onKlik?: () => void }) {
  const g = GAYA_STATUS[t.status];
  const hijau = t.status === "LENGKAP" || t.status === "TIDAK_ADA_TARGET";
  const lebar = t.status === "TIDAK_ADA_TARGET" ? 100 : (t.persen ?? 0);
  const nilai = t.status === "TIDAK_AKTIF" ? "Tidak aktif" : hijau ? "✓ Lengkap" : t.status === "BELUM" ? "Belum diisi" : `${labelPersen(t)} terisi`;
  const isi = (
    <>
      <span className={`flex items-center gap-1.5 text-xs ${terpilih ? "font-semibold text-slate-900" : "font-medium text-slate-600"}`}>
        <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${terpilih ? "bg-blue-600 text-white" : "bg-slate-100 text-slate-700"}`}>{t.tahap}</span>
        {t.nama}
      </span>
      <span className={`mt-1 block text-sm font-semibold sm:mt-auto ${g.teks}`}>{nilai}</span>
      <span
        className="mt-1 block h-1.5 w-full overflow-hidden rounded-full bg-slate-200"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={lebar}
        aria-label={`Progres tahap ${t.tahap} ${t.nama}: ${t.status === "TIDAK_ADA_TARGET" ? "tidak ada target" : NAMA_STATUS_TAHAP[t.status]}`}
      >
        <span className={`block h-full rounded-full ${g.bar}`} style={{ width: `${lebar}%` }} />
      </span>
    </>
  );
  const kelas = `flex w-full flex-col rounded-lg border-2 p-2 text-left ${terpilih ? "border-blue-600 bg-blue-50 shadow-sm" : "border-transparent bg-white ring-1 ring-inset ring-slate-200"}`;
  if (!onKlik) return <div className={kelas}>{isi}</div>;
  return (
    <button type="button" onClick={onKlik} aria-pressed={terpilih} className={`${kelas} min-h-11 hover:border-blue-400`}>
      {isi}
    </button>
  );
}

function IkonItem({ i }: { i: ItemProgres }) {
  const lengkap = i.total > 0 && i.selesai >= i.total;
  if (lengkap) {
    return (
      <span className="mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-green-600 text-xs font-bold leading-none text-white" aria-hidden="true">
        ✓
      </span>
    );
  }
  return <span className="mt-0.5 inline-block h-4 w-4 shrink-0 rounded-full border-2 border-dashed border-amber-500" aria-hidden="true" />;
}

/** Daftar item checklist satu tahap: apa yang sudah / belum diisi. */
export function ChecklistTahap({ t }: { t: TahapProgres }) {
  if (t.items.length === 0) {
    return (
      <p className="text-xs text-slate-500">
        {t.status === "TIDAK_AKTIF" ? "Tahap ini tidak aktif." : "Tidak ada target wajib pada tahap ini."}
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
              <span className="text-slate-800">{i.label}</span>
              <span className="font-medium tabular-nums text-slate-600">{i.total > 0 ? `${i.selesai} dari ${i.total}` : "belum ada target"}</span>
            </div>
            {i.catatan && <p className="text-slate-500">{i.catatan}</p>}
            {i.kurang && i.kurang.length > 0 && (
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
