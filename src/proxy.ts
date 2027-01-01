import { NextResponse, type NextRequest } from "next/server";
import { jwtVerify } from "jose";

/**
 * Proxy (dulu middleware): cek cookie sesi, redirect ke /login atau /ganti-password.
 * Tidak import src/lib/auth.ts (sengaja ringan: hanya verifikasi JWT).
 * Nama cookie HARUS sama dengan SESSION_COOKIE_NAME di lib/auth.ts.
 */
const SESSION_COOKIE_NAME = "app_session";
/** P5.1b: harus sama dengan TAMPILAN_COOKIE di lib/tampilan.ts ("petugas" | "pengawas" | "lengkap"). */
const TAMPILAN_COOKIE = "app_tampilan";

const PUBLIC_API = ["/api/auth/login", "/api/auth/logout", "/api/auth/sesi-habis"];
/** P5.3b: satu-satunya API tulis yang boleh dipakai Viewer (ganti password sendiri). */
const API_TULIS_VIEWER = ["/api/auth/change-password"];
/** Persediaan P2: Viewer boleh mengajukan. Route-nya wajib aksesPersediaan() dan menyaring pemilik data. */
const API_PERMINTAAN = "/api/persediaan/permintaan";
/** Persediaan P3: pengelola boleh berperan Viewer. Route-nya wajib wajibPengelola(). */
const API_SERAH = "/api/persediaan/serah";
const API_STOK = "/api/persediaan/stok";
const API_OPNAME = "/api/persediaan/opname";
const API_HAPUS = "/api/persediaan/hapus-rusak";
const METODE_AMAN = ["GET", "HEAD", "OPTIONS"];

async function readSession(token: string | undefined) {
  if (!token) return null;
  const secret = process.env.SESSION_SECRET;
  if (!secret) return null;
  try {
    const { payload } = await jwtVerify(token, new TextEncoder().encode(secret), {
      algorithms: ["HS256"],
    });
    return { mustChange: payload.mustChange === true, role: String(payload.role ?? "USER") };
  } catch {
    return null;
  }
}

export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const isApi = pathname.startsWith("/api/");

  if (PUBLIC_API.includes(pathname)) return NextResponse.next();

  const session = await readSession(req.cookies.get(SESSION_COOKIE_NAME)?.value);
  const isLogin = pathname === "/login";
  const isGanti = pathname === "/ganti-password";

  // Belum login
  if (!session) {
    if (isLogin) return NextResponse.next();
    if (isApi) return NextResponse.json({ error: "Belum login." }, { status: 401 });
    const url = req.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    const res = NextResponse.redirect(url);
    // Bersihkan cookie rusak/kedaluwarsa
    if (req.cookies.get(SESSION_COOKIE_NAME)) res.cookies.delete(SESSION_COOKIE_NAME);
    return res;
  }

  // Sudah login tapi wajib ganti password
  if (session.mustChange) {
    if (isGanti || pathname === "/api/auth/change-password") return NextResponse.next();
    if (isApi) {
      return NextResponse.json({ error: "Wajib ganti password terlebih dahulu." }, { status: 403 });
    }
    const url = req.nextUrl.clone();
    url.pathname = "/ganti-password";
    url.search = "";
    return NextResponse.redirect(url);
  }

  // P5.3b: Viewer hanya-lihat (Aturan 18) -> API tulis ditolak di sini (cepat); penjaga akurat per-DB ada di requireSession.
  const viewer = session.role === "VIEWER";
  const permintaan = pathname === API_PERMINTAAN || pathname.startsWith(API_PERMINTAAN + "/");
  const serah = pathname === API_SERAH || pathname.startsWith(API_SERAH + "/");
  const stok = pathname === API_STOK || pathname.startsWith(API_STOK + "/");
  const opname = pathname === API_OPNAME || pathname.startsWith(API_OPNAME + "/");
  const hapus = pathname === API_HAPUS;
  const tulis = isApi && !METODE_AMAN.includes(req.method) && !API_TULIS_VIEWER.includes(pathname) && !permintaan && !serah && !stok && !opname && !hapus;
  if (viewer && tulis) {
    return NextResponse.json({ error: "Akses ditolak. Viewer hanya dapat melihat." }, { status: 403 });
  }

  // Sudah login normal: jangan boleh ke /login atau /ganti-password.
  // P5.1b: pengguna bertampilan "petugas" (cookie app_tampilan) diarahkan ke /petugas sebagai halaman awal.
  // P5.3c: cookie "pengawas" -> /pengawas. Viewer tidak pernah ke tampilan mobile.
  const cTampilan = req.cookies.get(TAMPILAN_COOKIE)?.value;
  const rumahMobile = viewer ? null : cTampilan === "petugas" ? "/petugas" : cTampilan === "pengawas" ? "/pengawas" : null;
  if (isLogin || isGanti || pathname === "/" || (rumahMobile && pathname === "/dashboard")) {
    const url = req.nextUrl.clone();
    // /login, /ganti-password, "/": /awal memilih halaman awal (perlu database).
    url.pathname = pathname === "/dashboard" && rumahMobile ? rumahMobile : "/awal";
    url.search = "";
    return NextResponse.redirect(url);
  }

  // Tandai permintaan tulis untuk requireSession (header selalu ditimpa, tidak bisa dipalsukan).
  const h = new Headers(req.headers);
  h.delete("x-app-tulis");
  if (tulis) h.set("x-app-tulis", "1");
  return NextResponse.next({ request: { headers: h } });
}

export const config = {
  matcher: ["/((?!_next/|favicon.ico|manifest.webmanifest|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)"],
};
