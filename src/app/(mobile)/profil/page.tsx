import { Skeleton } from "@/components/umpan-balik";
import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { verifySession } from "@/lib/auth";
import { adalahMitra, ambilProfil } from "@/lib/mitra-data";
import ProfilForm from "./ProfilForm";

/** MT.2a — "Profil Saya": hanya Mitra, selalu milik sesi sendiri. */
async function Isi() {
  const s = await verifySession();
  if (!s) redirect("/api/auth/sesi-habis");
  if (s.mustChange) redirect("/ganti-password");
  if (!(await adalahMitra(s.userId))) notFound();
  return <ProfilForm awal={await ambilProfil(s.userId)} />;
}

export default function HalamanProfil() {
  return (
    <Suspense fallback={<Skeleton baris={5} />}>
      <Isi />
    </Suspense>
  );
}
