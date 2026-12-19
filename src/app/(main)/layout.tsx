import { redirect } from "next/navigation";
import { verifySession } from "@/lib/auth";
import AppShell from "./AppShell";

export default async function MainLayout({ children }: { children: React.ReactNode }) {
  const s = await verifySession();
  if (!s) redirect("/login");
  if (s.mustChange) redirect("/ganti-password");

  return (
    <AppShell nama={s.nama} idPegawai={s.idPegawai} isAdmin={s.role === "ADMIN"}>
      {children}
    </AppShell>
  );
}
