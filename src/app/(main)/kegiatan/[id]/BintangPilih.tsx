"use client";
import { SKOR_MAKS } from "@/lib/penilaian";

export default function BintangPilih({ nilai, mati, onPilih }: { nilai: number; mati?: boolean; onPilih: (n: number) => void }) {
  return (
    <div className="mt-1.5 grid max-w-md grid-cols-5 gap-1.5 sm:grid-cols-10 sm:gap-1">
      {Array.from({ length: SKOR_MAKS }, (_, x) => x + 1).map((b) => (
        <button
          key={b}
          type="button"
          disabled={mati}
          aria-label={`${b} dari ${SKOR_MAKS}`}
          aria-pressed={nilai === b}
          onClick={() => onPilih(b)}
          className={`flex min-h-12 items-center justify-center rounded-lg border text-base font-semibold focus-visible:outline-2 focus-visible:outline-blue-600 sm:min-h-11 ${nilai === b ? "border-blue-600 bg-blue-600 text-white" : "border-slate-300 bg-white text-slate-800 hover:bg-blue-50"}`}
        >
          {b}
        </button>
      ))}
    </div>
  );
}
