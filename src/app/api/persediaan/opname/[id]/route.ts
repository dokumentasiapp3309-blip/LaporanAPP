import { NextResponse } from "next/server";
import { catatAudit } from "@/lib/audit";
import { galatOpname, OPNAME_TIDAK_ADA } from "@/lib/persediaan/opname";
import { galat } from "@/lib/persediaan/permintaan";
import { bulat, wajibPengelola } from "@/lib/persediaan/serah";
import { identitasKantor } from "@/lib/persediaan/ttd";
import { getSupabaseAdmin } from "@/lib/supabase";
import { ambilSemua } from "@/lib/supabase-util";
import { RE_UUID } from "@/lib/validators";

type Ctx = { params: Promise<{ id: string }> };

/** Akses + id sah, atau respons penolakan. */
async function awal(params: Ctx["params"]) {
  const akses = await wajibPengelola();
  if (akses instanceof NextResponse) return akses;
  const { id } = await params;
  return RE_UUID.test(id) ? { akses, id } : galat(OPNAME_TIDAK_ADA, 404);
}

const bacaIsi = async (req: Request) => ((await req.json().catch(() => null)) ?? {}) as Record<string, unknown>;

/** GET -> {opname, items, kode_kantor}. */
export async function GET(_req: Request, { params }: Ctx) {
  const a = await awal(params);
  if (a instanceof NextResponse) return a;
  try {
    const sb = getSupabaseAdmin();
    const [o, items] = await Promise.all([
      sb.from("opname").select("*").eq("opname_id", a.id).maybeSingle(),
      ambilSemua<unknown>((x, y) =>
        sb.from("opname_item")
          .select("barang_id, harga, nama, satuan, kelompok, buku_siap, buku_rusak, buku_usang, fisik_siap, fisik_rusak, fisik_usang, alasan")
          .eq("opname_id", a.id).order("kelompok").order("nama").order("harga").order("barang_id").range(x, y),
      ),
    ]);
    if (o.error) throw new Error(o.error.message);
    if (!o.data) return galat(OPNAME_TIDAK_ADA, 404);
    return NextResponse.json({ opname: o.data, items, kode_kantor: (await identitasKantor()).kode_kantor });
  } catch (e) {
    console.error("[persediaan/opname/id]", e);
    return galat("Gagal memuat opname. Coba lagi.", 500);
  }
}

const FISIK = ["fisik_siap", "fisik_rusak", "fisik_usang"] as const;

/** PUT {items} -> simpan draf (boleh sebagian baris). null = belum dihitung. */
export async function PUT(req: Request, { params }: Ctx) {
  const a = await awal(params);
  if (a instanceof NextResponse) return a;
  const { items } = await bacaIsi(req);
  if (!Array.isArray(items) || items.length === 0 || items.length > 2000) {
    return galat("Tidak ada isian yang bisa disimpan. Muat ulang halaman.", 400);
  }
  const bersih: Record<string, unknown>[] = [];
  for (const it of items as Record<string, unknown>[]) {
    if (typeof it?.barang_id !== "string" || !RE_UUID.test(it.barang_id) || !bulat(it.harga, 0, 1_000_000_000)) {
      return galatOpname({ message: "ITEM_TIDAK_COCOK" });
    }
    if (FISIK.some((k) => it[k] !== null && !bulat(it[k], 0, 10_000_000))) return galatOpname({ message: "JUMLAH_TIDAK_SAH" });
    bersih.push({
      barang_id: it.barang_id, harga: it.harga,
      fisik_siap: it.fisik_siap, fisik_rusak: it.fisik_rusak, fisik_usang: it.fisik_usang,
      alasan: typeof it.alasan === "string" ? it.alasan.trim().slice(0, 200) : "",
    });
  }
  const { error } = await getSupabaseAdmin().rpc("simpan_opname", { p_id: a.id, p_items: bersih });
  if (error) return galatOpname(error);
  return NextResponse.json({ ok: true });
}

/** POST {nomor_ba, tanggal_ttd} -> selesaikan; stok disesuaikan. */
export async function POST(req: Request, { params }: Ctx) {
  const a = await awal(params);
  if (a instanceof NextResponse) return a;
  const b = await bacaIsi(req);
  const nomor = typeof b.nomor_ba === "string" ? b.nomor_ba.trim().slice(0, 100) : "";
  const ttd = typeof b.tanggal_ttd === "string" ? b.tanggal_ttd : "";
  if (!nomor) return galatOpname({ message: "NOMOR_KOSONG" });
  // Boleh tanggal mendatang, jadi tidak memakai tanggalSah().
  const d = new Date(`${ttd}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ttd) || Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== ttd) {
    return galat("Isi tanggal tanda tangan dengan benar.", 400);
  }

  const { data, error } = await getSupabaseAdmin().rpc("selesaikan_opname", { p_id: a.id, p_nomor: nomor, p_tanggal_ttd: ttd });
  if (error) return galatOpname(error, { TANGGAL_TIDAK_SAH: "Tanggal tanda tangan tidak boleh sebelum tanggal opname." });
  if (data === "STOK_BERUBAH") return galat("Stok berubah sejak draf dibuat. Angka buku sudah diperbarui; muat ulang lalu periksa selisihnya.", 409);

  // Dicatat di log: semua baris yang selisih beserta alasannya.
  const { data: item, error: e } = await getSupabaseAdmin().from("opname_item")
    .select("nama, harga, buku_siap, buku_rusak, buku_usang, fisik_siap, fisik_rusak, fisik_usang, alasan")
    .eq("opname_id", a.id).not("alasan", "is", null);
  if (e) console.error("[persediaan/opname/id] log", e);
  catatAudit(req, {
    userId: a.akses.userId, aksi: "PERSEDIAAN_OPNAME_SELESAI", entitas: "opname", entitasId: a.id,
    ringkasan: `Selesaikan opname, BA ${nomor}`,
    metadata: item, maksMetadata: 12000,
  });
  return NextResponse.json({ ok: true });
}

/** DELETE -> batalkan draf, atau opname selesai yang terakhir (penyesuaian dikembalikan). */
export async function DELETE(req: Request, { params }: Ctx) {
  const a = await awal(params);
  if (a instanceof NextResponse) return a;
  const { error } = await getSupabaseAdmin().rpc("batal_opname", { p_id: a.id });
  if (error) return galatOpname(error);
  catatAudit(req, {
    userId: a.akses.userId, aksi: "PERSEDIAAN_OPNAME_BATAL", entitas: "opname", entitasId: a.id,
    ringkasan: "Batalkan opname",
  });
  return NextResponse.json({ ok: true });
}
