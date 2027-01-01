import "server-only";
import { bolehDesktop, getAkunAktif } from "@/lib/auth";
import { adalahMitra } from "@/lib/mitra-data";
import { getSupabaseAdmin } from "@/lib/supabase";
import { RE_UUID } from "@/lib/validators";

/**
 * P5.1b — Pilihan tampilan (Aturan 16). Hanya server.
 * Cookie `app_tampilan` ("petugas" | "pengawas" | "lengkap") TIDAK sensitif: hanya menentukan halaman awal
 * (proxy.ts mengalihkan "/" & "/dashboard" ke /petugas). Hak akses tetap dijaga API.
 * Nama cookie HARUS sama dengan TAMPILAN_COOKIE di proxy.ts.
 */
export const TAMPILAN_COOKIE = "app_tampilan";
export const TAMPILAN_MAX_AGE = 60 * 60 * 24 * 90;
export type Tampilan = "petugas" | "pengawas" | "lengkap";

export function tampilanValid(v: unknown): Tampilan | null {
  return v === "petugas" || v === "pengawas" || v === "lengkap" ? v : null;
}

/**
 * P5.3c (Aturan 19c): daftar tampilan yang boleh dipilih pengguna. Viewer hanya "lengkap" (Aturan 18).
 * Pendataan = punya penugasan PENDATAAN; Pengawasan = Pengawas/Supervisi; Dashboard lengkap = pengelola. RL.2: "lengkap" hanya bila berhak desktop; tanpa peran apa pun -> "petugas".
 */
export function daftarPilihanTampilan(p: { pengelola: boolean; petugas: boolean; pengawas?: boolean; viewer?: boolean }): Tampilan[] {
  if (p.viewer) return ["lengkap"];
  const d: Tampilan[] = [];
  if (p.petugas) d.push("petugas");
  if (p.pengawas) d.push("pengawas");
  if (p.pengelola) d.push("lengkap");
  return d.length > 0 ? d : ["petugas"];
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

/** Tampilan Pencacah hanya untuk penugasan berstatus PENDATAAN; status lain punya tampilannya sendiri. */
export async function punyaTugasPetugas(userId: string): Promise<boolean> {
  if (!RE_UUID.test(userId)) return false;
  const { data, error } = await getSupabaseAdmin()
    .from("penugasan_petugas")
    .select("tugas_id")
    .eq("user_id", userId)
    .eq("status_tugas", "PENDATAAN")
    .limit(1);
  if (error) throw new Error(error.message); // galat database bukan berarti tidak punya tugas
  return (data?.length ?? 0) > 0;
}

/** Pengawas = penugasan dengan pengawas_id = user atau miliknya berstatus PENGAWASAN; Supervisi = miliknya berstatus SUPERVISI. */
export async function punyaTugasPengawas(userId: string): Promise<boolean> {
  if (!RE_UUID.test(userId)) return false;
  const db = getSupabaseAdmin();
  const [a, b] = await Promise.all([
    db.from("penugasan_petugas").select("tugas_id").eq("pengawas_id", userId).limit(1),
    db.from("penugasan_petugas").select("tugas_id").eq("user_id", userId).in("status_tugas", ["SUPERVISI", "PENGAWASAN"]).limit(1),
  ]);
  if (a.error) throw new Error(a.error.message);
  if (b.error) throw new Error(b.error.message);
  return (a.data?.length ?? 0) > 0 || (b.data?.length ?? 0) > 0;
}

/** RL.2: `pengelola` = berhak tampilan desktop (lihat bolehDesktop). null bila akun tidak aktif. */
export async function ambilPeranTampilan(userId: string): Promise<PeranTampilan | null> {
  if (!RE_UUID.test(userId)) return null;
  const akun = await getAkunAktif(userId);
  if (!akun) return null;
  if (akun.isViewer) return { pengelola: false, petugas: false, pengawas: false, viewer: true };
  const [petugas, pengawas, pengelola] = await Promise.all([
    punyaTugasPetugas(userId),
    punyaTugasPengawas(userId),
    akun.isAdmin ? true : bolehDesktop(userId),
  ]);
  return { pengelola, petugas, pengawas };
}

/** Persediaan P2: ada penugasan (sebagai petugas atau pengawas) pada kegiatan berstatus AKTIF. */
export async function punyaPenugasanAktif(userId: string): Promise<boolean> {
  if (!RE_UUID.test(userId)) return false;
  const { data, error } = await getSupabaseAdmin()
    .from("penugasan_petugas")
    .select("tugas_id, kegiatan!inner(status_kegiatan)")
    .eq("kegiatan.status_kegiatan", "AKTIF")
    .or(`user_id.eq.${userId},pengawas_id.eq.${userId}`)
    .limit(1);
  if (error) throw new Error(error.message);
  return (data?.length ?? 0) > 0;
}

async function pengelolaDitunjuk(userId: string): Promise<boolean> {
  const { data, error } = await getSupabaseAdmin().from("pengelola_persediaan").select("user_id").eq("user_id", userId).maybeSingle();
  if (error) throw new Error(error.message);
  return !!data;
}

export interface TujuanAwal {
  tujuan: string;
  /** true = langsung ke tujuan, tanpa pemilih /tampilan. */
  langsung: boolean;
  /** true = cookie tampilan harus diset "lengkap" agar proxy tidak membelokkan /dashboard. */
  lengkap?: boolean;
}

/**
 * Halaman awal saat login dan buka "/". Bukan hak akses.
 * `pandu` = tombol "Ke PANDU": tidak pernah kembali ke /persediaan.
 */
export async function tujuanAwal(userId: string, cookie: Tampilan | null, pandu = false): Promise<TujuanAwal> {
  const akun = await getAkunAktif(userId);
  const lama = akun?.isViewer ? "/dashboard" : cookie === "petugas" ? "/petugas" : cookie === "pengawas" ? "/pengawas" : "/dashboard";
  if (!akun || (await adalahMitra(userId))) return { tujuan: lama, langsung: false };
  // Pengelola persediaan yang ditunjuk selalu ke Antrean persediaan, kecuali lewat "Ke PANDU".
  if (!pandu && (await pengelolaDitunjuk(userId))) return { tujuan: "/persediaan/antrean", langsung: true };
  if (await punyaPenugasanAktif(userId)) return { tujuan: lama, langsung: false };
  if (akun.isViewer) return { tujuan: "/dashboard", langsung: true };
  if (akun.isAdmin || (await bolehDesktop(userId))) return { tujuan: "/dashboard", langsung: true, lengkap: true };
  if (!pandu) return { tujuan: "/persediaan", langsung: true };
  const [petugas, pengawas] = await Promise.all([punyaTugasPetugas(userId), punyaTugasPengawas(userId)]);
  return { tujuan: pengawas && (cookie === "pengawas" || !petugas) ? "/pengawas" : "/petugas", langsung: true };
}
