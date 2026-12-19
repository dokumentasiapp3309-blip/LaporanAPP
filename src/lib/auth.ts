import "server-only";
import bcrypt from "bcryptjs";
import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import { getSupabaseAdmin } from "@/lib/supabase";

/**
 * AUTH & SESI PERSISTEN (P1.2)
 * - Login dengan id_pegawai (NIP / ID Sobat) + password (bcryptjs).
 * - Cookie sesi jose (JWT HS256) HTTP-only, berlaku 90 hari sampai Logout.
 * - Isolasi akses data: checkKegiatanAccess().
 *
 * CATATAN: middleware.ts (Edge runtime) TIDAK boleh import file ini
 * (bcryptjs/supabase/server-only). Middleware memverifikasi cookie sendiri
 * memakai jose + konstanta yang sama (SESSION_COOKIE_NAME).
 */

export const SESSION_COOKIE_NAME = "app_session";
export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 90; // 90 hari
export const DEFAULT_PASSWORD = "123456";

export type RoleGlobal = "ADMIN" | "USER";
export type PeranKegiatan = "KETUA_TIM" | "OPERATOR" | "PENGAWAS" | "PETUGAS";

export interface SessionPayload {
  userId: string;
  idPegawai: string;
  nama: string;
  role: RoleGlobal;
  mustChange: boolean;
}

export interface SessionUser extends SessionPayload {}

export interface LoginResult {
  cookie: { name: string; value: string; options: CookieOptions };
  mustChange: boolean;
}

interface CookieOptions {
  httpOnly: boolean;
  secure: boolean;
  sameSite: "lax";
  path: string;
  maxAge: number;
}

function getSecretKey(): Uint8Array {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("Env SESSION_SECRET belum diisi atau kurang dari 32 karakter.");
  }
  return new TextEncoder().encode(secret);
}

function cookieOptions(maxAge: number = SESSION_MAX_AGE_SECONDS): CookieOptions {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge,
  };
}

/** Buat token JWT sesi (90 hari). */
export async function createSession(payload: SessionPayload): Promise<string> {
  return new SignJWT({ ...payload })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${SESSION_MAX_AGE_SECONDS}s`)
    .sign(getSecretKey());
}

/** Verifikasi token; null jika tidak valid / kedaluwarsa. */
export async function verifySessionToken(token: string | undefined | null): Promise<SessionPayload | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, getSecretKey(), { algorithms: ["HS256"] });
    if (typeof payload.userId !== "string" || typeof payload.idPegawai !== "string") return null;
    return {
      userId: payload.userId,
      idPegawai: payload.idPegawai,
      nama: String(payload.nama ?? ""),
      role: payload.role === "ADMIN" ? "ADMIN" : "USER",
      mustChange: payload.mustChange === true,
    };
  } catch {
    return null;
  }
}

/** Baca sesi dari cookie request saat ini (Server Component / Route Handler). */
export async function verifySession(): Promise<SessionUser | null> {
  try {
    const store = await cookies();
    const token = store.get(SESSION_COOKIE_NAME)?.value;
    return await verifySessionToken(token);
  } catch {
    return null;
  }
}

/** Pasang cookie sesi di response (Route Handler). */
export async function setSessionCookie(token: string, maxAge: number = SESSION_MAX_AGE_SECONDS): Promise<void> {
  const store = await cookies();
  store.set(SESSION_COOKIE_NAME, token, cookieOptions(maxAge));
}

export async function clearSessionCookie(): Promise<void> {
  const store = await cookies();
  store.set(SESSION_COOKIE_NAME, "", { ...cookieOptions(0), maxAge: 0 });
}

/**
 * Login: id_pegawai + password -> { cookie, mustChange }.
 * Pesan error sengaja generik agar tidak membocorkan keberadaan akun.
 */
export async function loginById(idPegawai: string, password: string): Promise<LoginResult> {
  const id = (idPegawai ?? "").trim();
  if (!id || !password) throw new Error("ID dan password wajib diisi.");

  const { data: user, error } = await getSupabaseAdmin()
    .from("users")
    .select("user_id, id_pegawai, nama_lengkap, password_hash, must_change_password, role_global, is_aktif")
    .eq("id_pegawai", id)
    .maybeSingle();

  if (error) {
    console.error("[loginById] Supabase error:", error);
    throw new Error("Gagal memeriksa akun. Coba lagi.");
  }

  const invalid = new Error("ID atau password salah.");
  if (!user || !user.is_aktif) {
    await bcrypt.compare(password, "$2a$10$invalidinvalidinvalidinvalidinvalidinvalidinvalidinvali");
    throw invalid;
  }

  const ok = await bcrypt.compare(password, user.password_hash);
  if (!ok) throw invalid;

  const mustChange = user.must_change_password === true;
  const token = await createSession({
    userId: user.user_id,
    idPegawai: user.id_pegawai,
    nama: user.nama_lengkap,
    role: user.role_global === "ADMIN" ? "ADMIN" : "USER",
    mustChange,
  });

  return {
    cookie: { name: SESSION_COOKIE_NAME, value: token, options: cookieOptions() },
    mustChange,
  };
}

/** Ganti password sendiri. Mengembalikan token sesi baru (mustChange=false). */
export async function changePassword(
  userId: string,
  passwordLama: string,
  passwordBaru: string
): Promise<{ token: string }> {
  validatePasswordBaru(passwordBaru);

  const db = getSupabaseAdmin();
  const { data: user, error } = await db
    .from("users")
    .select("user_id, id_pegawai, nama_lengkap, password_hash, role_global, is_aktif")
    .eq("user_id", userId)
    .maybeSingle();

  if (error || !user || !user.is_aktif) throw new Error("Akun tidak ditemukan.");

  const ok = await bcrypt.compare(passwordLama, user.password_hash);
  if (!ok) throw new Error("Password lama salah.");

  const hash = await bcrypt.hash(passwordBaru, 10);
  const { error: updErr } = await db
    .from("users")
    .update({ password_hash: hash, must_change_password: false, updated_at: new Date().toISOString() })
    .eq("user_id", userId);
  if (updErr) throw new Error("Gagal menyimpan password baru.");

  const token = await createSession({
    userId: user.user_id,
    idPegawai: user.id_pegawai,
    nama: user.nama_lengkap,
    role: user.role_global === "ADMIN" ? "ADMIN" : "USER",
    mustChange: false,
  });
  return { token };
}

export function validatePasswordBaru(pw: string): void {
  if (!pw || pw.length < 6) throw new Error("Password baru minimal 6 karakter.");
  if (pw === DEFAULT_PASSWORD) throw new Error("Password baru tidak boleh sama dengan password awal.");
}

/** Khusus ADMIN: reset password user ke 123456 + wajib ganti saat login berikutnya. */
export async function resetPasswordByAdmin(adminUserId: string, targetUserId: string): Promise<boolean> {
  const db = getSupabaseAdmin();
  const { data: admin } = await db
    .from("users")
    .select("role_global, is_aktif")
    .eq("user_id", adminUserId)
    .maybeSingle();
  if (!admin || !admin.is_aktif || admin.role_global !== "ADMIN") {
    throw new Error("Hanya Admin yang dapat mereset password.");
  }

  const hash = await bcrypt.hash(DEFAULT_PASSWORD, 10);
  const { data, error } = await db
    .from("users")
    .update({ password_hash: hash, must_change_password: true, updated_at: new Date().toISOString() })
    .eq("user_id", targetUserId)
    .select("user_id");
  if (error) throw new Error("Gagal mereset password.");
  return (data?.length ?? 0) > 0;
}

/**
 * Isolasi akses kegiatan.
 * - ADMIN: selalu true.
 * - Pemilik (created_by / ketua_tim_id) atau terdaftar di kegiatan_role: true.
 * - Petugas/Pengawas yang punya penugasan di kegiatan itu: true
 *   (pembatasan data per baris petugas/binaan dilakukan di handler masing-masing modul).
 * - Selain itu: false.
 */
export async function checkKegiatanAccess(userId: string, kegiatanId: string): Promise<boolean> {
  const db = getSupabaseAdmin();

  const { data: user } = await db
    .from("users")
    .select("role_global, is_aktif")
    .eq("user_id", userId)
    .maybeSingle();
  if (!user || !user.is_aktif) return false;
  if (user.role_global === "ADMIN") return true;

  const { data: kg } = await db
    .from("kegiatan")
    .select("kegiatan_id, created_by, ketua_tim_id")
    .eq("kegiatan_id", kegiatanId)
    .maybeSingle();
  if (!kg) return false;
  if (kg.created_by === userId || kg.ketua_tim_id === userId) return true;

  const { data: role } = await db
    .from("kegiatan_role")
    .select("id")
    .eq("kegiatan_id", kegiatanId)
    .eq("user_id", userId)
    .limit(1);
  if (role && role.length > 0) return true;

  const { data: tugas } = await db
    .from("penugasan_petugas")
    .select("tugas_id")
    .eq("kegiatan_id", kegiatanId)
    .or(`user_id.eq.${userId},pengawas_id.eq.${userId}`)
    .limit(1);
  return !!tugas && tugas.length > 0;
}

/** Helper untuk Route Handler: wajib login & sudah ganti password. */
export async function requireSession(): Promise<SessionUser> {
  const s = await verifySession();
  if (!s) throw new Error("UNAUTHORIZED");
  if (s.mustChange) throw new Error("MUST_CHANGE_PASSWORD");
  return s;
}

/**
 * Helper untuk Route Handler khusus ADMIN (P2.1): wajib login, sudah ganti
 * password, dan role ADMIN yang diverifikasi ulang ke DB (bukan hanya dari
 * cookie), sehingga admin yang dinonaktifkan/diturunkan langsung kehilangan akses.
 * Melempar "UNAUTHORIZED" | "MUST_CHANGE_PASSWORD" | "FORBIDDEN".
 */
export async function requireAdmin(): Promise<SessionUser> {
  const s = await requireSession();
  const { data: user } = await getSupabaseAdmin()
    .from("users")
    .select("role_global, is_aktif")
    .eq("user_id", s.userId)
    .maybeSingle();
  if (!user || !user.is_aktif || user.role_global !== "ADMIN") throw new Error("FORBIDDEN");
  return s;
}