import { Suspense } from "react";
import { redirect } from "next/navigation";
import { verifySession } from "@/lib/auth";
import { punyaTugasPetugas } from "@/lib/tampilan";
import AppShell from "./AppShell";

async function AuthenticatedShell({ children }: { children: React.ReactNode }) {
  const s = await verifySession();
  if (!s) redirect("/login");
  if (s.mustChange) redirect("/ganti-password");
  const adaTugasPetugas = await punyaTugasPetugas(s.userId);

  return (
    <AppShell nama={s.nama} idPegawai={s.idPegawai} isAdmin={s.role === "ADMIN"} adaTugasPetugas={adaTugasPetugas}>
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