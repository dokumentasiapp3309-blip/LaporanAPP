import { Suspense } from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { bolehKegiatanDesktop, getKegiatanHak, verifySession } from "@/lib/auth";
import { RE_UUID } from "@/lib/validators";
import GaleriClient from "./GaleriClient";

/** 16.5 — Galeri foto lapangan (pengelola & Viewer). */

const PERAN_PENGELOLA = ["Admin", "Ketua Tim", "Pembuat", "Operator"];

export default function GaleriPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<main className="mx-auto max-w-6xl p-4 sm:p-6"><div className="h-64 animate-pulse rounded-lg border border-gray-200 bg-white" /></main>}>
      <Isi params={params} />
    </Suspense>
  );
}

async function Isi({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const sesi = await verifySession();
  if (!sesi) redirect("/api/auth/sesi-habis");
  if (sesi.mustChange) redirect("/ganti-password");
  if (!RE_UUID.test(id)) notFound();
  const hasil = await getKegiatanHak(sesi.userId, id);
  if (!hasil || !(await bolehKegiatanDesktop(sesi.userId, id))) notFound();
  const boleh = hasil.isAdmin || hasil.isViewer || hasil.hak.peranSaya.some((p) => PERAN_PENGELOLA.includes(p));
  if (!boleh || hasil.kegiatan.tipe_kegiatan !== "LAPANGAN") notFound();

  return (
    <main className="mx-auto max-w-6xl p-4 sm:p-6">
      <Link href={`/kegiatan/${id}?tahap=3`} className="text-sm text-blue-700 hover:underline">
        ← Kembali ke kegiatan
      </Link>
      <h1 className="mt-2 text-lg font-semibold text-gray-900">Galeri Lapangan</h1>
      <p className="text-sm text-gray-500">{String(hasil.kegiatan.nama_kegiatan ?? "")}</p>
      <GaleriClient kegiatanId={id} namaKegiatan={String(hasil.kegiatan.nama_kegiatan ?? "")} />
    </main>
  );
}
