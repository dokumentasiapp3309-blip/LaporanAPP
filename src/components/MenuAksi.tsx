"use client";

import { useEffect, useRef, useState } from "react";
import { IkonLainnya } from "./ikon";

/* Menu ⋮ untuk aksi yang jarang dipakai atau berisiko. Aksi di dalamnya selalu berteks. */
export interface Aksi {
  teks: string;
  jalan: () => void;
  nada?: "bahaya" | "awas" | "baik";
  mati?: boolean;
}

const NADA = { bahaya: "text-red-700 hover:bg-red-50", awas: "text-amber-700 hover:bg-amber-50", baik: "text-green-700 hover:bg-green-50" };

export default function MenuAksi({ label, aksi, sibuk }: { label: string; aksi: Aksi[]; sibuk?: boolean }) {
  const [buka, setBuka] = useState(false);
  const akar = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!buka) return;
    const klik = (e: MouseEvent) => {
      if (!akar.current?.contains(e.target as Node)) setBuka(false);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setBuka(false);
    };
    document.addEventListener("click", klik);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("click", klik);
      document.removeEventListener("keydown", esc);
    };
  }, [buka]);

  return (
    <div ref={akar} data-menu className="relative inline-block cursor-auto text-left">
      <button
        type="button"
        aria-label={label}
        title="Lainnya"
        aria-expanded={buka}
        disabled={sibuk}
        onClick={() => setBuka(!buka)}
        className="inline-flex min-h-11 min-w-11 items-center justify-center rounded border border-gray-300 bg-white hover:bg-gray-50 disabled:opacity-50 sm:min-h-8 sm:min-w-8"
      >
        {sibuk ? "…" : <IkonLainnya />}
      </button>
      {buka && (
        <div className="absolute right-0 z-20 mt-1 w-56 rounded-lg border border-gray-200 bg-white py-1 shadow-lg">
          {aksi.map((a) => (
            <button
              key={a.teks}
              type="button"
              disabled={a.mati}
              onClick={() => {
                setBuka(false);
                a.jalan();
              }}
              className={`flex min-h-11 w-full items-center px-3 text-left text-xs font-medium disabled:opacity-40 ${a.nada ? NADA[a.nada] : "text-gray-700 hover:bg-gray-50"}`}
            >
              {a.teks}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Properti <tr> yang bisa diklik; klik pada tombol, isian, atau details di dalamnya diabaikan. */
export function klikBaris(buka: () => void) {
  return {
    "data-klik": true,
    tabIndex: 0,
    onKeyDown: (e: React.KeyboardEvent) => {
      // Hanya saat baris itu sendiri yang fokus, bukan tombol/isian di dalamnya.
      if (e.key === "Enter" && e.target === e.currentTarget) buka();
    },
    onClick: (e: React.MouseEvent) => {
      if (!(e.target as HTMLElement).closest("button,a,input,select,label,summary,details,[data-menu]")) buka();
    },
  };
}
