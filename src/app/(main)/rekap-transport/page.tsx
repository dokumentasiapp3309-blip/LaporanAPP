import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getAkunAktif, requireSession } from "@/lib/auth";
import { idPengguna } from "@/lib/supabase-util";
import { Skeleton } from "@/components/umpan-balik";
import RekapTransportClient from "./RekapTransportClient";

async function Isi() {
  let userId: string | null = null;
  let kode = "";
  try {
    userId = idPengguna(await requireSession());
  } catch (e) {
    kode = e instanceof Error ? e.message : "ERROR";
  }
  if (kode === "UNAUTHORIZED") redirect("/api/auth/sesi-habis");
  if (kode === "MUST_CHANGE_PASSWORD") redirect("/ganti-password");

  const akun = userId ? await getAkunAktif(userId) : null;
  if (!akun || (!akun.isAdmin && !akun.isViewer)) {
    return (
      <main className="mx-auto max-w-2xl p-6">
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">Halaman ini khusus Admin dan Viewer.</div>
      </main>
    );
  }
  return <RekapTransportClient />;
}

export default function RekapTransportPage() {
  return (
    <Suspense fallback={<main className="mx-auto max-w-[90rem] p-6"><Skeleton baris={6} /></main>}>
      <Isi />
    </Suspense>
  );
}
