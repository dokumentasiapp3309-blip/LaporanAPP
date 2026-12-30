"use client";
// P6.5b — /pengawas/laporan : daftar kegiatan berprogres, lalu laporan satu kegiatan (binaan hanya lihat sejak PN.1).
import { Suspense, useState } from "react";
import LaporanKegiatan from "@/app/(mobile)/petugas/laporan/LaporanKegiatan";
import VerifikasiPanel from "@/app/(main)/kegiatan/[id]/VerifikasiPanel";
import { JudulHalaman, KeadaanGagal, TabHalaman } from "@/components/ui";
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
      <JudulHalaman judul="Laporan" />
      <TabHalaman
        aktif={tab}
        onPilih={(x) => setTab(x as "petugas" | "saya")}
        tab={[
          {
            id: "saya",
            nama: "Laporan saya",
            tambahan: jumlahRevisi > 0 && (
              <span className="rounded-full bg-red-600 px-2 py-0.5 text-xs font-bold text-white">
                {jumlahRevisi}
                <span className="sr-only"> perlu direvisi</span>
              </span>
            ),
          },
          { id: "petugas", nama: "Laporan pencacah" },
        ]}
      />
      {galat && <KeadaanGagal pesan={galat} onCobaLagi={muat} />}
      {!(galat && !items) && <DaftarProgres onBuka={pilih.buka} baris={baris} kosong={tab === "saya" ? "Tidak ada kegiatan yang memerlukan laporan Anda." : "Tidak ada laporan pencacah."} />}
    </div>
  );
}
