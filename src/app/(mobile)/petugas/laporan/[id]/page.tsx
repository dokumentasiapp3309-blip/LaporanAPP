"use client";
// P6.1c — /petugas/laporan/[id] : laporan perjalanan dinas satu kegiatan (isi di ../LaporanKegiatan.tsx).
import { useParams } from "next/navigation";
import LaporanKegiatan from "../LaporanKegiatan";

export default function LaporanKegiatanPage() {
  const { id } = useParams<{ id: string }>();
  return <LaporanKegiatan key={id} id={id} />;
}
