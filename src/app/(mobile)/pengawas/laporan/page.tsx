"use client";
// P6.5b — /pengawas/laporan : daftar kegiatan berprogres, lalu laporan satu kegiatan (binaan hanya lihat sejak PN.1).
import { Suspense, useState } from "react";
import LaporanKegiatan from "@/app/(mobile)/petugas/laporan/LaporanKegiatan";
import VerifikasiPanel from "@/app/(main)/kegiatan/[id]/VerifikasiPanel";
import { Skeleton } from "@/components/umpan-balik";
import { useDesktop } from "../../useDesktop";
import { useRingkasanPengawas } from "../../usePerluAlih";
import { DaftarProgres, TombolKembali, useKegiatanTerpilih, type BarisProgres } from "../bertingkat";

export default function LaporanPengawasPage() {
  return (
    <Suspense fallback={<Skeleton baris={4} />}>
      <Isi />
    </Suspense>
  );
}

function Isi() {
  const desktop = useDesktop();
  const { items, galat, muat } = useRingkasanPengawas(true);
  const pilih = useKegiatanTerpilih();
  const [tab, setTab] = useState<"petugas" | "saya">("saya");
  const [formTerbuka, setFormTerbuka] = useState(false);
  const k = items?.find((x) => x.kegiatan_id === pilih.id);

  if (pilih.id) {
    return (
      <div className="space-y-2">
        {!formTerbuka && <TombolKembali onClick={pilih.kembali} />}
        {tab === "petugas" ? (
          <VerifikasiPanel key={pilih.id} lipatSelesai lebar={desktop === true} kegiatanId={pilih.id} judul={k?.nama_kegiatan ?? "Laporan pencacah"} />
        ) : (
          <LaporanKegiatan key={pilih.id} id={pilih.id} gabungan hanyaMilik onForm={setFormTerbuka} onPindah={pilih.kembali} />
        )}
      </div>
    );
  }

  const baris: BarisProgres[] | null =
    items &&
    items.flatMap((x) => {
      const h = tab === "saya" ? x.laporan_saya : x.laporan_binaan;
      if (!h) return [];
      return [{ id: x.kegiatan_id, nama: x.nama_kegiatan, hitung: h, satuan: "laporan disetujui", revisi: tab === "saya" ? x.laporan_saya?.revisi : 0 }];
    });
  baris?.sort((a, b) => (b.revisi ?? 0) - (a.revisi ?? 0));
  const jumlahRevisi = items?.reduce((a, x) => a + (x.laporan_saya?.revisi ?? 0), 0) ?? 0;

  return (
    <div className="space-y-3">
      <h1 className="text-lg font-semibold text-slate-900">Laporan</h1>
      <div className="flex gap-2">
        {([["saya", "Laporan saya"], ["petugas", "Laporan pencacah"]] as const).map(([kode, label]) => (
          <button
            key={kode}
            type="button"
            aria-pressed={tab === kode}
            onClick={() => setTab(kode)}
            className={`min-h-11 flex-1 rounded-lg px-4 py-2 text-sm font-medium lg:flex-none ${tab === kode ? "bg-blue-600 text-white" : "border border-slate-300 bg-white text-slate-700"}`}
          >
            {label}
            {kode === "saya" && jumlahRevisi > 0 && <span className="ml-2 rounded-full bg-red-600 px-2 py-0.5 text-xs font-bold text-white">{jumlahRevisi}</span>}
          </button>
        ))}
      </div>
      {galat && (
        <p role="alert" className="rounded-xl bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
          {galat}{" "}
          <button type="button" onClick={muat} className="font-semibold underline">
            Coba lagi
          </button>
        </p>
      )}
      {!(galat && !items) && <DaftarProgres onBuka={pilih.buka} baris={baris} kosong={tab === "saya" ? "Tidak ada kegiatan yang memerlukan laporan Anda." : "Tidak ada laporan pencacah."} />}
    </div>
  );
}
