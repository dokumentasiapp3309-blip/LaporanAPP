import { Suspense } from "react";
import { redirect } from "next/navigation";
import { verifySession } from "@/lib/auth";
import { ambilPeranTampilan, daftarPilihanTampilan, punyaPenugasanAktif } from "@/lib/tampilan";
import { adalahMitra, bolehMenuCariMitra } from "@/lib/mitra-data";
import AppShell from "./AppShell";

async function AuthenticatedShell({ children }: { children: React.ReactNode }) {
  const s = await verifySession();
  if (!s) redirect("/api/auth/sesi-habis");
  if (s.mustChange) redirect("/ganti-password");
  // RL.2: tanpa hak desktop -> langsung ke mobile. peran null (akun nonaktif) tidak dialihkan agar tidak berputar.
  // Galat database: peran dianggap belum diketahui (tidak dialihkan); hak tetap dijaga API.
  const [peran, cariMitra, mitra] = await Promise.all([
    ambilPeranTampilan(s.userId).catch((e) => {
      console.error("[layout desktop] peran", e);
      return null;
    }),
    bolehMenuCariMitra(s.userId),
    adalahMitra(s.userId).catch(() => true), // ragu = sembunyikan menu Persediaan
  ]);
  if (peran && !peran.pengelola && !peran.viewer) {
    const tanpaTugas = !mitra && !(await punyaPenugasanAktif(s.userId).catch(() => true));
    redirect(tanpaTugas ? "/persediaan" : !peran.petugas && peran.pengawas ? "/pengawas" : "/petugas");
  }

  return (
    <AppShell nama={s.nama} idPegawai={s.idPegawai} isAdmin={s.role === "ADMIN"} cariMitra={cariMitra} asn={!mitra} rekap={s.role === "ADMIN" || s.role === "VIEWER"} pilihan={peran ? daftarPilihanTampilan(peran) : []}>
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