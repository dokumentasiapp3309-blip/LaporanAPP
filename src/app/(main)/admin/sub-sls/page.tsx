import { Skeleton } from "@/components/umpan-balik";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import SubSlsClient from "./SubSlsClient";

/**
 * Halaman dibungkus <Suspense> agar akses cookie (requireAdmin) aman
 * baik dengan maupun tanpa `cacheComponents: true` di next.config. Tanpa `export const dynamic`.
 */
export default function AdminSubSlsPage() {
  return (
    <Suspense fallback={<main className="mx-auto max-w-[90rem] p-4 text-sm text-slate-500 sm:p-6"><Skeleton /></main>}>
      <Isi />
    </Suspense>
  );
}

async function Isi() {
  let ok = false;
  let kode: string | null = null;
  try {
    await requireAdmin();
    ok = true;
  } catch (e) {
    kode = e instanceof Error ? e.message : "ERROR";
  }

  if (kode === "UNAUTHORIZED") redirect("/api/auth/sesi-habis");
  if (kode === "MUST_CHANGE_PASSWORD") redirect("/ganti-password");

  if (!ok) {
    return (
      <main className="mx-auto max-w-2xl p-6">
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {kode === "FORBIDDEN"
            ? "Halaman ini khusus Admin."
            : "Terjadi kesalahan saat memeriksa akses. Coba muat ulang halaman."}
        </div>
      </main>
    );
  }

  return <SubSlsClient />;
}
