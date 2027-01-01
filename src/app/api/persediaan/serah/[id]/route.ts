import { NextResponse } from "next/server";
import { catatAudit } from "@/lib/audit";
import { galat } from "@/lib/persediaan/permintaan";
import { namaPembatal, stokDanMenunggu, wajibPengelola } from "@/lib/persediaan/serah";
import { getSupabaseAdmin } from "@/lib/supabase";
import { RE_UUID } from "@/lib/validators";

type Ctx = { params: Promise<{ id: string }> };
const TIDAK_ADA = "Pengajuan tidak ditemukan. Muat ulang antrean.";

const PESAN: Record<string, [string, number]> = {
  TIDAK_BISA_DISERAHKAN: ["Pengajuan ini sudah diserahkan atau dibatalkan. Muat ulang antrean.", 409],
  ITEM_TIDAK_COCOK: ["Isi pengajuan sudah diubah pemohon. Muat ulang, lalu periksa lagi.", 409],
  JUMLAH_TIDAK_SAH: ["Jumlah diserahkan harus 0 sampai jumlah diminta. Periksa isiannya.", 400],
  STOK_KURANG: ["Stok tidak cukup. Muat ulang, lalu kurangi jumlah diserahkan.", 409],
  SERAH_KOSONG: ["Semua jumlah 0. Isi minimal satu barang, atau batalkan pengajuan.", 400],
  TIDAK_BISA_DIBATALKAN: ["Penyerahan ini sudah dibatalkan atau belum dilakukan. Muat ulang antrean.", 409],
  TANGGAL_TIDAK_SAH: ["Tanggal serah tidak boleh sebelum tanggal pengajuan atau setelah hari ini.", 400],
  TERKUNCI_OPNAME: ["Tanggal ini sudah dikunci opname. Pakai tanggal sesudah tanggal opname.", 409],
};

function galatRpc(error: { message: string }) {
  const kode = Object.keys(PESAN).find((k) => error.message.includes(k));
  if (kode) return galat(...PESAN[kode]);
  console.error("[persediaan/serah/id] rpc", error);
  return galat("Gagal menyimpan. Coba lagi.", 500);
}

/** Akses + id sah, atau respons penolakan. */
async function awal(params: Ctx["params"]) {
  const akses = await wajibPengelola();
  if (akses instanceof NextResponse) return akses;
  const { id } = await params;
  return RE_UUID.test(id) ? { akses, id } : galat(TIDAK_ADA, 404);
}

/** Nomor dan isi pengajuan, untuk ringkasan log. */
async function untukLog(id: string) {
  const { data, error } = await getSupabaseAdmin()
    .from("permintaan")
    .select("nomor, tanggal_serah, permintaan_item(nama, jumlah_diminta, jumlah_diserahkan)")
    .eq("permintaan_id", id)
    .maybeSingle();
  if (error) console.error("[persediaan/serah/id] log", error);
  return data;
}

export async function GET(_req: Request, { params }: Ctx) {
  const a = await awal(params);
  if (a instanceof NextResponse) return a;
  const sb = getSupabaseAdmin();
  try {
    const [p, items] = await Promise.all([
      sb.from("permintaan").select("*").eq("permintaan_id", a.id).maybeSingle(),
      sb.from("permintaan_item").select("item_id, barang_id, nama, satuan, jumlah_diminta, jumlah_diserahkan")
        .eq("permintaan_id", a.id).order("urutan"),
    ]);
    if (p.error || items.error) throw new Error((p.error ?? items.error)?.message);
    if (!p.data) return galat(TIDAK_ADA, 404);
    const { stok, menunggu } = await stokDanMenunggu((items.data ?? []).map((i) => i.barang_id));
    return NextResponse.json({
      permintaan: { ...p.data, dibatalkan_nama: await namaPembatal(p.data.dibatalkan_oleh) },
      // menunggu = total diminta semua pengajuan DIAJUKAN, termasuk yang ini.
      items: (items.data ?? []).map((i) => ({ ...i, stok: stok.get(i.barang_id) ?? 0, menunggu: menunggu.get(i.barang_id) ?? 0 })),
    });
  } catch (e) {
    console.error("[persediaan/serah/id]", e);
    return galat("Gagal memuat pengajuan. Coba lagi.", 500);
  }
}

/** Konfirmasi serah: stok berkurang di sini. */
export async function POST(req: Request, { params }: Ctx) {
  const a = await awal(params);
  if (a instanceof NextResponse) return a;
  const b = (await req.json().catch(() => null)) as { tanggal?: unknown; items?: unknown } | null;
  const tanggal = typeof b?.tanggal === "string" ? b.tanggal : "";
  const d = new Date(`${tanggal}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(tanggal) || Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== tanggal) {
    return galat("Isi tanggal serah dengan benar.", 400);
  }
  const items = Array.isArray(b?.items) ? (b.items as { item_id?: unknown; jumlah?: unknown }[]) : [];
  if (items.length === 0 || items.length > 100) return galat(...PESAN.ITEM_TIDAK_COCOK);
  const bersih: { item_id: string; jumlah: number }[] = [];
  for (const it of items) {
    const itemId = typeof it?.item_id === "string" ? it.item_id.toLowerCase() : "";
    const jumlah = it?.jumlah;
    if (!RE_UUID.test(itemId)) return galat(...PESAN.ITEM_TIDAK_COCOK);
    if (typeof jumlah !== "number" || !Number.isInteger(jumlah) || jumlah < 0 || jumlah > 1_000_000) {
      return galat(...PESAN.JUMLAH_TIDAK_SAH);
    }
    bersih.push({ item_id: itemId, jumlah });
  }

  const { error } = await getSupabaseAdmin().rpc("serahkan_permintaan", {
    p_id: a.id, p_oleh: a.akses.userId, p_tanggal: tanggal, p_items: bersih,
  });
  if (error) return galatRpc(error);

  const log = await untukLog(a.id);
  catatAudit(req, {
    userId: a.akses.userId, aksi: "PERSEDIAAN_SERAH", entitas: "permintaan", entitasId: a.id,
    ringkasan: `Serahkan barang ${log?.nomor ?? a.id} (tanggal ${tanggal})`,
    metadata: log?.permintaan_item, maksMetadata: 12000,
  });
  return NextResponse.json({ ok: true });
}

/** Batalkan serah: stok kembali, status DIAJUKAN. */
export async function DELETE(req: Request, { params }: Ctx) {
  const a = await awal(params);
  if (a instanceof NextResponse) return a;
  const log = await untukLog(a.id); // dibaca dulu: jumlah diserahkan dikosongkan oleh rpc
  const { error } = await getSupabaseAdmin().rpc("batal_serah", { p_id: a.id });
  if (error?.message.includes("TERKUNCI_OPNAME")) return galat("Penyerahan ini sudah masuk opname yang selesai, jadi tidak bisa dibatalkan.", 409);
  if (error) return galatRpc(error);
  catatAudit(req, {
    userId: a.akses.userId, aksi: "PERSEDIAAN_BATAL_SERAH", entitas: "permintaan", entitasId: a.id,
    ringkasan: `Batalkan serah ${log?.nomor ?? a.id}`,
    metadata: log, maksMetadata: 12000,
  });
  return NextResponse.json({ ok: true });
}

/** Pengelola membatalkan pengajuan yang masih DIAJUKAN. Alasan wajib. */
export async function PATCH(req: Request, { params }: Ctx) {
  const a = await awal(params);
  if (a instanceof NextResponse) return a;
  const b = (await req.json().catch(() => null)) as { aksi?: unknown; alasan?: unknown } | null;
  if (b?.aksi !== "BATALKAN_PENGAJUAN") return galat("Aksi tidak dikenal. Muat ulang halaman.", 400);
  const alasan = typeof b.alasan === "string" ? b.alasan.trim().slice(0, 200) : "";
  if (!alasan) return galat("Isi alasan pembatalan.", 400);
  const kini = new Date().toISOString();
  const { data, error } = await getSupabaseAdmin()
    .from("permintaan")
    .update({ status: "BATAL", diubah_at: kini, dibatalkan_at: kini, dibatalkan_oleh: a.akses.userId, alasan_batal: alasan })
    .eq("permintaan_id", a.id)
    .eq("status", "DIAJUKAN")
    .select("nomor");
  if (error) return galatRpc(error);
  if (!data?.length) return galat("Pengajuan ini sudah diserahkan atau dibatalkan. Muat ulang antrean.", 409);
  catatAudit(req, {
    userId: a.akses.userId, aksi: "PERSEDIAAN_BATAL_PENGAJUAN", entitas: "permintaan", entitasId: a.id,
    ringkasan: `Batalkan pengajuan ${data[0].nomor}`,
    metadata: { alasan },
  });
  return NextResponse.json({ ok: true });
}
