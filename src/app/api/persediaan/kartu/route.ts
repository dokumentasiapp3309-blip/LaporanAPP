import { connection, NextResponse } from "next/server";
import { excelKartu, jawabExcel } from "@/lib/persediaan/excel-laporan";
import { galat } from "@/lib/persediaan/permintaan";
import { wajibPengelola } from "@/lib/persediaan/serah";
import { ttdLaporan } from "@/lib/persediaan/ttd";
import { getSupabaseAdmin } from "@/lib/supabase";
import { ambilSemua } from "@/lib/supabase-util";
import { RE_UUID } from "@/lib/validators";

interface Mutasi {
  tanggal: string;
  jenis: string;
  harga: number;
  jumlah: number;
  rusak: number;
  keterangan: string | null;
}

const tanggalSah = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s;

/** GET ?barang_id=&dari=&sampai= -> {saldo_awal, baris, ttd}. Saldo = siap pakai + rusak + usang. Dengan &xlsx=1: berkas Excel. */
export async function GET(req: Request) {
  await connection(); // di luar try: penghentian prerender saat build tidak ikut dicatat sebagai galat
  const akses = await wajibPengelola();
  if (akses instanceof NextResponse) return akses;
  const q = new URL(req.url).searchParams;
  const barangId = q.get("barang_id") ?? "";
  const dari = q.get("dari") ?? "";
  const sampai = q.get("sampai") ?? "";
  if (!RE_UUID.test(barangId)) return galat("Pilih barang dulu.", 400);
  if (!tanggalSah(dari) || !tanggalSah(sampai) || dari > sampai) return galat("Periksa tanggalnya: tanggal awal tidak boleh sesudah tanggal akhir.", 400);
  try {
    const sb = getSupabaseAdmin();
    const semua = await ambilSemua<Mutasi>((a, b) =>
      sb.rpc("mutasi_stok", { p_sampai: sampai }).eq("barang_id", barangId)
        .order("tanggal").order("urut").order("harga").order("ref").range(a, b),
    );
    let saldoAwal = 0;
    // Satu serah bisa memakai beberapa lapisan seharga: gabungkan jadi satu baris.
    const gabung = new Map<string, Mutasi>();
    for (const x of semua) {
      if (x.tanggal < dari) {
        saldoAwal += x.jumlah;
        continue;
      }
      const k = JSON.stringify([x.tanggal, x.jenis, x.harga, x.keterangan]);
      const ada = gabung.get(k);
      if (ada) {
        ada.jumlah += x.jumlah;
        ada.rusak += x.rusak;
      } else gabung.set(k, { ...x });
    }
    let saldo = saldoAwal;
    const baris = [...gabung.values()].map((x) => {
      saldo += x.jumlah;
      return {
        tanggal: x.tanggal, jenis: x.jenis, harga: x.harga, keterangan: x.keterangan ?? "",
        masuk: Math.max(x.jumlah, 0), keluar: Math.max(-x.jumlah, 0),
        // Ditandai rusak/usang: barang masih ada, jadi saldo tidak berubah.
        ditandai: x.jenis === "RUSAK" || x.jenis === "USANG" ? x.rusak : 0,
        saldo,
      };
    });
    const ttd = await ttdLaporan();
    if (q.get("xlsx") === "1") {
      const brg = await sb.from("barang").select("nama, satuan").eq("barang_id", barangId).maybeSingle();
      if (brg.error) throw new Error(brg.error.message);
      if (!brg.data) return galat("Barang tidak ditemukan. Muat ulang halaman.", 404);
      return jawabExcel(excelKartu(brg.data, dari, sampai, saldoAwal, baris, ttd), `Kartu Stok ${brg.data.nama} ${dari} sd ${sampai}`);
    }
    return NextResponse.json({ saldo_awal: saldoAwal, baris, ttd });
  } catch (e) {
    console.error("[persediaan/kartu]", e);
    return galat("Gagal memuat kartu stok. Coba lagi.", 500);
  }
}
