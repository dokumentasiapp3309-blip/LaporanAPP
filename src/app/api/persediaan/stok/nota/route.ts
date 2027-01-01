import { NextResponse } from "next/server";
import { catatAudit } from "@/lib/audit";
import { galat } from "@/lib/persediaan/permintaan";
import { bulat, tanggalSah, wajibPengelola } from "@/lib/persediaan/serah";
import { getSupabaseAdmin } from "@/lib/supabase";
import { RE_UUID } from "@/lib/validators";

const PESAN: Record<string, [string, number]> = {
  TERKUNCI_OPNAME: ["Tanggal ini sudah dikunci opname. Isi tanggal sesudah tanggal opname.", 400],
  SUDAH_TERSIMPAN: ["Nota ini tampaknya sudah tersimpan. Periksa di halaman Stok sebelum mengisi lagi.", 409],
  BARANG_TIDAK_AKTIF: ["Ada barang yang sudah tidak aktif. Muat ulang halaman.", 409],
};

const uuid = (v: unknown): v is string => typeof v === "string" && RE_UUID.test(v);

/** POST {tanggal,keterangan,items:[{stok_id,barang_id,jumlah,harga}]} -> {ok:true}. Semua masuk atau tidak sama sekali. */
export async function POST(req: Request) {
  const akses = await wajibPengelola();
  if (akses instanceof NextResponse) return akses;
  const b = ((await req.json().catch(() => null)) ?? {}) as Record<string, unknown>;
  const keterangan = typeof b.keterangan === "string" ? b.keterangan.trim().slice(0, 200) : "";
  const items = (Array.isArray(b.items) ? b.items : []) as Record<string, unknown>[];
  if (!tanggalSah(b.tanggal)) return galat("Isi tanggal masuk yang benar, paling lambat hari ini.", 400);
  if (items.length === 0 || items.length > 100) return galat("Isi 1 sampai 100 baris barang.", 400);
  if (!items.every((x) => uuid(x?.stok_id) && uuid(x.barang_id) && bulat(x.jumlah, 1, 1_000_000) && bulat(x.harga, 0, 1_000_000_000))) {
    return galat("Periksa isian: setiap baris perlu barang, jumlah, dan harga berupa angka bulat.", 400);
  }
  const bersih = items.map(({ stok_id, barang_id, jumlah, harga }) => ({ stok_id, barang_id, jumlah: jumlah as number, harga: harga as number }));

  const { error } = await getSupabaseAdmin().rpc("stok_masuk_nota", { p_tanggal: b.tanggal, p_ket: keterangan, p_items: bersih });
  if (error) {
    const kode = Object.keys(PESAN).find((k) => error.message.includes(k));
    if (kode) return galat(...PESAN[kode]);
    console.error("[persediaan/stok/nota] simpan", error);
    return galat("Nota gagal disimpan. Coba lagi.", 500);
  }
  const total = bersih.reduce((n, x) => n + x.jumlah * x.harga, 0);
  catatAudit(req, {
    userId: akses.userId,
    aksi: "PERSEDIAAN_STOK_MASUK",
    entitas: "stok_masuk",
    ringkasan: `Stok masuk satu nota: ${bersih.length} barang, Rp${total.toLocaleString("id-ID")}`,
    metadata: { tanggal: b.tanggal, keterangan, items: bersih },
  });
  return NextResponse.json({ ok: true });
}
