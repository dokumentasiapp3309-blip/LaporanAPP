import { NextResponse } from "next/server";
import { changePassword, SESSION_COOKIE_NAME, SESSION_MAX_AGE_SECONDS, verifySession } from "@/lib/auth";
import { catatAudit } from "@/lib/audit";

export async function POST(req: Request) {
  const session = await verifySession();
  if (!session) return NextResponse.json({ error: "Belum login." }, { status: 401 });

  let body: { passwordLama?: string; passwordBaru?: string; konfirmasi?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Permintaan tidak valid." }, { status: 400 });
  }

  if (!body.passwordLama || !body.passwordBaru) {
    return NextResponse.json({ error: "Semua kolom wajib diisi." }, { status: 400 });
  }
  if (body.passwordBaru !== body.konfirmasi) {
    return NextResponse.json({ error: "Konfirmasi password tidak sama." }, { status: 400 });
  }

  try {
    const { token } = await changePassword(session.userId, body.passwordLama, body.passwordBaru);
    catatAudit(req, { userId: session.userId, aksi: "GANTI_PASSWORD", entitas: "users", entitasId: session.userId, ringkasan: "Ganti password sendiri", metadata: null });
    const res = NextResponse.json({ ok: true, redirectTo: "/dashboard" });
    res.cookies.set(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: SESSION_MAX_AGE_SECONDS,
    });
    return res;
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Gagal mengganti password.";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
