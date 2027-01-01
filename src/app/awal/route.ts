import { NextResponse, type NextRequest } from "next/server";
import { verifySession } from "@/lib/auth";
import { TAMPILAN_COOKIE, TAMPILAN_MAX_AGE, tampilanValid, tujuanAwal, type TujuanAwal } from "@/lib/tampilan";

/**
 * Penentu halaman awal (proxy.ts mengalihkan "/" ke sini).
 * ?pandu=1 = tombol "Ke PANDU". ?json=1 = dipakai halaman login.
 */
export async function GET(req: NextRequest) {
  const s = await verifySession();
  if (!s) return NextResponse.redirect(new URL("/api/auth/sesi-habis", req.url));

  const q = req.nextUrl.searchParams;
  const cookie = tampilanValid(req.cookies.get(TAMPILAN_COOKIE)?.value);
  let hasil: TujuanAwal;
  try {
    hasil = await tujuanAwal(s.userId, cookie, q.get("pandu") === "1");
  } catch (e) {
    console.error("[awal]", e);
    // Galat database: perilaku lama.
    hasil = { tujuan: cookie === "petugas" ? "/petugas" : cookie === "pengawas" ? "/pengawas" : "/dashboard", langsung: false };
  }

  const res = q.get("json") === "1" ? NextResponse.json(hasil) : NextResponse.redirect(new URL(hasil.tujuan, req.url));
  res.headers.set("Cache-Control", "no-store");
  if (hasil.lengkap) {
    res.cookies.set(TAMPILAN_COOKIE, "lengkap", {
      path: "/",
      maxAge: TAMPILAN_MAX_AGE,
      sameSite: "lax",
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
    });
  }
  return res;
}
