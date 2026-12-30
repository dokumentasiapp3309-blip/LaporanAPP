"use client";

import { useEffect, useState } from "react";
import type { CatatanSelesai, InfoSelesai } from "@/lib/kegiatan-selesai";
import { tglIndo } from "@/lib/spj";

/** Alasan tahap yang belum selesai saat kegiatan ditutup. Tidak tampil bila tidak ada atau tidak berhak. */
export default function CatatanPenutupan({ kegiatanId }: { kegiatanId: string }) {
  const [c, setC] = useState<CatatanSelesai | null>(null);
  useEffect(() => {
    let lepas = false;
    fetch(`/api/kegiatan/${kegiatanId}/selesai`, { cache: "no-store" })
      .then((r) => (r.ok ? (r.json() as Promise<InfoSelesai>) : null))
      .then((j) => {
        if (!lepas) setC(j?.status === "SELESAI" || j?.status === "ARSIP" ? j.catatan : null);
      })
      .catch(() => {});
    return () => {
      lepas = true;
    };
  }, [kegiatanId]);

  if (!c) return null;
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4">
      <h2 className="text-base font-semibold text-slate-900">Catatan penutupan</h2>
      <p className="text-xs text-slate-500">
        Ditandai selesai oleh {c.oleh}, {tglIndo(new Date(Date.parse(c.pada) + 7 * 3600_000).toISOString().slice(0, 10))}
        {c.persen !== null && ` · progres saat itu ${c.persen}%`}
      </p>
      {c.tahap.length > 0 && (
        <ul className="mt-2 space-y-2 text-sm">
          {c.tahap.map((t) => (
            <li key={t.tahap}>
              <p className="font-semibold text-slate-900">Tahap {t.tahap} · {t.nama}</p>
              <p className="whitespace-pre-wrap text-slate-700">{t.alasan}</p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
