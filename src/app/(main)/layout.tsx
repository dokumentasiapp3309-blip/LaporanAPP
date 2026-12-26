import { Suspense } from "react";
import { redirect } from "next/navigation";
import { verifySession } from "@/lib/auth";
import { ambilPeranTampilan } from "@/lib/tampilan";
import { bolehMenuCariMitra } from "@/lib/mitra-data";
import AppShell from "./AppShell";

async function AuthenticatedShell({ children }: { children: React.ReactNode }) {
  const s = await verifySession();
  if (!s) redirect("/api/auth/sesi-habis");
  if (s.mustChange) redirect("/ganti-password");
  // RL.2: tanpa hak desktop -> langsung ke mobile. peran null (akun nonaktif) tidak dialihkan agar tidak berputar.
  const peran = await ambilPeranTampilan(s.userId);
  if (peran && !peran.pengelola && !peran.viewer) {
    redirect(!peran.petugas && peran.pengawas ? "/pengawas" : "/petugas");
  }
  const adaTugasPetugas = peran?.petugas ?? false;

  const cariMitra = await bolehMenuCariMitra(s.userId);

  return (
    <AppShell nama={s.nama} idPegawai={s.idPegawai} isAdmin={s.role === "ADMIN"} cariMitra={cariMitra} adaTugasPetugas={adaTugasPetugas}>
      {children}
    </AppShell>
  );
}

export default function MainLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<div className="min-h-screen bg-slate-50" />}>
      <AuthenticatedShell>{children}</AuthenticatedShell>
    </Suspense>
  );
}