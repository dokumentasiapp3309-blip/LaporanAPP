import { getAkunAktif, requireSession } from "@/lib/auth";
import { getSupabaseAdmin } from "@/lib/supabase";
import { idPengguna } from "@/lib/supabase-util";

export interface AksesPersediaan {
  userId: string;
  nama: string;
  pengelola: boolean; // ditunjuk, atau Admin
  isAdmin: boolean;
}

/** null = tidak berhak (akun nonaktif atau Mitra). Melempar bila sesi tidak sah. */
export async function aksesPersediaan(): Promise<AksesPersediaan | null> {
  const userId = idPengguna(await requireSession());
  if (!userId) return null;
  const akun = await getAkunAktif(userId);
  if (!akun) return null;
  const sb = getSupabaseAdmin();
  const [u, p] = await Promise.all([
    sb.from("users").select("nama_lengkap, status_pegawai").eq("user_id", userId).maybeSingle(),
    sb.from("pengelola_persediaan").select("user_id").eq("user_id", userId).maybeSingle(),
  ]);
  if (u.error || p.error) throw new Error((u.error ?? p.error)?.message);
  if (!u.data || u.data.status_pegawai === "MITRA") return null;
  return { userId, nama: String(u.data.nama_lengkap ?? ""), pengelola: akun.isAdmin || !!p.data, isAdmin: !!akun.isAdmin };
}
