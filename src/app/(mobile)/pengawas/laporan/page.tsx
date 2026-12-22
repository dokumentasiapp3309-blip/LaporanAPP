"use client";
// P6.5b — /pengawas/laporan : verifikasi laporan perjalanan dinas petugas binaan.
import { useEffect, useState } from "react";
import VerifikasiPanel from "@/app/(main)/kegiatan/[id]/VerifikasiPanel";
import { useDesktop } from "../../useDesktop";

interface Keg {
  kegiatan_id: string;
  nama_kegiatan: string;
}

export default function LaporanPengawasPage() {
  const desktop = useDesktop();
  const [items, setItems] = useState<Keg[] | null>(null);
  const [galat, setGalat] = useState("");

  useEffect(() => {
    void (async () => {
      try {
        const r = await fetch("/api/pengawas/kegiatan", { cache: "no-store" });
        const j = await r.json().catch(() => null);
        if (!r.ok || !j?.items) setGalat(j?.error ?? "Gagal memuat kegiatan.");
        else setItems(j.items as Keg[]);
      } catch {
        setGalat("Gagal terhubung ke server.");
      }
    })();
  }, []);

  if (galat) return <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{galat}</p>;
  if (!items) return <p className="text-sm text-gray-500">Memuat…</p>;
  if (items.length === 0) return <p className="rounded-lg bg-gray-100 p-3 text-sm text-gray-600">Belum ada kegiatan binaan.</p>;

  return (
    <div className="space-y-3">
      <h1 className="hidden text-lg font-semibold text-slate-900 lg:block">Verifikasi Laporan</h1>
      {items.map((k) => (
        <VerifikasiPanel key={k.kegiatan_id} lebar={desktop === true} kegiatanId={k.kegiatan_id} judul={k.nama_kegiatan} />
      ))}
    </div>
  );
}
