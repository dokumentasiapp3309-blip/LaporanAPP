import "server-only";
import { getAkunAktif } from "@/lib/auth";
import { getSupabaseAdmin } from "@/lib/supabase";
import { RE_UUID } from "@/lib/validators";

/**
 * P5.1b — Pilihan tampilan (Aturan 16). Hanya server.
 * Cookie `app_tampilan` ("petugas" | "pengawas" | "lengkap") TIDAK sensitif: hanya menentukan halaman awal
 * (middleware mengalihkan "/" & "/dashboard" ke /petugas). Hak akses tetap dijaga API.
 * Nama cookie HARUS sama dengan TAMPILAN_COOKIE di middleware.ts.
 */
export const TAMPILAN_COOKIE = "app_tampilan";
export const TAMPILAN_MAX_AGE = 60 * 60 * 24 * 90;
export type Tampilan = "petugas" | "pengawas" | "lengkap";

export function tampilanValid(v: unknown): Tampilan | null {
  return v === "petugas" || v === "pengawas" || v === "lengkap" ? v : null;
}

/**
 * P5.3c (Aturan 19c): daftar tampilan yang boleh dipilih pengguna. Viewer hanya "lengkap" (Aturan 18).
 * Pendataan = punya penugasan petugas; Pengawasan = Pengawas/Supervisi; Dashboard lengkap = pengelola. Tanpa peran apa pun -> "lengkap".
 */
export function daftarPilihanTampilan(p: { pengelola: boolean; petugas: boolean; pengawas?: boolean; viewer?: boolean }): Tampilan[] {
  if (p.viewer) return ["lengkap"];
  const d: Tampilan[] = [];
  if (p.petugas) d.push("petugas");
  if (p.pengawas) d.push("pengawas");
  if (p.pengelola) d.push("lengkap");
  return d.length > 0 ? d : ["lengkap"];
}

/** Tampilan otomatis. Bila pilihan lebih dari satu, pemanggil memakai halaman pemilih (/tampilan); nilai ini hanya cadangan. */
export function pilihTampilanDefault(p: { pengelola: boolean; petugas: boolean; pengawas?: boolean; viewer?: boolean }): Tampilan {
  const d = daftarPilihanTampilan(p);
  return d.length > 1 && p.pengelola ? "lengkap" : d[0];
}

export interface PeranTampilan {
  pengelola: boolean;
  petugas: boolean;
  /** P5.3c: Pengawas (penugasan.pengawas_id = saya) atau Supervisi (status_tugas SUPERVISI). */
  pengawas?: boolean;
  /** P5.3b: role_global = VIEWER (hanya dashboard lengkap, tidak pernah /petugas). */
  viewer?: boolean;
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

/** P5.3c: Pengawas = ada penugasan dengan pengawas_id = user; Supervisi = penugasan user berstatus SUPERVISI. */
export async function punyaTugasPengawas(userId: string): Promise<boolean> {
  if (!RE_UUID.test(userId)) return false;
  try {
    const db = getSupabaseAdmin();
    const [a, b] = await Promise.all([
      db.from("penugasan_petugas").select("tugas_id").eq("pengawas_id", userId).limit(1),
      db.from("penugasan_petugas").select("tugas_id").eq("user_id", userId).eq("status_tugas", "SUPERVISI").limit(1),
    ]);
    if (a.error) throw new Error(a.error.message);
    if (b.error) throw new Error(b.error.message);
    return (a.data?.length ?? 0) > 0 || (b.data?.length ?? 0) > 0;
  } catch (e) {
    console.error("[punyaTugasPengawas]", e);
    return false;
  }
}

/** Pengelola = Admin, atau pembuat / Ketua Tim / Operator di minimal satu kegiatan. null bila akun tidak aktif. */
export async function ambilPeranTampilan(userId: string): Promise<PeranTampilan | null> {
  if (!RE_UUID.test(userId)) return null;
  const akun = await getAkunAktif(userId);
  if (!akun) return null;
  if (akun.isViewer) return { pengelola: false, petugas: false, pengawas: false, viewer: true };
  const [petugas, pengawas] = await Promise.all([punyaTugasPetugas(userId), punyaTugasPengawas(userId)]);
  if (akun.isAdmin) return { pengelola: true, petugas, pengawas };
  try {
    const db = getSupabaseAdmin();
    const [a, b] = await Promise.all([
      db.from("kegiatan").select("kegiatan_id").or(`created_by.eq.${userId},ketua_tim_id.eq.${userId}`).limit(1),
      db.from("kegiatan_role").select("id").eq("user_id", userId).in("peran", ["KETUA_TIM", "OPERATOR"]).limit(1),
    ]);
    if (a.error) throw new Error(a.error.message);
    if (b.error) throw new Error(b.error.message);
    return { pengelola: (a.data?.length ?? 0) > 0 || (b.data?.length ?? 0) > 0, petugas, pengawas };
  } catch (e) {
    console.error("[ambilPeranTampilan]", e);
    return { pengelola: false, petugas, pengawas };
  }
}
