"use client";
/** PL.5 — Satu baris notif pulsa. Dengan `kegiatanId`: hanya kegiatan itu, termasuk tautan riwayat. */
import Link from "next/link";
import { usePulsa } from "./usePulsa";

export default function PulsaBeranda({ kegiatanId }: { kegiatanId?: string }) {
  const { items } = usePulsa();
  const milik = kegiatanId ? items.filter((i) => i.kegiatan_id === kegiatanId) : items;
  const perlu = milik.filter((i) => !i.sudah).length;
  if (!perlu && !(kegiatanId && milik.length)) return null;
  return (
    <Link
      href="/petugas/pulsa"
      className={`flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-sm font-medium ${
        perlu ? "border-amber-300 bg-amber-50 text-amber-900" : "border-slate-200 bg-white text-slate-700"
      }`}
    >
      <span>{perlu ? "Bukti pulsa perlu dikirim" : "Lihat bukti pulsa"}</span>
      <span className="flex items-center gap-2">
        {perlu > 0 && <span className="rounded-full bg-red-600 px-2 py-0.5 text-xs font-bold text-white">{perlu}</span>}
        <span aria-hidden="true">→</span>
      </span>
    </Link>
  );
}
