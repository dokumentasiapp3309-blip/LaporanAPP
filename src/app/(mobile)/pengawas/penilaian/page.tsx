"use client";

import { Suspense } from "react";
import PenilaianPanel from "@/app/(main)/kegiatan/[id]/PenilaianPanel";
import { Skeleton } from "@/components/umpan-balik";
import { formatTanggalKegiatan } from "@/lib/format-tanggal";
import { useDesktop } from "../../useDesktop";
import { useRingkasanPengawas } from "../../usePerluAlih";
import { DaftarProgres, TombolKembali, useKegiatanTerpilih } from "../bertingkat";

/** P7.1 — Menu Penilaian: daftar kegiatan berprogres, lalu penilaian satu kegiatan. */
export default function PenilaianPengawasPage() {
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
  const k = items?.find((x) => x.kegiatan_id === pilih.id);
  const peran = (p: string[]) => `Anda ${p.map((x) => (x === "SUPERVISI" ? "Supervisor" : "Pengawas")).join(" dan ")}`;

  if (pilih.id) {
    return (
      <div className="space-y-2">
        <TombolKembali onClick={pilih.kembali} />
        <PenilaianPanel lapangan lipatSelesai key={pilih.id} lebar={desktop === true} kegiatanId={pilih.id} judul={k ? `${k.nama_kegiatan} · ${peran(k.peran)}` : "Penilaian"} />
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <h1 className="text-lg font-semibold text-slate-900">Penilaian</h1>
      {galat && (
        <p role="alert" className="rounded-xl bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
          {galat}{" "}
          <button type="button" onClick={muat} className="font-semibold underline">
            Coba lagi
          </button>
        </p>
      )}
      {!(galat && !items) && (
        <DaftarProgres
          onBuka={pilih.buka}
          kosong="Belum ada kegiatan tempat Anda menjadi Pengawas atau Supervisi."
          baris={
            items &&
            [...items]
              .filter((x) => x.nilai.total > 0)
              .sort((a, b) => String(a.tgl_selesai ?? "9").localeCompare(String(b.tgl_selesai ?? "9")))
              .map((x) => ({
                id: x.kegiatan_id,
                nama: x.nama_kegiatan,
                hitung: x.nilai,
                satuan: x.peran.includes("SUPERVISI") ? "orang dinilai" : "petugas dinilai",
                keterangan: [peran(x.peran), x.tgl_selesai ? `selesai ${formatTanggalKegiatan(x.tgl_selesai, x.tgl_selesai)}` : ""].filter(Boolean).join(" · "),
              }))
          }
        />
      )}
    </div>
  );
}
