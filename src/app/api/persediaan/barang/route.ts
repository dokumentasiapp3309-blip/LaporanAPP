import { connection, NextResponse } from "next/server";
import { aksesPersediaan } from "@/lib/persediaan/akses";
import { jumlahDiajukan } from "@/lib/persediaan/serah";
import { getSupabaseAdmin } from "@/lib/supabase";
import { ambilSemua } from "@/lib/supabase-util";

/** GET ?ubah= -> daftar barang aktif + stok + jumlah sedang diajukan. Harga/lapisan tidak dikirim. */
export async function GET(req: Request) {
  await connection(); // di luar try: penghentian prerender saat build tidak ikut dicatat sebagai galat
  let akses;
  try {
    akses = await aksesPersediaan();
  } catch (e) {
    console.error("[persediaan/barang]", e);
    return NextResponse.json({ error: "Gagal memeriksa sesi. Muat ulang atau login lagi." }, { status: 401 });
  }
  if (!akses) return NextResponse.json({ error: "Khusus ASN." }, { status: 403 });
  try {
    const sb = getSupabaseAdmin();
    const [barang, stok, diajukan] = await Promise.all([
      ambilSemua<{ barang_id: string; nama: string; satuan: string; kelompok: string; foto_file_id: string | null }>((a, b) =>
        sb.from("barang").select("barang_id, nama, satuan, kelompok, foto_file_id").eq("aktif", true).order("nama").order("barang_id").range(a, b),
      ),
      ambilSemua<{ barang_id: string; sisa: number }>((a, b) => sb.from("stok_masuk").select("barang_id, sisa").gt("sisa", 0).order("stok_id").range(a, b)),
      jumlahDiajukan(new URL(req.url).searchParams.get("ubah")),
    ]);
    const jumlah: Record<string, number> = {};
    for (const s of stok) jumlah[s.barang_id] = (jumlah[s.barang_id] ?? 0) + s.sisa;
    return NextResponse.json({
      items: barang.map(({ foto_file_id, ...x }) => ({ ...x, stok: jumlah[x.barang_id] ?? 0, diajukan: diajukan.get(x.barang_id) ?? 0, foto: foto_file_id ? foto_file_id.slice(-8) : null })),
    });
  } catch (e) {
    console.error("[persediaan/barang]", e);
    return NextResponse.json({ error: "Gagal memuat barang. Coba lagi." }, { status: 500 });
  }
}
