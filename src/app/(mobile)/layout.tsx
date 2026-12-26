import { Suspense } from "react";
import { redirect } from "next/navigation";
import { verifySession } from "@/lib/auth";
import { ambilPeranTampilan, daftarPilihanTampilan } from "@/lib/tampilan";
import { adalahMitra } from "@/lib/mitra-data";
import MobileShell from "./MobileShell";

/** P5.1b — Layout tampilan mobile (Aturan 16): TANPA AppShell. Pola Suspense sama dengan (main)/layout.tsx (cacheComponents). */
async function Terautentikasi({ children }: { children: React.ReactNode }) {
  const s = await verifySession();
  if (!s) redirect("/api/auth/sesi-habis");
  if (s.mustChange) redirect("/ganti-password");
  const peran = await ambilPeranTampilan(s.userId);
  if (!peran) redirect("/api/auth/sesi-habis");
  const mitra = await adalahMitra(s.userId);

  return (
    <MobileShell nama={s.nama} idPegawai={s.idPegawai} pilihan={daftarPilihanTampilan(peran)} mitra={mitra}>
      {children}
    </MobileShell>
  );
}

export default function MobileLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<div className="min-h-screen bg-slate-50" />}>
      <Terautentikasi>{children}</Terautentikasi>
    </Suspense>
  );
}
