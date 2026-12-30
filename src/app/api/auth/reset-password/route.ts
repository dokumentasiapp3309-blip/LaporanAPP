import { NextResponse } from "next/server";
import { requireAdmin, resetPasswordByAdmin, DEFAULT_PASSWORD } from "@/lib/auth";
import { RE_UUID } from "@/lib/validators";
import { catatAudit } from "@/lib/audit";

/** POST { user_id }: Admin mereset password petugas ke 123456 + wajib ganti saat login berikutnya. */
export async function POST(req: Request) {
  try {
    const admin = await requireAdmin();
    let body: { user_id?: unknown };
    try {
      body = (await req.json()) as { user_id?: unknown };
    } catch {
      return NextResponse.json({ error: "Body bukan JSON yang valid." }, { status: 400 });
    }
    const targetId = typeof body?.user_id === "string" ? body.user_id : "";
    if (!RE_UUID.test(targetId)) return NextResponse.json({ error: "user_id wajib diisi dan harus valid." }, { status: 400 });

    if (targetId === admin.userId) {
      return NextResponse.json({ error: "Tidak bisa mereset password sendiri. Pakai menu Ganti Password." }, { status: 400 });
    }

    const ok = await resetPasswordByAdmin(admin.userId, targetId);
    if (!ok) return NextResponse.json({ error: "Petugas tidak ditemukan." }, { status: 404 });
    catatAudit(req, { userId: admin.userId, aksi: "RESET_PASSWORD", entitas: "users", entitasId: targetId, ringkasan: "Reset password pengguna", metadata: null });
    return NextResponse.json({ ok: true, passwordBaru: DEFAULT_PASSWORD });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "";
    if (msg === "UNAUTHORIZED") return NextResponse.json({ error: "Sesi berakhir. Silakan login ulang." }, { status: 401 });
    if (msg === "MUST_CHANGE_PASSWORD") return NextResponse.json({ error: "Ganti password terlebih dahulu." }, { status: 403 });
    if (msg === "FORBIDDEN") return NextResponse.json({ error: "Hanya Admin yang dapat mereset password." }, { status: 403 });
    console.error("[auth/reset-password]", e);
    return NextResponse.json(
      { error: "Gagal mereset password. Pastikan kolom users.updated_at ada (jalankan migrations/p2-2-users-updated-at.sql)." },
      { status: 500 }
    );
  }
}
