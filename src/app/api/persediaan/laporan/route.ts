import { connection, NextResponse } from "next/server";
import { excelBulanan, jawabExcel, type Rekap } from "@/lib/persediaan/excel-laporan";
import { galat } from "@/lib/persediaan/permintaan";
import { wajibPengelola } from "@/lib/persediaan/serah";
import { ttdLaporan } from "@/lib/persediaan/ttd";
import { getSupabaseAdmin } from "@/lib/supabase";
import { ambilSemua } from "@/lib/supabase-util";

/** GET ?bulan=YYYY-MM -> {items, ttd}: rekap per barang per harga. Dengan &xlsx=1: berkas Excel. */
export async function GET(req: Request) {
  await connection(); // di luar try: penghentian prerender saat build tidak ikut dicatat sebagai galat
  const akses = await wajibPengelola();
  if (akses instanceof NextResponse) return akses;
  const q = new URL(req.url).searchParams;
  const m = /^(20\d{2})-(0[1-9]|1[0-2])$/.exec(q.get("bulan") ?? "");
  if (!m) return galat("Pilih bulan laporan.", 400);
  const dari = `${m[0]}-01`;
  const sampai = new Date(Date.UTC(Number(m[1]), Number(m[2]), 0)).toISOString().slice(0, 10); // hari terakhir bulan
  try {
    const sb = getSupabaseAdmin();
    const items = await ambilSemua<Rekap>((a, b) =>
      sb.rpc("laporan_stok", { p_dari: dari, p_sampai: sampai })
        .order("kelompok").order("nama").order("harga").order("barang_id").range(a, b),
    );
    const ttd = await ttdLaporan();
    if (q.get("xlsx") === "1") return jawabExcel(excelBulanan(m[0], sampai, items, ttd), `Laporan Persediaan ${m[0]}`);
    return NextResponse.json({ items, ttd });
  } catch (e) {
    console.error("[persediaan/laporan]", e);
    return galat("Gagal memuat laporan. Coba lagi.", 500);
  }
}
