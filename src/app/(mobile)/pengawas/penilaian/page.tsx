"use client";

import { useCallback, useEffect, useState } from "react";
import PenilaianPanel from "@/app/(main)/kegiatan/[id]/PenilaianPanel";
import { useDesktop } from "../../useDesktop";

/** P7.1 — Menu Penilaian: Pengawas menilai petugas binaan, Supervisi menyupervisi pengawas. */
interface Kegiatan { peran?: ("PENGAWAS" | "SUPERVISI")[];
  kegiatan_id: string;
  nama_kegiatan: string;
}

export default function PenilaianPengawasPage() {
  const desktop = useDesktop();
  const [items, setItems] = useState<Kegiatan[] | null>(null);
  const [galat, setGalat] = useState<string | null>(null);

  const muat = useCallback(async () => {
    try {
      const res = await fetch("/api/pengawas/kegiatan", { cache: "no-store" });
      const json = (await res.json().catch(() => null)) as { items?: Kegiatan[]; error?: string } | null;
      if (!res.ok || !json?.items) return setGalat(json?.error ?? "Gagal memuat kegiatan.");
      setItems(json.items);
      setGalat(null);
    } catch {
      setGalat("Gagal terhubung ke server.");
    }
  }, []);

  useEffect(() => {
    void muat();
  }, [muat]);

  return (
    <div className="space-y-3">
      <h1 className="text-lg font-semibold text-slate-900">Penilaian</h1>
      {galat && (
        <p className="rounded-xl bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
          {galat}{" "}
          <button type="button" onClick={() => void muat()} className="font-semibold underline">
            Coba lagi
          </button>
        </p>
      )}
      {!items && !galat && <p className="text-sm text-slate-500">Memuat…</p>}
      {items?.length === 0 && <p className="text-sm text-slate-600">Belum ada kegiatan tempat Anda menjadi Pengawas atau Supervisi.</p>}
      {items?.map((k) => <PenilaianPanel lapangan key={k.kegiatan_id} lebar={desktop === true} kegiatanId={k.kegiatan_id} judul={`${k.nama_kegiatan} · Anda ${(k.peran ?? []).map((p) => (p === "SUPERVISI" ? "Supervisor" : "Pengawas")).join(" dan ")}`} />)}
    </div>
  );
}
