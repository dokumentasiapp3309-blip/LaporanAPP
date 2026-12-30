import { Skeleton } from "@/components/umpan-balik";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { verifySession } from "@/lib/auth";
import IndikatorClient from "./IndikatorClient";

// Tanpa `export const dynamic` (cacheComponents): data dinamis dibungkus <Suspense>.
async function Isi() {
  const s = await verifySession();
  if (!s) redirect("/api/auth/sesi-habis");
  if (s.mustChange) redirect("/ganti-password");
  if (s.role !== "ADMIN") {
    return (
      <main className="mx-auto max-w-[90rem] p-4 sm:p-6">
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          Halaman ini khusus Admin.
        </div>
      </main>
    );
  }
  return <IndikatorClient />;
}

export default function AdminIndikatorPage() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto max-w-[90rem] p-4 sm:p-6">
          <Skeleton />
        </main>
      }
    >
      <Isi />
    </Suspense>
  );
}
