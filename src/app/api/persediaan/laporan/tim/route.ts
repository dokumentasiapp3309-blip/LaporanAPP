import { connection, NextResponse } from "next/server";
import { excelTim, jawabExcel, type PakaiTim } from "@/lib/persediaan/excel-laporan";
import { galat } from "@/lib/persediaan/permintaan";
import { tanggalSah, wajibPengelola } from "@/lib/persediaan/serah";
import { ttdLaporan } from "@/lib/persediaan/ttd";
import { getSupabaseAdmin } from "@/lib/supabase";
import { ambilSemua } from "@/lib/supabase-util";

interface Baris {
  barang_id: string;
  nama: string;
  satuan: string;
  jumlah_diserahkan: number;
  permintaan: { tim_nama: string };
}

const urut = (a: string, b: string) => a.localeCompare(b, "id");

/** GET ?dari=&sampai= -> {tim, ttd}: jumlah diserahkan per tim per barang. Dengan &xlsx=1: berkas Excel. */
export async function GET(req: Request) {
  await connection(); // di luar try: penghentian prerender saat build tidak ikut dicatat sebagai galat
  const akses = await wajibPengelola();
  if (akses instanceof NextResponse) return akses;
  const q = new URL(req.url).searchParams;
  const dari = q.get("dari") ?? "";
  const sampai = q.get("sampai") ?? "";
  // tanggalSah menolak tanggal di masa depan; serah tidak pernah bertanggal di depan.
  if (!tanggalSah(dari) || !tanggalSah(sampai) || dari > sampai) return galat("Periksa tanggalnya: tanggal awal tidak boleh sesudah tanggal akhir atau hari ini.", 400);
  try {
    const sb = getSupabaseAdmin();
    const baris = await ambilSemua<Baris>((a, b) =>
      sb.from("permintaan_item").select("barang_id, nama, satuan, jumlah_diserahkan, permintaan!inner(tim_nama, status, tanggal_serah)")
        .eq("permintaan.status", "DISERAHKAN").gte("permintaan.tanggal_serah", dari).lte("permintaan.tanggal_serah", sampai)
        .gt("jumlah_diserahkan", 0).order("item_id").range(a, b),
    );
    // Nama tim ketikan "Lainnya" digabung tanpa membedakan huruf besar dan spasi ganda.
    const tim = new Map<string, { tim: string; barang: Map<string, PakaiTim["barang"][number]> }>();
    for (const x of baris) {
      const nama = (x.permintaan.tim_nama ?? "").trim().replace(/\s+/g, " ") || "(Tanpa tim)";
      const t = tim.get(nama.toLowerCase()) ?? { tim: nama, barang: new Map() };
      tim.set(nama.toLowerCase(), t);
      const ada = t.barang.get(x.barang_id);
      if (ada) ada.jumlah += x.jumlah_diserahkan;
      else t.barang.set(x.barang_id, { barang_id: x.barang_id, nama: x.nama, satuan: x.satuan, jumlah: x.jumlah_diserahkan });
    }
    const hasil: PakaiTim[] = [...tim.values()]
      .map((t) => ({ tim: t.tim, barang: [...t.barang.values()].sort((a, b) => urut(a.nama, b.nama)) }))
      .sort((a, b) => urut(a.tim, b.tim));
    const ttd = await ttdLaporan();
    if (q.get("xlsx") === "1") return jawabExcel(excelTim(dari, sampai, hasil, ttd), `Pemakaian per Tim ${dari} sd ${sampai}`);
    return NextResponse.json({ tim: hasil, ttd });
  } catch (e) {
    console.error("[persediaan/laporan/tim]", e);
    return galat("Gagal memuat pemakaian tim. Coba lagi.", 500);
  }
}
