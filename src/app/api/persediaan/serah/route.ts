import { connection, NextResponse } from "next/server";
import { galat } from "@/lib/persediaan/permintaan";
import { stokDanMenunggu, wajibPengelola } from "@/lib/persediaan/serah";
import { getSupabaseAdmin } from "@/lib/supabase";
import { ambilSemua } from "@/lib/supabase-util";

const STATUS = ["DIAJUKAN", "DISERAHKAN", "BATAL"];

const PER_GILIRAN = 20;

/**
 * GET ?hitung=1 -> { jumlah } pengajuan menunggu.
 * GET ?status=&cari=&bulan=YYYY-MM&lewati= -> { items, lanjut }.
 * DIAJUKAN: semua, terlama dulu. Lainnya: bertahap, terbaru dulu.
 * Bulan: DISERAHKAN menurut tanggal serah, BATAL menurut tanggal dibatalkan (WIB); tidak dipakai untuk DIAJUKAN.
 */
export async function GET(req: Request) {
  await connection(); // di luar try: penghentian prerender saat build tidak ikut dicatat sebagai galat
  const akses = await wajibPengelola();
  if (akses instanceof NextResponse) return akses;
  const param = new URL(req.url).searchParams;
  if (param.get("hitung") === "1") {
    const { count, error } = await getSupabaseAdmin()
      .from("permintaan")
      .select("permintaan_id", { count: "exact", head: true })
      .eq("status", "DIAJUKAN");
    if (error) {
      console.error("[persediaan/serah hitung]", error);
      return galat("Gagal menghitung antrean.", 500);
    }
    return NextResponse.json({ jumlah: count ?? 0 });
  }
  const status = param.get("status") ?? "DIAJUKAN";
  if (!STATUS.includes(status)) return galat("Status tidak dikenal. Muat ulang halaman.", 400);
  const sb = getSupabaseAdmin();
  try {
    type Baris = {
      permintaan_id: string; nomor: string; status: string; pemohon_nama: string; tim_nama: string;
      diajukan_at: string; tanggal_serah: string | null; permintaan_item: { barang_id: string }[];
    };
    const antre = status === "DIAJUKAN";
    // Karakter liar ILIKE dan tanda kutip dibuang; sisanya aman di dalam kutip filter PostgREST.
    const cari = (param.get("cari") ?? "").replace(/["\\%_*]/g, "").trim().slice(0, 50);
    const bulan = /^20\d\d-(0[1-9]|1[0-2])$/.exec(param.get("bulan") ?? "")?.[0];
    const lewati = Math.max(0, Math.trunc(Number(param.get("lewati"))) || 0);
    const dasar = () => {
      let d = sb
        .from("permintaan")
        .select("permintaan_id, nomor, status, pemohon_nama, tim_nama, diajukan_at, tanggal_serah, permintaan_item(barang_id)")
        .eq("status", status);
      if (cari) d = d.or(["pemohon_nama", "tim_nama"].map((k) => `${k}.ilike."*${cari}*"`).join(","));
      if (bulan && !antre) {
        const [t, b] = bulan.split("-").map(Number);
        const berikut = new Date(Date.UTC(t, b, 1)).toISOString().slice(0, 10);
        d = status === "DISERAHKAN"
          ? d.gte("tanggal_serah", `${bulan}-01`).lt("tanggal_serah", berikut)
          : d.gte("dibatalkan_at", `${bulan}-01T00:00:00+07:00`).lt("dibatalkan_at", `${berikut}T00:00:00+07:00`);
      }
      return d.order("diajukan_at", { ascending: antre }).order("permintaan_id");
    };
    let baris: Baris[];
    let lanjut = false;
    if (antre) {
      baris = await ambilSemua<Baris>((a, b) => dasar().range(a, b));
    } else {
      // Satu baris lebih, untuk tahu apakah masih ada sisanya.
      const { data, error } = await dasar().range(lewati, lewati + PER_GILIRAN);
      if (error) throw new Error(error.message);
      baris = (data ?? []) as unknown as Baris[];
      lanjut = baris.length > PER_GILIRAN;
      baris = baris.slice(0, PER_GILIRAN);
    }
    // Peringatan hanya untuk antrean: total menunggu suatu barang melebihi stok.
    const hitung = antre
      ? await stokDanMenunggu(baris.flatMap((x) => x.permintaan_item.map((i) => i.barang_id)))
      : null;
    return NextResponse.json({
      lanjut,
      items: baris.map(({ permintaan_item, ...x }) => ({
        ...x,
        jumlah_barang: permintaan_item.length,
        kurang: !!hitung && permintaan_item.some((i) => (hitung.menunggu.get(i.barang_id) ?? 0) > (hitung.stok.get(i.barang_id) ?? 0)),
      })),
    });
  } catch (e) {
    console.error("[persediaan/serah]", e);
    return galat("Gagal memuat antrean. Coba lagi.", 500);
  }
}
