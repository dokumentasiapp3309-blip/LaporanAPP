import { NextResponse } from "next/server";
import { buatBA, type BarisBA, type DataBA } from "@/lib/persediaan/ba-opname";
import { OPNAME_TIDAK_ADA } from "@/lib/persediaan/opname";
import { galat } from "@/lib/persediaan/permintaan";
import { wajibPengelola } from "@/lib/persediaan/serah";
import { identitasKantor } from "@/lib/persediaan/ttd";
import { getSupabaseAdmin } from "@/lib/supabase";
import { ambilSemua } from "@/lib/supabase-util";
import { RE_UUID } from "@/lib/validators";

/** GET -> berkas BA (.xlsx). Hanya opname SELESAI. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const akses = await wajibPengelola();
  if (akses instanceof NextResponse) return akses;
  const { id } = await params;
  if (!RE_UUID.test(id)) return galat(OPNAME_TIDAK_ADA, 404);
  try {
    const sb = getSupabaseAdmin();
    const [o, items] = await Promise.all([
      sb.from("opname").select("*").eq("opname_id", id).maybeSingle(),
      ambilSemua<BarisBA>((a, b) =>
        sb.from("opname_item").select("nama, satuan, kelompok, harga, fisik_siap, fisik_rusak, fisik_usang")
          .eq("opname_id", id).order("nama").order("harga", { ascending: false }).order("barang_id").range(a, b),
      ),
    ]);
    if (o.error) throw new Error(o.error.message);
    if (!o.data) return galat(OPNAME_TIDAK_ADA, 404);
    if (o.data.status !== "SELESAI") return galat("BA hanya bisa diunduh setelah opname selesai.", 409);
    const berkas = buatBA(o.data as DataBA, items, await identitasKantor());
    const tgl = String(o.data.tanggal).split("-").reverse().join("-");
    return new NextResponse(new Uint8Array(berkas), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="BA Stock Opname ${tgl}.xlsx"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (e) {
    console.error("[persediaan/opname/ba]", e);
    return galat("Gagal membuat BA. Coba lagi.", 500);
  }
}
