import { Suspense } from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { bolehKegiatanDesktop, getKegiatanHak, verifySession } from "@/lib/auth";
import { RE_UUID } from "@/lib/validators";
import MonitoringKegiatanClient from "../MonitoringKegiatanClient";
import MonitoringPilihan from "../MonitoringPilihan";

/**
 * Halaman monitoring khusus per kegiatan.
 * Server Component guard saja, dibungkus <Suspense> (TANPA `export const dynamic`).
 */
export default function KegiatanMonitoringPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<Kerangka />}>
      <Isi params={params} />
    </Suspense>
  );
}

function Kerangka() {
  return (
    <main className="mx-auto w-full max-w-[1440px] space-y-4 px-4 py-4 sm:px-6 sm:py-6 lg:px-8">
      <div className="h-4 w-56 animate-pulse rounded bg-gray-200" />
      <div className="h-24 animate-pulse rounded-lg border border-gray-200 bg-white shadow-sm" />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} className="h-20 animate-pulse rounded-lg border border-gray-200 bg-white shadow-sm" />
        ))}
      </div>
      <div className="h-64 animate-pulse rounded-lg border border-gray-200 bg-white shadow-sm" />
    </main>
  );
}

async function Isi({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  const sesi = await verifySession();
  if (!sesi) redirect("/login");
  if (sesi.mustChange) redirect("/ganti-password");

  if (!RE_UUID.test(id)) notFound();
  const hasil = await getKegiatanHak(sesi.userId, id);
  if (!hasil) notFound(); // tidak ada / tidak berhak: 404 agar keberadaan tidak bocor
  if (!(await bolehKegiatanDesktop(sesi.userId, id))) notFound(); // RL.2
  const { kegiatan } = hasil;
  const namaKegiatan = String(kegiatan.nama_kegiatan ?? "Detail Kegiatan");

  return (
    <main className="mx-auto w-full max-w-[1440px] space-y-4 px-4 py-4 sm:px-6 sm:py-6 lg:px-8">
      <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1.5 text-xs text-gray-500 sm:text-sm">
        <Link href="/kegiatan" className="hover:text-blue-700 hover:underline">
          Kegiatan
        </Link>
        <span aria-hidden="true" className="text-gray-400">
          /
        </span>
        <Link href={`/kegiatan/${id}`} className="max-w-[16rem] truncate hover:text-blue-700 hover:underline sm:max-w-xs">
          {namaKegiatan}
        </Link>
        <span aria-hidden="true" className="text-gray-400">
          /
        </span>
        <span className="font-medium text-gray-900" aria-current="page">
          Monitoring
        </span>
      </nav>

      {kegiatan.tipe_kegiatan === "LAPANGAN" && kegiatan.ada_updating === true ? (
        <MonitoringPilihan kegiatanId={id} namaKegiatan={namaKegiatan} />
      ) : (
        <MonitoringKegiatanClient kegiatanId={id} />
      )}
    </main>
  );
}
