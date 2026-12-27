import "server-only";
import bcrypt from "bcryptjs";
import { SignJWT, jwtVerify } from "jose";
import { cookies, headers } from "next/headers";
import { cache } from "react";
import { getSupabaseAdmin } from "@/lib/supabase";
import { catatAudit } from "@/lib/audit";
import { ambilSemua } from "@/lib/supabase-util";

/**
 * AUTH & SESI PERSISTEN (P1.2)
 * - Login dengan id_pegawai (NIP / ID Sobat) + password (bcryptjs).
 * - Cookie sesi jose (JWT HS256) HTTP-only, berlaku 90 hari sampai Logout.
 * - Isolasi akses data per kegiatan: getKegiatanHak().
 *
 * CATATAN: proxy.ts TIDAK mengimpor file ini
 * (bcryptjs/supabase/server-only). Proxy memverifikasi cookie sendiri
 * memakai jose + konstanta yang sama (SESSION_COOKIE_NAME).
 */

export const SESSION_COOKIE_NAME = "app_session";
export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 90; // 90 hari
export const DEFAULT_PASSWORD = "123456";

/** Hash bcrypt asli (60 karakter) dari teks acak: akun tak dikenal dibandingkan selama akun asli. */
const HASH_TIRUAN = "$2b$10$jU/dOTGebDFY.XL494wH0OIhvQRKYYKaKp7N16Jl/fOW7Epyw8krS";

export type RoleGlobal = "ADMIN" | "KETUA_TIM" | "USER" | "VIEWER";

/** P5.3b: nilai role_global tak dikenal dianggap USER (paling rendah hak). */
export function normalisasiRole(v: unknown): RoleGlobal {
  return v === "ADMIN" || v === "KETUA_TIM" || v === "VIEWER" ? v : "USER";
}

export interface SessionPayload {
  userId: string;
  idPegawai: string;
  nama: string;
  role: RoleGlobal;
  mustChange: boolean;
  /** B3: versi sesi; token lama tanpa isian dianggap 0. */
  sv?: number;
}

export interface SessionUser extends SessionPayload {
  /** true bila database gagal dibaca: sesi hanya boleh dipakai membaca. */
  belumDiverifikasi?: boolean;
}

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
      role: normalisasiRole(payload.role),
      mustChange: payload.mustChange === true,
      sv: Number(payload.sv ?? 0),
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
    const s = await verifySessionToken(token);
    if (!s) return null;
    // B3: sesi dicabut bila password diganti/direset atau akun dinonaktifkan.
    const { data, error } = await bacaAkun(s.userId);
    if (error) {
      // Jangan logout semua orang saat database gangguan, tetapi tolak tulis & admin (requireSession/requireAdmin).
      console.error("[verifySession] gagal memeriksa versi sesi:", error);
      return { ...s, belumDiverifikasi: true };
    }
    if (!data || !data.is_aktif || Number(data.sesi_versi) !== s.sv) return null;
    // Peran dari database, bukan cookie, sehingga pemanggil tidak perlu membaca users lagi.
    return { ...s, role: normalisasiRole(data.role_global) };
  } catch {
    return null;
  }
}

export class LoginTerkunci extends Error {
  constructor(menit: number) {
    super(`Terlalu banyak percobaan. Coba lagi dalam ${menit} menit.`);
  }
}

/**
 * Login: id_pegawai + password -> { cookie, mustChange }.
 * Pesan error sengaja generik agar tidak membocorkan keberadaan akun.
 */
export async function loginById(idPegawai: string, password: string, ip = "-"): Promise<LoginResult> {
  const id = (idPegawai ?? "").trim();
  if (!id || !password) throw new Error("ID dan password wajib diisi.");

  // Batas per IP (p8-16): mencegah satu komputer mencoba password awal ke banyak ID.
  const ipBatas = ip !== "-" ? ip.slice(0, 64) : null;
  if (ipBatas) {
    const { data: tungguIp, error: eIp } = await getSupabaseAdmin().rpc("login_coba_ip", { p_ip: ipBatas });
    if (eIp) {
      console.error("[loginById] login_coba_ip:", eIp);
      throw new Error("Gagal memeriksa akun. Coba lagi.");
    }
    if (Number(tungguIp) < 0) throw new Error("Jaringan ini diblokir. Hubungi Admin.");
    if (Number(tungguIp) > 0) throw new LoginTerkunci(Math.ceil(Number(tungguIp) / 60));
  }

  // B3: jatah dipakai SEBELUM password diperiksa (atomik, tidak bisa dibalap permintaan paralel).
  const kunci = `${id.slice(0, 64).toLowerCase()}|${ip.slice(0, 64)}`;
  const { data: tunggu, error: eBatas } = await getSupabaseAdmin().rpc("login_coba", { p_kunci: kunci });
  if (eBatas) {
    console.error("[loginById] login_coba:", eBatas);
    throw new Error("Gagal memeriksa akun. Coba lagi.");
  }
  if (Number(tunggu) > 0) {
    const { data: akun } = await getSupabaseAdmin().from("users").select("user_id").eq("id_pegawai", id).maybeSingle();
    if (akun) catatAudit(ip, { userId: akun.user_id, aksi: "LOGIN_TERKUNCI", entitas: "users", entitasId: akun.user_id, ringkasan: "Login ditolak: terlalu banyak percobaan", sekaliDalamMenit: 15 });
    throw new LoginTerkunci(Math.ceil(Number(tunggu) / 60));
  }

  const { data: user, error } = await getSupabaseAdmin()
    .from("users")
    .select("user_id, id_pegawai, nama_lengkap, password_hash, must_change_password, role_global, is_aktif, sesi_versi, dikunci_at")
    .eq("id_pegawai", id)
    .maybeSingle();

  if (error) {
    console.error("[loginById] Supabase error:", error);
    throw new Error("Gagal memeriksa akun. Coba lagi.");
  }

  const invalid = new Error("ID atau password salah.");
  const catatGagal = (uid: string, ringkasan: string) =>
    catatAudit(ip, { userId: uid, aksi: "LOGIN_GAGAL", entitas: "users", entitasId: uid, ringkasan });
  if (!user || !user.is_aktif) {
    if (user) catatGagal(user.user_id, "Login gagal: akun nonaktif");
    await bcrypt.compare(password, HASH_TIRUAN);
    throw invalid;
  }

  const ok = await bcrypt.compare(password, user.password_hash);
  if (!ok) {
    catatGagal(user.user_id, "Login gagal: password salah");
    throw invalid;
  }
  // Diperiksa SESUDAH password benar agar status akun tidak bisa ditebak orang lain.
  if (user.dikunci_at) {
    catatGagal(user.user_id, "Login ditolak: akun dikunci Admin");
    throw new Error("Akun Anda dikunci. Hubungi Admin.");
  }
  catatAudit(ip, { userId: user.user_id, aksi: "LOGIN_BERHASIL", entitas: "users", entitasId: user.user_id, ringkasan: "Login berhasil" });

  await getSupabaseAdmin().from("login_percobaan").delete().eq("kunci", kunci);
  if (ipBatas) await getSupabaseAdmin().rpc("login_kembalikan_ip", { p_ip: ipBatas }); // berhasil tidak dihitung

  const mustChange = user.must_change_password === true;
  const token = await createSession({
    userId: user.user_id,
    idPegawai: user.id_pegawai,
    nama: user.nama_lengkap,
    role: normalisasiRole(user.role_global),
    mustChange,
    sv: Number(user.sesi_versi),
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
  if (passwordBaru.toLowerCase() === String(user.id_pegawai).toLowerCase()) {
    throw new Error("Password baru tidak boleh sama dengan NIP / ID Sobat.");
  }

  const hash = await bcrypt.hash(passwordBaru, 10);
  // sesi_versi dinaikkan trigger database (p8-11); dipakai untuk token perangkat ini.
  const { data: baru, error: updErr } = await db
    .from("users")
    .update({ password_hash: hash, must_change_password: false, updated_at: new Date().toISOString() })
    .eq("user_id", userId)
    .select("sesi_versi")
    .single();
  if (updErr) throw new Error("Gagal menyimpan password baru.");

  const token = await createSession({
    userId: user.user_id,
    idPegawai: user.id_pegawai,
    nama: user.nama_lengkap,
    role: normalisasiRole(user.role_global),
    mustChange: false,
    sv: Number(baru.sesi_versi),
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
    .select("user_id, id_pegawai");
  if (error) throw new Error("Gagal mereset password.");
  if (!data?.length) return false;
  await bukaKunciLogin(String(data[0].id_pegawai)).catch((e) => console.error("[resetPassword] buka kunci:", e));
  return true;
}

/** Hapus kunci sementara (batas percobaan) satu ID dari semua alamat IP. */
export async function bukaKunciLogin(idPegawai: string): Promise<void> {
  const id = idPegawai.trim().slice(0, 64).toLowerCase().replace(/[\\%_]/g, "\\$&");
  const { error } = await getSupabaseAdmin().from("login_percobaan").delete().like("kunci", `${id}|%`);
  if (error) throw new Error("Gagal membuka kunci login.");
}

/** Helper untuk Route Handler: wajib login & sudah ganti password. */
export async function requireSession(): Promise<SessionUser> {
  const s = await verifySession();
  if (!s) throw new Error("UNAUTHORIZED");
  if (s.mustChange) throw new Error("MUST_CHANGE_PASSWORD");
  if (await permintaanTulis()) {
    if (s.belumDiverifikasi) throw new Error("UNAUTHORIZED");
    if (s.role === "VIEWER") throw new Error("FORBIDDEN");
  }
  return s;
}

/**
 * P5.3b — Penjaga pusat peran VIEWER (Aturan 18): permintaan tulis (non-GET/HEAD/OPTIONS) dari Viewer
 * ditolak "FORBIDDEN" (403) di SEMUA route yang memakai requireSession/requireAdmin.
 * proxy.ts menandai permintaan tulis lewat header `x-app-tulis: 1` (selalu ditimpa di sana,
 * jadi tidak bisa dipalsukan untuk melonggarkan).
 */
async function permintaanTulis(): Promise<boolean> {
  try {
    return (await headers()).get("x-app-tulis") === "1";
  } catch {
    return false;
  }
}

/**
 * Helper untuk Route Handler khusus ADMIN (P2.1): wajib login, sudah ganti password, dan role ADMIN.
 * Role & status aktif sudah diverifikasi ke DB oleh verifySession.
 * Melempar "UNAUTHORIZED" | "MUST_CHANGE_PASSWORD" | "FORBIDDEN".
 */
export async function requireAdmin(): Promise<SessionUser> {
  const s = await requireSession();
  if (s.belumDiverifikasi || s.role !== "ADMIN") throw new Error("FORBIDDEN");
  return s;
}

/* ======================================================================
 * RL.1 — Hak global: buat kegiatan & akses desktop.
 * Peran SELALU dibaca dari DB, bukan cookie: sesi berlaku 90 hari, jadi
 * `session.role` bisa usang setelah role diubah (mis. migrasi p8-1).
 * ====================================================================== */

/**
 * A2: satu pembacaan role & status akun. Di Server Component hasilnya dipakai ulang selama
 * satu render (React cache); di Route Handler tetap membaca DB setiap kali dipanggil.
 */
const bacaAkun = cache(async (userId: string) =>
  getSupabaseAdmin().from("users").select("role_global, is_aktif, sesi_versi").eq("user_id", userId).maybeSingle()
);

/** Role menurut DB untuk akun aktif; null bila tidak ada / nonaktif. Melempar bila query gagal. */
async function getRoleAktif(userId: string): Promise<RoleGlobal | null> {
  const { data, error } = await bacaAkun(userId);
  if (error) throw new Error("Gagal memeriksa hak akses.");
  if (!data || !data.is_aktif) return null;
  return normalisasiRole(data.role_global);
}

function roleBolehBuatKegiatan(role: RoleGlobal | null): boolean {
  return role === "ADMIN" || role === "KETUA_TIM";
}

/** Boleh membuat kegiatan: ADMIN atau KETUA_TIM (VIEWER & USER tidak). */
export async function bolehBuatKegiatan(userId: string): Promise<boolean> {
  return roleBolehBuatKegiatan(await getRoleAktif(userId));
}

/**
 * Boleh memakai tampilan desktop: ADMIN, KETUA_TIM, VIEWER, atau Operator di
 * minimal satu kegiatan (opsi A). Hanya gerbang masuk; hak per kegiatan tetap
 * ditentukan getKegiatanHak().
 */
export async function bolehDesktop(userId: string): Promise<boolean> {
  const role = await getRoleAktif(userId);
  if (!role) return false;
  if (role !== "USER") return true;
  const { data, error } = await getSupabaseAdmin()
    .from("kegiatan_role")
    .select("id")
    .eq("user_id", userId)
    .eq("peran", "OPERATOR")
    .limit(1);
  if (error) throw new Error("Gagal memeriksa hak akses.");
  return (data?.length ?? 0) > 0;
}

/**
 * RL.2 — Cakupan kegiatan di desktop, berupa filter `.or()` untuk tabel `kegiatan`.
 * null = semua (ADMIN, VIEWER). KETUA_TIM: miliknya + tempat ia terdaftar KETUA_TIM/OPERATOR.
 * USER: hanya tempat ia Operator (opsi A). Penugasan petugas/pengawas tidak dihitung (itu tampilan mobile).
 */
export async function filterCakupanDesktop(userId: string): Promise<string | null> {
  const kosong = "kegiatan_id.eq.00000000-0000-0000-0000-000000000000";
  const role = await getRoleAktif(userId);
  if (role === "ADMIN" || role === "VIEWER") return null;
  if (!role) return kosong;
  const ketua = role === "KETUA_TIM";
  const { data, error } = await getSupabaseAdmin()
    .from("kegiatan_role")
    .select("kegiatan_id")
    .eq("user_id", userId)
    .in("peran", ketua ? ["KETUA_TIM", "OPERATOR"] : ["OPERATOR"]);
  if (error) throw new Error("Gagal memeriksa hak akses.");
  const ids = Array.from(new Set((data ?? []).map((r) => String(r.kegiatan_id))));
  const syarat = ketua ? [`ketua_tim_id.eq.${userId}`, `created_by.eq.${userId}`] : [];
  if (ids.length) syarat.push(`kegiatan_id.in.(${ids.join(",")})`);
  return syarat.join(",") || kosong;
}

/** RL.2 — Boleh membuka satu kegiatan di halaman desktop. */
export async function bolehKegiatanDesktop(userId: string, kegiatanId: string): Promise<boolean> {
  const filter = await filterCakupanDesktop(userId);
  if (filter === null) return true;
  const { data, error } = await getSupabaseAdmin()
    .from("kegiatan")
    .select("kegiatan_id")
    .eq("kegiatan_id", kegiatanId)
    .or(filter)
    .limit(1);
  if (error) throw new Error("Gagal memeriksa hak akses.");
  return (data?.length ?? 0) > 0;
}

/**
 * Guard Route Handler untuk membuat kegiatan.
 * Melempar "UNAUTHORIZED" | "MUST_CHANGE_PASSWORD" | "FORBIDDEN".
 */
export async function requireBuatKegiatan(): Promise<SessionUser> {
  const s = await requireSession();
  if (!(await bolehBuatKegiatan(s.userId))) throw new Error("FORBIDDEN");
  return s;
}

/* ======================================================================
 * P3.1 — Hak akses per kegiatan (dipakai api/kegiatan, api/kegiatan/[id])
 * ====================================================================== */

export interface HakKegiatan {
  bisaLihat: boolean;
  /** Ubah data kegiatan: Admin, pembuat, Ketua Tim, Operator (tidak bila ARSIP). */
  bisaUbah: boolean;
  /** Ubah Ketua Tim / Operator / status: Admin, pembuat, Ketua Tim (tidak bila ARSIP). */
  bisaKelolaTim: boolean;
  /** Arsipkan: sama dengan bisaKelolaTim. */
  bisaArsip: boolean;
  /** Hapus permanen: hanya ADMIN. */
  bisaHapus: boolean;
  /** Label peran pengguna di kegiatan ini: Admin, Ketua Tim, Pembuat, Operator, Pengawas, Petugas. */
  peranSaya: string[];
}

export interface HitungHakInput {
  isAdmin: boolean;
  /** P5.3b: role_global = VIEWER -> lihat semua kegiatan, semua hak tulis false. */
  isViewer?: boolean;
  userId: string;
  kegiatan: { created_by: string | null; ketua_tim_id: string | null; status_kegiatan: string };
  /** Peran user di tabel kegiatan_role untuk kegiatan ini. */
  peranRole: string[];
  adaTugasSebagaiPetugas: boolean;
  adaTugasSebagaiPengawas: boolean;
}

/** Murni (tanpa DB): aturan hak akses kegiatan, satu sumber kebenaran untuk daftar & detail. */
export function hitungHakKegiatan(i: HitungHakInput): HakKegiatan {
  const arsip = i.kegiatan.status_kegiatan === "ARSIP";
  const ketuaLevel =
    i.kegiatan.created_by === i.userId ||
    i.kegiatan.ketua_tim_id === i.userId ||
    i.peranRole.includes("KETUA_TIM");
  const operator = i.peranRole.includes("OPERATOR");

  const viewer = i.isViewer === true && !i.isAdmin;

  const bisaLihat =
    i.isAdmin || viewer || ketuaLevel || operator || i.peranRole.length > 0 || i.adaTugasSebagaiPetugas || i.adaTugasSebagaiPengawas;
  const bisaKelolaTim = !viewer && !arsip && (i.isAdmin || ketuaLevel);
  const bisaUbah = !viewer && !arsip && (i.isAdmin || ketuaLevel || operator);

  const peranSaya: string[] = [];
  if (i.isAdmin) peranSaya.push("Admin");
  if (i.kegiatan.ketua_tim_id === i.userId || i.peranRole.includes("KETUA_TIM")) peranSaya.push("Ketua Tim");
  else if (i.kegiatan.created_by === i.userId) peranSaya.push("Pembuat");
  if (operator) peranSaya.push("Operator");
  if (i.adaTugasSebagaiPengawas || i.peranRole.includes("PENGAWAS")) peranSaya.push("Pengawas");
  if (i.adaTugasSebagaiPetugas || i.peranRole.includes("PETUGAS")) peranSaya.push("Petugas");

  return {
    bisaLihat,
    bisaUbah,
    bisaKelolaTim,
    bisaArsip: bisaKelolaTim,
    bisaHapus: i.isAdmin,
    peranSaya: viewer ? ["Viewer"] : peranSaya,
  };
}

/** Akun aktif menurut DB (bukan cookie): `{isAdmin}` atau null bila tidak ada / nonaktif. */
export async function getAkunAktif(userId: string): Promise<{ isAdmin: boolean; isViewer: boolean } | null> {
  const { data: user } = await bacaAkun(userId);
  if (!user || !user.is_aktif) return null;
  return { isAdmin: user.role_global === "ADMIN", isViewer: user.role_global === "VIEWER" };
}

/** Aturan hak dari baris mentah: dipakai getKegiatanHak (satu) dan getKegiatanHakBanyak (massal). */
function susunHak(
  userId: string,
  akun: { isAdmin: boolean; isViewer: boolean },
  k: Record<string, unknown>,
  peranRole: string[],
  adaTugasSebagaiPetugas: boolean,
  adaTugasSebagaiPengawas: boolean
): HakKegiatan {
  return hitungHakKegiatan({
    isAdmin: akun.isAdmin,
    isViewer: akun.isViewer,
    userId,
    kegiatan: {
      created_by: (k.created_by as string | null) ?? null,
      ketua_tim_id: (k.ketua_tim_id as string | null) ?? null,
      status_kegiatan: String(k.status_kegiatan ?? ""),
    },
    peranRole,
    adaTugasSebagaiPetugas,
    adaTugasSebagaiPengawas,
  });
}

/**
 * Ambil baris kegiatan + hak user. null bila kegiatan tidak ada, akun nonaktif,
 * ATAU user tidak berhak melihat (route memetakan ke 404 agar keberadaan kegiatan tidak bocor).
 */
export async function getKegiatanHak(
  userId: string,
  kegiatanId: string,
  /** A2: isi bila akun sudah/sedang dibaca pemanggil, agar tidak dibaca ulang per kegiatan. */
  akunDibaca: ReturnType<typeof getAkunAktif> = getAkunAktif(userId)
): Promise<{ kegiatan: Record<string, unknown>; hak: HakKegiatan; isAdmin: boolean; isViewer: boolean } | null> {
  const db = getSupabaseAdmin();
  // A2: kelima pembacaan tidak saling bergantung, jadi dijalankan bersamaan.
  const [akun, { data: kg }, { data: roles }, { data: tugasPetugas }, { data: tugasPengawas }] = await Promise.all([
    akunDibaca,
    db.from("kegiatan").select("*").eq("kegiatan_id", kegiatanId).maybeSingle(),
    db.from("kegiatan_role").select("peran").eq("kegiatan_id", kegiatanId).eq("user_id", userId),
    db.from("penugasan_petugas").select("tugas_id").eq("kegiatan_id", kegiatanId).eq("user_id", userId).limit(1),
    db.from("penugasan_petugas").select("tugas_id").eq("kegiatan_id", kegiatanId).eq("pengawas_id", userId).limit(1),
  ]);
  if (!akun || !kg) return null;

  const hak = susunHak(userId, akun, kg as Record<string, unknown>, (roles ?? []).map((r) => String(r.peran)),
    (tugasPetugas?.length ?? 0) > 0, (tugasPengawas?.length ?? 0) > 0);
  if (!hak.bisaLihat) return null;
  return { kegiatan: kg as Record<string, unknown>, hak, isAdmin: akun.isAdmin, isViewer: akun.isViewer };
}

/**
 * RL.2: Ketua Tim harus berperan KETUA_TIM, kecuali `ketuaLama` (sudah tercatat di kegiatan).
 * Periksa rujukan form kegiatan: Ketua Tim & Operator harus petugas yang ada dan aktif,
 * anggaran harus ada dan aktif. Id yang SUDAH tercatat di kegiatan (daftar `tetapBoleh`)
 * tetap diterima walau kini nonaktif agar kegiatan lama masih bisa disimpan.
 * Mengembalikan daftar pesan galat (kosong = lolos).
 */
export async function periksaRujukanKegiatan(i: {
  ketuaId: string | null;
  operatorIds: string[];
  anggaranId: string | null;
  tetapBoleh?: string[];
  ketuaLama?: string | null;
}): Promise<string[]> {
  const db = getSupabaseAdmin();
  const errors: string[] = [];
  const boleh = new Set(i.tetapBoleh ?? []);

  const userIds = Array.from(new Set([...(i.ketuaId ? [i.ketuaId] : []), ...i.operatorIds]));
  if (userIds.length) {
    const { data, error } = await db.from("users").select("user_id, is_aktif, role_global").in("user_id", userIds);
    if (error) throw new Error("Gagal memeriksa data petugas.");
    const peta = new Map((data ?? []).map((u) => [String(u.user_id), u.is_aktif === true]));
    const viewerIds = new Set((data ?? []).filter((u) => u.role_global === "VIEWER").map((u) => String(u.user_id)));
    const cek = (id: string, label: string) => {
      if (!peta.has(id)) errors.push(`${label} tidak ditemukan.`);
      else if (!peta.get(id) && !boleh.has(id)) errors.push(`${label} berstatus nonaktif.`);
      else if (viewerIds.has(id) && !boleh.has(id)) errors.push(`${label} berperan Viewer (hanya-lihat) dan tidak dapat dipilih.`);
    };
    if (i.ketuaId) {
      cek(i.ketuaId, "Ketua Tim");
      const ketua = (data ?? []).find((u) => String(u.user_id) === i.ketuaId);
      if (ketua && ketua.role_global !== "KETUA_TIM" && ketua.role_global !== "VIEWER" && i.ketuaId !== i.ketuaLama) {
        errors.push("Ketua Tim harus pengguna berperan Ketua Tim.");
      }
    }
    for (const o of i.operatorIds) cek(o, "Operator");
  }

  if (i.anggaranId) {
    const { data, error } = await db
      .from("master_anggaran")
      .select("anggaran_id, is_aktif")
      .eq("anggaran_id", i.anggaranId)
      .maybeSingle();
    if (error) throw new Error("Gagal memeriksa data anggaran.");
    if (!data) errors.push("Anggaran tidak ditemukan.");
    else if (!data.is_aktif && !boleh.has(i.anggaranId)) errors.push("Anggaran berstatus nonaktif.");
  }
  return errors;
}

/**
 * Versi massal getKegiatanHak (aturan sama): 4 query untuk berapa pun id.
 * Kegiatan yang tidak ada / tidak boleh dilihat tidak masuk hasil.
 */
export async function getKegiatanHakBanyak(userId: string, ids: string[]) {
  const db = getSupabaseAdmin();
  const hasil = new Map<string, { kegiatan: Record<string, unknown>; hak: HakKegiatan }>();
  type Baris = Record<string, unknown>;
  const [akun, kg, roles, petugas, pengawas] = await Promise.all([
    getAkunAktif(userId),
    ambilSemua<Baris>((a, b) => db.from("kegiatan").select("*").in("kegiatan_id", ids).order("kegiatan_id").range(a, b)),
    ambilSemua<Baris>((a, b) => db.from("kegiatan_role").select("kegiatan_id, peran").in("kegiatan_id", ids).eq("user_id", userId).order("kegiatan_id").order("peran").range(a, b)),
    ambilSemua<Baris>((a, b) => db.from("penugasan_petugas").select("kegiatan_id").in("kegiatan_id", ids).eq("user_id", userId).order("tugas_id").range(a, b)),
    ambilSemua<Baris>((a, b) => db.from("penugasan_petugas").select("kegiatan_id").in("kegiatan_id", ids).eq("pengawas_id", userId).order("tugas_id").range(a, b)),
  ]);
  if (!akun) return hasil;
  for (const k of kg) {
    const id = String(k.kegiatan_id);
    const hak = susunHak(userId, akun, k, roles.filter((r) => r.kegiatan_id === id).map((r) => String(r.peran)),
      petugas.some((r) => r.kegiatan_id === id), pengawas.some((r) => r.kegiatan_id === id));
    if (hak.bisaLihat) hasil.set(id, { kegiatan: k, hak });
  }
  return hasil;
}
