import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { getSupabaseAdmin } from "@/lib/supabase";
import { catatAudit } from "@/lib/audit";

const galat = (status: number, error: string) => NextResponse.json({ error }, { status });

/**
 * POST { jabatan, hanyaKosong, hitungSaja }. Admin.
 * Mengubah jabatan semua akun MITRA (ASN tak tersentuh). hitungSaja = hanya menghitung.
 */
export async function POST(req: Request) {
  try {
    const admin = await requireAdmin();
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    const jabatan = typeof body?.jabatan === "string" ? body.jabatan.trim() : "";
    if (!jabatan || jabatan === "-") return galat(400, "Jabatan wajib diisi.");
    if (jabatan.length > 100) return galat(400, "Jabatan maksimal 100 karakter.");
    const hanyaKosong = body?.hanyaKosong === true;
    const kosong = 'jabatan.is.null,jabatan.in.("","-")';

    const db = getSupabaseAdmin();
    let q = body?.hitungSaja === true
      ? db.from("users").select("user_id", { count: "exact", head: true })
      : db.from("users").update({ jabatan }, { count: "exact" });
    q = q.eq("status_pegawai", "MITRA");
    if (hanyaKosong) q = q.or(kosong);
    const { count, error } = await q;
    if (error) throw error;
    if (body?.hitungSaja !== true) {
      catatAudit(req, { userId: admin.userId, aksi: "USER_UBAH", entitas: "users", entitasId: null, ringkasan: `Ubah jabatan massal ${count ?? 0} mitra menjadi ${jabatan}`, metadata: { jabatan, hanyaKosong, jumlah: count ?? 0 } });
    }
    return NextResponse.json({ ok: true, jumlah: count ?? 0 });
  } catch (e) {
    const p = e instanceof Error ? e.message : "";
    if (p === "UNAUTHORIZED") return galat(401, "Sesi berakhir. Silakan login ulang.");
    if (p === "FORBIDDEN" || p === "MUST_CHANGE_PASSWORD") return galat(403, "Akses ditolak.");
    console.error("[admin/users/jabatan]", e);
    return galat(500, "Gagal mengubah jabatan.");
  }
}
