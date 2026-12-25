"use client";
// P6.5b — /pengawas/laporan : laporan perjalanan dinas petugas binaan (hanya lihat sejak PN.1).
import { useEffect, useState } from "react";
import LaporanKegiatan from "@/app/(mobile)/petugas/laporan/LaporanKegiatan";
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
  const [tab, setTab] = useState<"petugas" | "saya">("saya");

  useEffect(() => {
    void (async () => {
      try {
        const r = await fetch("/api/pengawas/kegiatan", { cache: "no-store" });
        const j = await r.json().catch(() => null);
        if (!r.ok || !j?.items) setGalat(j?.error ?? "Gagal memuat kegiatan.");
        else setItems((j.items as (Keg & { ada_translok?: boolean })[]).filter((x) => x.ada_translok !== false));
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
      <h1 className="hidden text-lg font-semibold text-slate-900 lg:block">Laporan</h1>
      <div className="flex gap-2">
        {([["saya", "Laporan saya"], ["petugas", "Laporan petugas binaan"]] as const).map(([kode, label]) => (
          <button key={kode} type="button" aria-pressed={tab === kode} onClick={() => setTab(kode)}
            className={`rounded-lg px-4 py-2 text-sm font-medium ${tab === kode ? "bg-blue-600 text-white" : "border border-slate-300 text-slate-700"}`}>
            {label}
          </button>
        ))}
      </div>
      {items.map((k) =>
        tab === "petugas" ? (
          <VerifikasiPanel key={k.kegiatan_id} lebar={desktop === true} kegiatanId={k.kegiatan_id} judul={k.nama_kegiatan} />
        ) : (
          <LaporanKegiatan key={k.kegiatan_id} id={k.kegiatan_id} gabungan hanyaMilik />
        ),
      )}
    </div>
  );
}
