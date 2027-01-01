import { NextResponse } from "next/server";
import { catatAudit } from "@/lib/audit";
import { galatOpname } from "@/lib/persediaan/opname";
import { galat } from "@/lib/persediaan/permintaan";
import { tanggalSah, wajibPengelola } from "@/lib/persediaan/serah";
import { getSupabaseAdmin } from "@/lib/supabase";
import { ambilSemua } from "@/lib/supabase-util";

/** GET -> daftar opname, terbaru dulu. */
export async function GET() {
  const akses = await wajibPengelola();
  if (akses instanceof NextResponse) return akses;
  try {
    const sb = getSupabaseAdmin();
    const items = await ambilSemua<unknown>((a, b) =>
      sb.from("opname").select("opname_id, tanggal, status, nomor_ba, tanggal_ttd, selesai_at")
        .order("tanggal", { ascending: false }).order("dibuat_at", { ascending: false }).order("opname_id").range(a, b),
    );
    return NextResponse.json({ items });
  } catch (e) {
    console.error("[persediaan/opname] daftar", e);
    return galat("Gagal memuat daftar opname. Coba lagi.", 500);
  }
}

/** POST {tanggal} -> draf baru berisi stok buku pada tanggal itu. */
export async function POST(req: Request) {
  const akses = await wajibPengelola();
  if (akses instanceof NextResponse) return akses;
  const b = (await req.json().catch(() => null)) as { tanggal?: unknown } | null;
  const tanggal = b?.tanggal;
  if (!tanggalSah(tanggal)) return galat("Isi tanggal opname yang benar, paling lambat hari ini.", 400);

  const { data, error } = await getSupabaseAdmin().rpc("buat_opname", { p_tanggal: tanggal, p_oleh: akses.userId });
  if (error) return galatOpname(error);
  catatAudit(req, {
    userId: akses.userId, aksi: "PERSEDIAAN_OPNAME_BUAT", entitas: "opname", entitasId: String(data),
    ringkasan: `Buat draf opname tanggal ${tanggal}`,
  });
  return NextResponse.json({ id: data });
}
