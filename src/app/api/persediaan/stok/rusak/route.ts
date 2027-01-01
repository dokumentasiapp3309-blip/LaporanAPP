import { NextResponse } from "next/server";
import { catatAudit } from "@/lib/audit";
import { galat } from "@/lib/persediaan/permintaan";
import { bulat, tanggalSah, wajibPengelola } from "@/lib/persediaan/serah";
import { getSupabaseAdmin } from "@/lib/supabase";
import { RE_UUID } from "@/lib/validators";

const bacaIsi = async (req: Request) => ((await req.json().catch(() => null)) ?? {}) as Record<string, unknown>;

/** POST -> tandai rusak/usang dari satu lapisan (rpc tandai_rusak). */
export async function POST(req: Request) {
  const akses = await wajibPengelola();
  if (akses instanceof NextResponse) return akses;
  const b = await bacaIsi(req);
  const { stok_id, jenis, jumlah, tanggal } = b;
  const keterangan = typeof b.keterangan === "string" ? b.keterangan.trim().slice(0, 200) : "";
  if (typeof stok_id !== "string" || !RE_UUID.test(stok_id)) return galat("Lapisan stok tidak dikenali. Muat ulang halaman.", 400);
  if (jenis !== "RUSAK" && jenis !== "USANG") return galat("Pilih jenis: Rusak atau Usang.", 400);
  if (!bulat(jumlah, 1, 1_000_000)) return galat("Jumlah harus angka bulat minimal 1.", 400);
  if (!tanggalSah(tanggal)) return galat("Isi tanggal yang benar, paling lambat hari ini.", 400);

  const sb = getSupabaseAdmin();
  const lapisan = await sb.from("stok_masuk").select("tanggal, harga, barang(nama, satuan)").eq("stok_id", stok_id).maybeSingle();
  if (lapisan.error) {
    console.error("[persediaan/stok/rusak] baca", lapisan.error);
    return galat("Gagal membaca stok. Coba lagi.", 500);
  }
  if (!lapisan.data) return galat("Lapisan stok tidak ditemukan. Muat ulang halaman.", 409);
  if (tanggal < lapisan.data.tanggal) return galat("Tanggal tidak boleh sebelum tanggal barang masuk.", 400);

  const { data, error } = await sb.rpc("tandai_rusak", {
    p_stok_id: stok_id, p_jenis: jenis, p_jumlah: jumlah, p_tanggal: tanggal, p_ket: keterangan || null, p_oleh: akses.userId,
  });
  if (error) {
    if (error.message.includes("TERKUNCI_OPNAME")) return galat("Tanggal ini sudah dikunci opname. Isi tanggal sesudah tanggal opname.", 400);
    if (error.message.includes("STOK_KURANG")) return galat("Sisa lapisan ini sudah berkurang. Periksa sisa terbaru, lalu sesuaikan jumlahnya.", 409);
    console.error("[persediaan/stok/rusak] simpan", error);
    return galat("Gagal mencatat. Periksa daftar rusak/usang dulu, lalu coba lagi.", 500);
  }

  const barang = lapisan.data.barang as unknown as { nama: string; satuan: string };
  catatAudit(req, {
    userId: akses.userId,
    aksi: "PERSEDIAAN_RUSAK",
    entitas: "stok_rusak",
    entitasId: String(data),
    ringkasan: `${jenis === "RUSAK" ? "Rusak" : "Usang"} ${barang.nama}: ${jumlah} ${barang.satuan} @ Rp${Number(lapisan.data.harga).toLocaleString("id-ID")}`,
    metadata: { stok_id, jenis, jumlah, tanggal, keterangan },
  });
  return NextResponse.json({ id: data });
}

/** DELETE {rusak_id} -> batalkan catatan, stok kembali (rpc batal_rusak). */
export async function DELETE(req: Request) {
  const akses = await wajibPengelola();
  if (akses instanceof NextResponse) return akses;
  const { rusak_id } = await bacaIsi(req);
  if (typeof rusak_id !== "string" || !RE_UUID.test(rusak_id)) return galat("Catatan tidak dikenali. Muat ulang halaman.", 400);

  const { error } = await getSupabaseAdmin().rpc("batal_rusak", { p_rusak_id: rusak_id });
  if (error) {
    if (error.message.includes("TERKUNCI_OPNAME")) return galat("Catatan ini sudah masuk opname yang selesai, jadi tidak bisa dibatalkan.", 409);
    if (error.message.includes("TIDAK_BISA_DIBATALKAN")) return galat("Catatan ini sudah dibatalkan, sudah dihapus, atau tidak ada. Muat ulang halaman.", 409);
    console.error("[persediaan/stok/rusak] batal", error);
    return galat("Gagal membatalkan. Coba lagi.", 500);
  }
  catatAudit(req, { userId: akses.userId, aksi: "PERSEDIAAN_BATAL_RUSAK", entitas: "stok_rusak", entitasId: rusak_id, ringkasan: "Membatalkan catatan rusak/usang" });
  return NextResponse.json({ ok: true });
}
