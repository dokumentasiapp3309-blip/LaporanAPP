import { NextResponse, type NextRequest } from "next/server";
import { jwtVerify } from "jose";

/**
 * Middleware (Edge): cek cookie sesi, redirect ke /login atau /ganti-password.
 * Tidak import src/lib/auth.ts (server-only + bcryptjs tidak jalan di Edge).
 * Nama cookie HARUS sama dengan SESSION_COOKIE_NAME di lib/auth.ts.
 */
const SESSION_COOKIE_NAME = "app_session";
/** P5.1b: harus sama dengan TAMPILAN_COOKIE di lib/tampilan.ts ("petugas" | "lengkap"). */
const TAMPILAN_COOKIE = "app_tampilan";

const PUBLIC_API = ["/api/auth/login", "/api/auth/logout"];

async function readSession(token: string | undefined) {
  if (!token) return null;
  const secret = process.env.SESSION_SECRET;
  if (!secret) return null;
  try {
    const { payload } = await jwtVerify(token, new TextEncoder().encode(secret), {
      algorithms: ["HS256"],
    });
    return { mustChange: payload.mustChange === true };
  } catch {
    return null;
  }
}

export async function middleware(req: NextRequest) {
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

  // Sudah login normal: jangan boleh ke /login atau /ganti-password.
  // P5.1b: pengguna bertampilan "petugas" (cookie app_tampilan) diarahkan ke /petugas sebagai halaman awal.
  const keMobile = req.cookies.get(TAMPILAN_COOKIE)?.value === "petugas";
  if (isLogin || isGanti || pathname === "/" || (keMobile && pathname === "/dashboard")) {
    const url = req.nextUrl.clone();
    url.pathname = keMobile ? "/petugas" : "/dashboard";
    url.search = "";
    return NextResponse.redirect(url);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)"],
};
