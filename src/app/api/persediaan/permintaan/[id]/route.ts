import { NextResponse } from "next/server";
import { galat, simpanPermintaan, wajibAkses } from "@/lib/persediaan/permintaan";
import { namaPembatal } from "@/lib/persediaan/serah";
import { identitasKantor } from "@/lib/persediaan/ttd";
import { getSupabaseAdmin } from "@/lib/supabase";
import { RE_UUID } from "@/lib/validators";

type Ctx = { params: Promise<{ id: string }> };
const TIDAK_ADA = "Pengajuan tidak ditemukan. Muat ulang riwayat.";

/** Detail + penandatangan. Hanya pemilik atau pengelola. */
export async function GET(_req: Request, { params }: Ctx) {
  const akses = await wajibAkses();
  if (akses instanceof NextResponse) return akses;
  const { id } = await params;
  if (!RE_UUID.test(id)) return galat(TIDAK_ADA, 404);
  const sb = getSupabaseAdmin();
  try {
    const p = await sb.from("permintaan").select("*").eq("permintaan_id", id).maybeSingle();
    if (p.error) throw new Error(p.error.message);
    if (!p.data || (p.data.pemohon_id !== akses.userId && !akses.pengelola)) return galat(TIDAK_ADA, 404);
    const [items, atur] = await Promise.all([
      sb.from("permintaan_item").select("*").eq("permintaan_id", id).order("urutan"),
      sb.from("pengaturan_persediaan").select("pengelola_ttd_id, kasubbag_id").eq("id", 1).maybeSingle(),
    ]);
    if (items.error || atur.error) throw new Error((items.error ?? atur.error)?.message);

    const ids = [atur.data?.pengelola_ttd_id, atur.data?.kasubbag_id].filter((x): x is string => !!x && RE_UUID.test(x));
    const orang = new Map<string, { nama: string; nip: string }>();
    if (ids.length) {
      // Penandatangan nonaktif tidak dikirim (null) agar tidak tercetak.
      const u = await sb.from("users").select("user_id, nama_lengkap, id_pegawai").in("user_id", ids).eq("is_aktif", true);
      if (u.error) throw new Error(u.error.message);
      for (const x of u.data ?? []) orang.set(String(x.user_id), { nama: x.nama_lengkap, nip: x.id_pegawai ?? "" });
    }
    return NextResponse.json({
      permintaan: { ...p.data, dibatalkan_nama: await namaPembatal(p.data.dibatalkan_oleh) },
      items: items.data ?? [],
      kantor: await identitasKantor(),
      ttd: {
        pengelola: orang.get(atur.data?.pengelola_ttd_id ?? "") ?? null,
        kasubbag: orang.get(atur.data?.kasubbag_id ?? "") ?? null,
      },
    });
  } catch (e) {
    console.error("[persediaan/permintaan/id]", e);
    return galat("Gagal memuat pengajuan. Coba lagi.", 500);
  }
}

/** Ubah: kepemilikan dan status DIAJUKAN diperiksa di dalam rpc. */
export async function PUT(req: Request, { params }: Ctx) {
  const akses = await wajibAkses();
  if (akses instanceof NextResponse) return akses;
  const { id } = await params;
  if (!RE_UUID.test(id)) return galat(TIDAK_ADA, 404);
  return simpanPermintaan(req, akses.userId, id);
}

/** Batalkan (bukan hapus): hanya pemilik, hanya DIAJUKAN. Body { alasan? }. */
export async function DELETE(req: Request, { params }: Ctx) {
  const akses = await wajibAkses();
  if (akses instanceof NextResponse) return akses;
  const { id } = await params;
  if (!RE_UUID.test(id)) return galat(TIDAK_ADA, 404);
  const b = (await req.json().catch(() => null)) as { alasan?: unknown } | null;
  const alasan = typeof b?.alasan === "string" ? b.alasan.trim().slice(0, 200) : "";
  const kini = new Date().toISOString();
  const { data, error } = await getSupabaseAdmin()
    .from("permintaan")
    .update({ status: "BATAL", diubah_at: kini, dibatalkan_at: kini, dibatalkan_oleh: akses.userId, alasan_batal: alasan || null })
    .eq("permintaan_id", id)
    .eq("pemohon_id", akses.userId)
    .eq("status", "DIAJUKAN")
    .select("permintaan_id");
  if (error) {
    console.error("[persediaan/permintaan/id] batal", error);
    return galat("Gagal membatalkan. Coba lagi.", 500);
  }
  if (!data?.length) return galat("Pengajuan ini tidak bisa dibatalkan (sudah diserahkan, sudah batal, atau bukan milik Anda). Muat ulang riwayat.", 409);
  return NextResponse.json({ ok: true });
}
