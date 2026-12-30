import { NextRequest, NextResponse } from "next/server";
import { getKegiatanHak, requireSession } from "@/lib/auth";
import { catatAudit } from "@/lib/audit";
import { ambilProgresKegiatan } from "@/lib/progres-data";
import type { CatatanSelesai, InfoSelesai } from "@/lib/kegiatan-selesai";
import { periksaAlasan } from "@/lib/kegiatan-selesai";
import { getSupabaseAdmin } from "@/lib/supabase";
import { idPengguna } from "@/lib/supabase-util";
import { RE_UUID } from "@/lib/validators";

/**
 * GET  -> InfoSelesai: status, tahap yang belum lengkap, dan catatan penutupan. Admin, Viewer, Ketua Tim.
 * POST {aksi:"SELESAI", alasan:{ "<tahap>": "..." }} | {aksi:"BATAL_SELESAI"}. Admin/Ketua Tim (bisaKelolaTim).
 */
type Ctx = { params: Promise<{ id: string }> };
const galat = (status: number, error: string) => NextResponse.json({ error }, { status });

async function akses(ctx: Ctx) {
  const { id } = await ctx.params;
  if (!RE_UUID.test(id)) return galat(404, "Kegiatan tidak ditemukan.");
  let userId: string | null;
  try {
    userId = idPengguna(await requireSession());
  } catch (e) {
    return e instanceof Error && e.message === "FORBIDDEN" ? galat(403, "Akses ditolak.") : galat(401, "Sesi berakhir. Silakan login ulang.");
  }
  const h = userId ? await getKegiatanHak(userId, id) : null;
  if (!userId || !h) return galat(404, "Kegiatan tidak ditemukan.");
  return { id, userId, h };
}

async function belumLengkap(id: string) {
  const p = (await ambilProgresKegiatan([id]))[id];
  if (!p) throw new Error("Progres tidak terhitung.");
  return {
    persen: p.persen_total,
    tahap: p.tahap
      .filter((t) => t.status === "BELUM" || t.status === "SEBAGIAN")
      .map((t) => ({ tahap: t.tahap, nama: t.nama, persen: t.persen, kurang: t.items.filter((i) => !(i.total > 0 && i.selesai >= i.total)).map((i) => i.label) })),
  };
}

export async function GET(_req: NextRequest, ctx: Ctx) {
  try {
    const a = await akses(ctx);
    if (a instanceof NextResponse) return a;
    const { id, h } = a;
    if (!h.isAdmin && !h.isViewer && !h.hak.bisaKelolaTim && !h.hak.peranSaya.includes("Ketua Tim")) return galat(403, "Akses ditolak.");

    const sb = getSupabaseAdmin();
    const [{ data, error }, progres, menunggu] = await Promise.all([
      sb.from("kegiatan").select("catatan_selesai").eq("kegiatan_id", id).maybeSingle(),
      belumLengkap(id),
      sb.from("laporan_perjadin").select("perjadin_id", { count: "exact", head: true }).eq("kegiatan_id", id).eq("status_laporan", "DIAJUKAN"),
    ]);
    if (error || menunggu.error) throw new Error((error ?? menunggu.error)?.message);
    const info: InfoSelesai = {
      status: String(h.kegiatan.status_kegiatan),
      ...progres,
      menunggu: menunggu.count ?? 0,
      catatan: (data?.catatan_selesai as CatatanSelesai | null) ?? null,
    };
    return NextResponse.json(info);
  } catch (e) {
    console.error("[GET selesai]", e);
    return galat(500, "Gagal memuat data penutupan kegiatan.");
  }
}

export async function POST(req: NextRequest, ctx: Ctx) {
  try {
    const a = await akses(ctx);
    if (a instanceof NextResponse) return a;
    const { id, userId, h } = a;
    if (!h.hak.bisaKelolaTim) return galat(403, "Hanya Ketua Tim atau Admin yang dapat mengubah status selesai.");

    const body = (await req.json().catch(() => null)) as { aksi?: unknown; alasan?: unknown } | null;
    const aksi = body?.aksi;
    if (aksi !== "SELESAI" && aksi !== "BATAL_SELESAI") return galat(422, "Aksi tidak dikenal.");

    const sb = getSupabaseAdmin();
    let catatan: CatatanSelesai | null = null;
    let lama: unknown = null;
    if (aksi === "SELESAI") {
      const { persen, tahap } = await belumLengkap(id);
      const cek = periksaAlasan(tahap, body?.alasan);
      if (cek.galat) return galat(422, cek.galat);
      const { data: u, error } = await sb.from("users").select("nama_lengkap").eq("user_id", userId).maybeSingle();
      if (error) throw new Error(error.message);
      catatan = { oleh: String(u?.nama_lengkap ?? "-"), pada: new Date().toISOString(), persen, tahap: cek.tahap };
    } else {
      const { data, error } = await sb.from("kegiatan").select("catatan_selesai").eq("kegiatan_id", id).maybeSingle();
      if (error) throw new Error(error.message);
      lama = data?.catatan_selesai ?? null;
    }

    // Syarat status asal dipasang di UPDATE agar dua klik bersamaan tidak saling menimpa.
    const { data, error } = await sb
      .from("kegiatan")
      .update({ status_kegiatan: aksi === "SELESAI" ? "SELESAI" : "AKTIF", catatan_selesai: catatan })
      .eq("kegiatan_id", id)
      .eq("status_kegiatan", aksi === "SELESAI" ? "AKTIF" : "SELESAI")
      .select("kegiatan_id");
    if (error) throw new Error(error.message);
    if (!data?.length) return galat(409, aksi === "SELESAI" ? "Hanya kegiatan berstatus Aktif yang dapat ditandai selesai." : "Kegiatan tidak berstatus Selesai.");

    catatAudit(req, {
      userId,
      aksi: aksi === "SELESAI" ? "KEGIATAN_SELESAI" : "KEGIATAN_BATAL_SELESAI",
      entitas: "kegiatan",
      entitasId: id,
      kegiatanId: id,
      ringkasan: aksi === "SELESAI" ? "Tandai kegiatan selesai" : "Batalkan status selesai",
      maksMetadata: 12000,
      metadata: aksi === "SELESAI" ? { catatan: JSON.stringify(catatan) } : { catatan_sebelumnya: JSON.stringify(lama) },
    });
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("[POST selesai]", e);
    return galat(500, "Gagal menyimpan status kegiatan.");
  }
}
