import { NextResponse } from "next/server";
import { loginById, LoginTerkunci } from "@/lib/auth";

export async function POST(req: Request) {
  let body: { idPegawai?: string; password?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Permintaan tidak valid." }, { status: 400 });
  }

  try {
    // Diisi Vercel; bukan nilai kiriman browser.
    const ip = req.headers.get("x-real-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "-";
    const { cookie, mustChange } = await loginById(body.idPegawai ?? "", body.password ?? "", ip);
    const res = NextResponse.json({
      ok: true,
      mustChange,
      redirectTo: mustChange ? "/ganti-password" : "/dashboard",
    });
    res.cookies.set(cookie.name, cookie.value, cookie.options);
    return res;
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Login gagal.";
    return NextResponse.json({ error: msg }, { status: e instanceof LoginTerkunci ? 429 : 401 });
  }
}
