"use client";
// Tahap 18 — /petugas/laporan : daftar kegiatan berprogres, lalu laporan satu kegiatan (?kegiatan=…).
import { Suspense, useCallback, useEffect, useState } from "react";
import { Skeleton } from "@/components/umpan-balik";
import { formatTanggalKegiatan } from "@/lib/format-tanggal";
import type { Hitung } from "@/lib/ringkasan-pengawas";
import { useDesktop } from "../../useDesktop";
import { DaftarProgres, TombolKembali, useKegiatanTerpilih } from "../../pengawas/bertingkat";
import LaporanKegiatan from "./LaporanKegiatan";

interface Kegiatan {
  kegiatan_id: string;
  nama_kegiatan: string;
  tgl_mulai: string | null;
  tgl_selesai: string | null;
  hitung: (Hitung & { revisi: number }) | null;
}

export default function LaporanPetugasPage() {
  return (
    <Suspense fallback={<Skeleton baris={4} />}>
      <Isi />
    </Suspense>
  );
}

function Isi() {
  const desktop = useDesktop();
  const pilih = useKegiatanTerpilih();
  const [items, setItems] = useState<Kegiatan[] | null>(null);
  const [galat, setGalat] = useState("");
  const [formTerbuka, setFormTerbuka] = useState(false);

  const muat = useCallback(async () => {
    try {
      const r = await fetch("/api/petugas/ringkasan?rinci=1", { cache: "no-store" });
      const j = await r.json();
      if (!r.ok) return setGalat(j?.error ?? "Gagal memuat kegiatan.");
      setGalat("");
      setItems(j.kegiatan ?? []);
    } catch {
      setGalat("Gagal memuat kegiatan.");
    }
  }, []);

  useEffect(() => {
    if (!pilih.id) void muat();
  }, [pilih.id, muat]);

  if (pilih.id) {
    return (
      <div className={`space-y-2 ${desktop || formTerbuka ? "" : "p-4"}`}>
        {!formTerbuka && <TombolKembali onClick={pilih.kembali} />}
        <LaporanKegiatan key={pilih.id} id={pilih.id} gabungan hanyaMilik onForm={setFormTerbuka} onPindah={pilih.kembali} />
      </div>
    );
  }

  const ada = items?.filter((x) => x.hitung) ?? [];
  const tanpa = items?.filter((x) => !x.hitung) ?? [];
  ada.sort((a, b) => (b.hitung?.revisi ?? 0) - (a.hitung?.revisi ?? 0));
  const baris = items && ada.map((x) => ({
    id: x.kegiatan_id,
    nama: x.nama_kegiatan,
    keterangan: formatTanggalKegiatan(x.tgl_mulai ?? "", x.tgl_selesai ?? ""),
    hitung: x.hitung!,
    revisi: x.hitung!.revisi,
    satuan: "laporan disetujui",
  }));

  return (
    <div className={`space-y-3 ${desktop ? "" : "p-4"}`}>
      <h1 className="text-lg font-semibold text-slate-900">Laporan Perjalanan Dinas</h1>
      {galat && (
        <p role="alert" className="rounded-xl bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
          {galat} <button type="button" onClick={() => void muat()} className="min-h-11 font-semibold underline">Coba lagi</button>
        </p>
      )}
      {!(galat && !items) && (ada.length > 0 || !tanpa.length) && <DaftarProgres baris={baris} onBuka={pilih.buka} kosong="Belum ada kegiatan yang memerlukan laporan Anda." />}
      {tanpa.length > 0 && (
        <details>
          <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold text-blue-700">Tanpa kuota laporan ({tanpa.length})</summary>
          <ul className="space-y-2">
            {tanpa.map((x) => (
              <li key={x.kegiatan_id}>
                <button type="button" onClick={() => pilih.buka(x.kegiatan_id)} className="min-h-11 w-full rounded-xl border border-slate-200 bg-white px-4 py-2 text-left text-sm hover:bg-blue-50">{x.nama_kegiatan}</button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
