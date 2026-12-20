import "server-only";
import { getAkunAktif } from "@/lib/auth";
import { getSupabaseAdmin } from "@/lib/supabase";
import { RE_UUID } from "@/lib/validators";

/**
 * P5.1b — Pilihan tampilan (Aturan 16). Hanya server.
 * Cookie `app_tampilan` ("petugas" | "lengkap") TIDAK sensitif: hanya menentukan halaman awal
 * (middleware mengalihkan "/" & "/dashboard" ke /petugas). Hak akses tetap dijaga API.
 * Nama cookie HARUS sama dengan TAMPILAN_COOKIE di middleware.ts.
 */
export const TAMPILAN_COOKIE = "app_tampilan";
export const TAMPILAN_MAX_AGE = 60 * 60 * 24 * 90;
export type Tampilan = "petugas" | "lengkap";

export function tampilanValid(v: unknown): Tampilan | null {
  return v === "petugas" || v === "lengkap" ? v : null;
}

/** Non-pengelola yang punya penugasan petugas -> mobile; selain itu tampilan lengkap. */
export function pilihTampilanDefault(p: { pengelola: boolean; petugas: boolean }): Tampilan {
  return !p.pengelola && p.petugas ? "petugas" : "lengkap";
}

export interface PeranTampilan {
  pengelola: boolean;
  petugas: boolean;
}

/** Penugasan petugas = baris penugasan_petugas milik user dengan status_tugas selain SUPERVISI (Aturan 17). */
export async function punyaTugasPetugas(userId: string): Promise<boolean> {
  if (!RE_UUID.test(userId)) return false;
  try {
    const { data, error } = await getSupabaseAdmin()
      .from("penugasan_petugas")
      .select("tugas_id")
      .eq("user_id", userId)
      .neq("status_tugas", "SUPERVISI")
      .limit(1);
    if (error) throw new Error(error.message);
    return (data?.length ?? 0) > 0;
  } catch (e) {
    console.error("[punyaTugasPetugas]", e);
    return false;
  }
}

/** Pengelola = Admin, atau pembuat / Ketua Tim / Operator di minimal satu kegiatan. null bila akun tidak aktif. */
export async function ambilPeranTampilan(userId: string): Promise<PeranTampilan | null> {
  if (!RE_UUID.test(userId)) return null;
  const akun = await getAkunAktif(userId);
  if (!akun) return null;
  const petugas = await punyaTugasPetugas(userId);
  if (akun.isAdmin) return { pengelola: true, petugas };
  try {
    const db = getSupabaseAdmin();
    const [a, b] = await Promise.all([
      db.from("kegiatan").select("kegiatan_id").or(`created_by.eq.${userId},ketua_tim_id.eq.${userId}`).limit(1),
      db.from("kegiatan_role").select("id").eq("user_id", userId).in("peran", ["KETUA_TIM", "OPERATOR"]).limit(1),
    ]);
    if (a.error) throw new Error(a.error.message);
    if (b.error) throw new Error(b.error.message);
    return { pengelola: (a.data?.length ?? 0) > 0 || (b.data?.length ?? 0) > 0, petugas };
  } catch (e) {
    console.error("[ambilPeranTampilan]", e);
    return { pengelola: false, petugas };
  }
}
