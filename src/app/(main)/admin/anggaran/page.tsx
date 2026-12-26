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
      <main className="mx-auto max-w-6xl p-4 sm:p-6">
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          Halaman ini khusus Admin.
        </div>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-6xl p-4 sm:p-6">
      <h1 className="text-xl font-semibold text-gray-900">Tarif &amp; Anggaran</h1>
      <p className="mt-1 text-sm text-gray-500">
        Kelola master anggaran (program, kegiatan, output, komponen, akun) dan tarif transport lokal per kecamatan.
      </p>
      <div className="mt-6">
        <AnggaranClient />
      </div>
    </main>
  );
}

export default function AdminAnggaranPage() {
  return (
    <Suspense fallback={<main className="mx-auto max-w-6xl p-4 sm:p-6 text-sm text-gray-500"><Skeleton /></main>}>
      <Isi />
    </Suspense>
  );
}
