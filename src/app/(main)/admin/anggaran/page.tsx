import { JudulHalaman } from "@/components/ui";
import { Skeleton } from "@/components/umpan-balik";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { requireAdmin, verifySession } from "@/lib/auth";
import AnggaranClient from "./AnggaranClient";

/**
 * P2.4 — Halaman Admin: Tarif & Anggaran.
 * Server Component dibungkus <Suspense> (cacheComponents aktif): tanpa `export const dynamic`.
 */

async function Isi() {
  const s = await verifySession();
  if (!s) redirect("/api/auth/sesi-habis");
  if (s.mustChange) redirect("/ganti-password");

  try {
    await requireAdmin();
  } catch {
    return (
      <main className="mx-auto max-w-[90rem] p-4 sm:p-6">
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          Halaman ini khusus Admin.
        </div>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-[90rem] space-y-4 p-4 sm:p-6">
      <JudulHalaman
        judul="Tarif & Anggaran"
        keterangan="Kelola master anggaran (program, kegiatan, output, komponen, akun) dan tarif transport lokal per kecamatan."
      />
      <AnggaranClient />
    </main>
  );
}

export default function AdminAnggaranPage() {
  return (
    <Suspense fallback={<main className="mx-auto max-w-[90rem] p-4 text-sm text-slate-500 sm:p-6"><Skeleton /></main>}>
      <Isi />
    </Suspense>
  );
}
