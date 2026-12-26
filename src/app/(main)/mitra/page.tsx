import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { verifySession } from "@/lib/auth";
import { getSupabaseAdmin } from "@/lib/supabase";
import { bolehCariMitra } from "@/lib/mitra-data";
import MitraClient from "./MitraClient";

async function Isi() {
  const s = await verifySession();
  if (!s) redirect("/api/auth/sesi-habis");
  if (s.mustChange) redirect("/ganti-password");
  // Peran diambil dari DB, bukan cookie, agar pencabutan hak langsung berlaku.
  const { data, error } = await getSupabaseAdmin()
    .from("users")
    .select("role_global, status_pegawai, is_aktif")
    .eq("user_id", s.userId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  const role = String(data?.role_global);
  if (!data?.is_aktif || !bolehCariMitra({ userId: s.userId, role, status_pegawai: String(data.status_pegawai) })) notFound();
  return <MitraClient admin={role === "ADMIN"} />;
}

export default function MitraPage() {
  return (
    <Suspense fallback={<main className="p-6 text-sm text-gray-500">Memuat daftar mitra...</main>}>
      <Isi />
    </Suspense>
  );
}
