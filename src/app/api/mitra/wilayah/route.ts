import { NextResponse, type NextRequest } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase";
import { ambilSemua } from "@/lib/supabase-util";
import { akunMitraApi, galat } from "@/lib/mitra-data";

/** GET: daftar kecamatan + nama kabupaten instansi; ?kec=060 -> daftar desa. Sumber: master Sub SLS. */
export async function GET(req: NextRequest) {
  const akun = await akunMitraApi();
  if (akun instanceof NextResponse) return akun;
  try {
    const db = getSupabaseAdmin();
    const kode = req.nextUrl.searchParams.get("kec");
    if (!kode) {
      const [{ data, error }, instansi] = await Promise.all([
        db.from("master_kecamatan").select("kode_kec, nama_kec").eq("is_aktif", true).order("kode_kec"),
        db.from("pengaturan_instansi").select("nama_kabupaten").eq("id", 1).maybeSingle(),
      ]);
      if (error) throw new Error(error.message);
      const kabupaten = String(instansi.data?.nama_kabupaten ?? "").replace(/^kab(upaten|\.)?\s+/i, "");
      return NextResponse.json({ ok: true, kabupaten, items: (data ?? []).map((k) => ({ kode: k.kode_kec, nama: k.nama_kec })) });
    }
    const kec = await db.from("master_kecamatan").select("kec_id").eq("kode_kec", kode).eq("is_aktif", true).limit(1);
    if (kec.error) throw new Error(kec.error.message);
    if (!kec.data?.[0]) return galat(404, "Kecamatan tidak ditemukan.");
    const desa = await ambilSemua<{ kode_desa: string; nama_desa: string }>((a, b) =>
      db.from("master_desa").select("kode_desa, nama_desa").eq("kec_id", kec.data[0].kec_id).order("kode_desa").range(a, b),
    );
    return NextResponse.json({ ok: true, items: desa.map((d) => ({ kode: d.kode_desa, nama: d.nama_desa })) });
  } catch (e) {
    console.error("[api/mitra/wilayah]", e);
    return galat(500, "Gagal memuat wilayah.");
  }
}
