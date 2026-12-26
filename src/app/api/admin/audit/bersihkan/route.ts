import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { getSupabaseAdmin } from "@/lib/supabase";
import { catatAudit } from "@/lib/audit";
import { MIN_HARI_PANGKAS } from "@/lib/audit-aksi";
import { galatAudit } from "@/lib/audit-akses";

/** POST { hari, konfirmasi? }: tanpa konfirmasi hanya menghitung; dengan konfirmasi=true menghapus log lebih tua dari `hari`. */
export async function POST(req: Request) {
  try {
    const admin = await requireAdmin();
    const body = (await req.json().catch(() => null)) as { hari?: unknown; konfirmasi?: unknown } | null;
    const hari = body?.hari;
    if (typeof hari !== "number" || !Number.isInteger(hari) || hari < MIN_HARI_PANGKAS || hari > 3650) {
      return NextResponse.json({ error: `Umur minimal ${MIN_HARI_PANGKAS} hari.` }, { status: 422 });
    }
    const batas = new Date(Date.now() - hari * 86_400_000).toISOString();
    const db = getSupabaseAdmin();
    const { count, error } =
      body?.konfirmasi === true
        ? await db.from("audit_log").delete({ count: "exact" }).lt("created_at", batas)
        : await db.from("audit_log").select("audit_id", { count: "exact", head: true }).lt("created_at", batas);
    if (error) throw new Error(error.message);
    if (body?.konfirmasi === true) {
      catatAudit(req, { userId: admin.userId, aksi: "AUDIT_BERSIHKAN", entitas: "audit_log", ringkasan: `Pangkas ${count ?? 0} log lebih tua dari ${hari} hari`, metadata: { hari, jumlah: count ?? 0 } });
    }
    return NextResponse.json({ ok: true, jumlah: count ?? 0 });
  } catch (e) {
    return galatAudit(e);
  }
}
