import { NextResponse } from "next/server";
import { loginById } from "@/lib/auth";

export async function POST(req: Request) {
  let body: { idPegawai?: string; password?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Permintaan tidak valid." }, { status: 400 });
  }

  try {
    const { cookie, mustChange } = await loginById(body.idPegawai ?? "", body.password ?? "");
    const res = NextResponse.json({
      ok: true,
      mustChange,
      redirectTo: mustChange ? "/ganti-password" : "/dashboard",
    });
    res.cookies.set(cookie.name, cookie.value, cookie.options);
    return res;
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Login gagal.";
    return NextResponse.json({ error: msg }, { status: 401 });
  }
}
