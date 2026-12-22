"use client";
// P6.1 — /petugas/laporan : pilih kegiatan Lapangan untuk membuat/melihat laporan perjalanan dinas.
import Link from "next/link";
import { useEffect, useState } from "react";
import { formatTanggalKegiatan } from "@/lib/format-tanggal";

interface Kegiatan {
  kegiatan_id: string;
  nama_kegiatan: string;
  tgl_mulai: string | null;
  tgl_selesai: string | null;
}

export default function PilihKegiatanLaporan() {
  const [items, setItems] = useState<Kegiatan[] | null>(null);
  const [galat, setGalat] = useState("");

  useEffect(() => {
    let batal = false;
    (async () => {
      try {
        const r = await fetch("/api/petugas/kegiatan", { cache: "no-store" });
        const j = await r.json();
        if (batal) return;
        if (!r.ok) setGalat(j?.error ?? "Gagal memuat kegiatan.");
        else setItems(j.items ?? []);
      } catch {
        if (!batal) setGalat("Gagal memuat kegiatan.");
      }
    })();
    return () => {
      batal = true;
    };
  }, []);

  return (
    <div className="space-y-3 p-4 lg:grid lg:grid-cols-2 lg:items-start lg:gap-3 lg:space-y-0 lg:p-0">
      <h1 className="text-lg font-semibold text-gray-900 lg:col-span-2">Laporan Perjalanan Dinas</h1>
      <p className="text-sm text-gray-600 lg:col-span-2">Pilih kegiatan untuk membuat atau melihat laporan Anda.</p>
      {galat && <p className="lg:col-span-2 rounded-lg bg-red-50 p-3 text-sm text-red-700">{galat}</p>}
      {!items && !galat && <p className="lg:col-span-2 text-sm text-gray-500">Memuat…</p>}
      {items && items.length === 0 && <p className="lg:col-span-2 rounded-lg bg-gray-100 p-3 text-sm text-gray-600">Belum ada kegiatan Lapangan untuk Anda.</p>}
      {items?.map((it) => (
        <Link
          key={it.kegiatan_id}
          href={`/petugas/laporan/${it.kegiatan_id}`}
          className="block rounded-lg border border-gray-200 bg-white p-4 shadow-sm active:bg-gray-50"
        >
          <div className="font-medium text-gray-900">{it.nama_kegiatan}</div>
          <div className="mt-1 text-xs text-gray-500">{formatTanggalKegiatan(it.tgl_mulai ?? "", it.tgl_selesai ?? "")}</div>
        </Link>
      ))}
    </div>
  );
}
