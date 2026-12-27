import { Suspense } from "react";
import { redirect } from "next/navigation";
import { verifySession } from "@/lib/auth";
import { ambilPeranTampilan, daftarPilihanTampilan } from "@/lib/tampilan";
import { adalahMitra } from "@/lib/mitra-data";
import MobileShell from "./MobileShell";

function CobaLagi() {
  return (
    <div className="mx-auto max-w-sm space-y-3 p-6 text-center">
      <p role="alert" className="text-sm text-slate-700">Data akun belum bisa dibaca. Periksa koneksi lalu coba lagi.</p>
      <a href="" className="ui-btn ui-btn-utama">Coba lagi</a>
    </div>
  );
}

/** P5.1b — Layout tampilan mobile (Aturan 16): TANPA AppShell. Pola Suspense sama dengan (main)/layout.tsx (cacheComponents). */
async function Terautentikasi({ children }: { children: React.ReactNode }) {
  const s = await verifySession();
  if (!s) redirect("/api/auth/sesi-habis");
  if (s.mustChange) redirect("/ganti-password");
  // Database gangguan: jangan dialihkan ke sesi-habis (berputar tanpa henti), tawarkan coba lagi.
  if (s.belumDiverifikasi) {
    return <CobaLagi />;
  }
  const [peran, mitra] = await Promise.all([
    ambilPeranTampilan(s.userId).catch((e) => {
      console.error("[layout mobile] peran", e);
      return undefined;
    }),
    adalahMitra(s.userId),
  ]);
  if (peran === null) redirect("/api/auth/sesi-habis");
  if (!peran) return <CobaLagi />;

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
