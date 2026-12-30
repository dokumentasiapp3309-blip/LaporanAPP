import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { getSupabaseAdmin } from "@/lib/supabase";
import {
  KATEGORI_NILAI,
  RE_UUID,
  SKALA_MAX,
  SKALA_MIN,
  TARGET_PERAN,
  validateIndikatorInput,
} from "@/lib/validators";
import { catatAudit } from "@/lib/audit";

/**
 * P2.5 — CRUD master_indikator_nilai GLOBAL (kegiatan_id IS NULL), khusus ADMIN.
 * Skala dikunci 1-10, bobot sama. Tidak ada hapus (soft delete lewat is_aktif).
 * GET ?target_peran=PETUGAS|PENGAWAS&kategori=PENILAIAN|SUPERVISI&aktif=true|false -> { items[] }
 * POST body { target_peran, kategori, pertanyaan, urutan?, is_aktif? } -> 201 { item }
 * PUT  body { indikator_id, ...field sebagian } -> { item }
 *      Pertanyaan/peran/kategori yang sudah dipakai penilaian_detail tidak boleh diubah (409):
 *      nonaktifkan lalu buat indikator baru.
 */

const KOLOM = "indikator_id, target_peran, kategori, pertanyaan, skala_min, skala_max, urutan, is_aktif";

function galat(e: unknown) {
  const m = e instanceof Error ? e.message : "";
  if (m === "UNAUTHORIZED") return NextResponse.json({ error: "Sesi berakhir. Silakan login ulang." }, { status: 401 });
  if (m === "MUST_CHANGE_PASSWORD") return NextResponse.json({ error: "Ganti password terlebih dahulu." }, { status: 403 });
  if (m === "FORBIDDEN") return NextResponse.json({ error: "Hanya Admin yang dapat mengakses." }, { status: 403 });
  console.error("[admin/indikator]", e);
  return NextResponse.json({ error: "Terjadi kesalahan pada server." }, { status: 500 });
}

async function bacaJson(req: Request): Promise<Record<string, unknown> | null> {
  try {
    const j = await req.json();
    return j && typeof j === "object" ? (j as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

interface BarisKelompok {
  indikator_id: string;
  pertanyaan: string;
  urutan: number | null;
}

async function barisSekelompok(peran: string, kategori: string, kecualiId?: string): Promise<BarisKelompok[]> {
  const { data, error } = await getSupabaseAdmin()
    .from("master_indikator_nilai")
    .select("indikator_id, pertanyaan, urutan")
    .is("kegiatan_id", null)
    .eq("target_peran", peran)
    .eq("kategori", kategori);
  if (error) throw error;
  return ((data ?? []) as BarisKelompok[]).filter((r) => r.indikator_id !== kecualiId);
}

export async function GET(req: Request) {
  try {
    await requireAdmin();
    const sp = new URL(req.url).searchParams;
    const peran = (sp.get("target_peran") ?? "").toUpperCase();
    const kategori = (sp.get("kategori") ?? "").toUpperCase();
    const aktif = sp.get("aktif");

    let q = getSupabaseAdmin().from("master_indikator_nilai").select(KOLOM).is("kegiatan_id", null);
    if ((TARGET_PERAN as readonly string[]).includes(peran)) q = q.eq("target_peran", peran);
    if ((KATEGORI_NILAI as readonly string[]).includes(kategori)) q = q.eq("kategori", kategori);
    if (aktif === "true") q = q.eq("is_aktif", true);
    if (aktif === "false") q = q.eq("is_aktif", false);

    const { data, error } = await q.order("target_peran").order("kategori").order("urutan");
    if (error) throw error;
    return NextResponse.json({ items: data ?? [] });
  } catch (e) {
    return galat(e);
  }
}

export async function POST(req: Request) {
  try {
    const admin = await requireAdmin();
    const body = await bacaJson(req);
    if (!body) return NextResponse.json({ error: "Body permintaan tidak valid." }, { status: 400 });

    const v = validateIndikatorInput(body);
    if (!v.ok) return NextResponse.json({ error: v.errors.join(" "), errors: v.errors }, { status: 400 });
    const d = v.data;

    const lain = await barisSekelompok(d.target_peran, d.kategori);
    if (lain.some((r) => r.pertanyaan.trim().toLowerCase() === d.pertanyaan.toLowerCase())) {
      return NextResponse.json({ error: "Pertanyaan yang sama sudah ada pada peran & kategori ini." }, { status: 409 });
    }
    const urutan = d.urutan ?? lain.reduce((m, r) => Math.max(m, Number(r.urutan ?? 0)), 0) + 1;

    const { data, error } = await getSupabaseAdmin()
      .from("master_indikator_nilai")
      .insert({
        kegiatan_id: null,
        target_peran: d.target_peran,
        kategori: d.kategori,
        pertanyaan: d.pertanyaan,
        skala_min: SKALA_MIN,
        skala_max: SKALA_MAX,
        urutan,
        is_aktif: d.is_aktif,
      })
      .select(KOLOM)
      .single();
    if (error) throw error;
    catatAudit(req, { userId: admin.userId, aksi: "INDIKATOR_TAMBAH", entitas: "master_indikator_nilai", entitasId: data.indikator_id, ringkasan: "Tambah indikator", metadata: data });
    return NextResponse.json({ item: data }, { status: 201 });
  } catch (e) {
    return galat(e);
  }
}

export async function PUT(req: Request) {
  try {
    const admin = await requireAdmin();
    const body = await bacaJson(req);
    const id = typeof body?.indikator_id === "string" ? body.indikator_id : "";
    if (!body || !RE_UUID.test(id)) return NextResponse.json({ error: "indikator_id tidak valid." }, { status: 400 });

    const db = getSupabaseAdmin();
    const { data: lama, error: e1 } = await db
      .from("master_indikator_nilai")
      .select(KOLOM)
      .eq("indikator_id", id)
      .is("kegiatan_id", null)
      .maybeSingle();
    if (e1) throw e1;
    if (!lama) return NextResponse.json({ error: "Indikator global tidak ditemukan." }, { status: 404 });
    const l = lama as { target_peran: string; kategori: string; pertanyaan: string };

    const { indikator_id: _i, ...perubahan } = body;
    void _i;

    // Menonaktifkan saja: tanpa validasi isi dan cek kembar.
    if (Object.keys(perubahan).join() === "is_aktif" && perubahan.is_aktif === false) {
      const { data, error } = await db.from("master_indikator_nilai").update({ is_aktif: false }).eq("indikator_id", id).select(KOLOM).single();
      if (error) throw error;
      catatAudit(req, { userId: admin.userId, aksi: "INDIKATOR_UBAH", entitas: "master_indikator_nilai", entitasId: id, ringkasan: "Nonaktifkan indikator", metadata: { lama, baru: data } });
      return NextResponse.json({ item: data });
    }
    const v = validateIndikatorInput({ ...(lama as Record<string, unknown>), ...perubahan });
    if (!v.ok) return NextResponse.json({ error: v.errors.join(" "), errors: v.errors }, { status: 400 });
    const d = v.data;

    const isiBerubah =
      d.pertanyaan !== l.pertanyaan || d.target_peran !== l.target_peran || d.kategori !== l.kategori;
    if (isiBerubah) {
      const { count, error: e2 } = await db
        .from("penilaian_detail")
        .select("nilai_id", { count: "exact", head: true })
        .eq("indikator_id", id);
      if (e2) throw e2;
      if ((count ?? 0) > 0) {
        return NextResponse.json(
          { error: "Indikator ini sudah dipakai penilaian, isinya tidak boleh diubah. Nonaktifkan lalu buat indikator baru." },
          { status: 409 }
        );
      }
    }

    const lain = await barisSekelompok(d.target_peran, d.kategori, id);
    if (lain.some((r) => r.pertanyaan.trim().toLowerCase() === d.pertanyaan.toLowerCase())) {
      return NextResponse.json({ error: "Pertanyaan yang sama sudah ada pada peran & kategori ini." }, { status: 409 });
    }
    const urutan = d.urutan ?? lain.reduce((m, r) => Math.max(m, Number(r.urutan ?? 0)), 0) + 1;

    const { data, error } = await db
      .from("master_indikator_nilai")
      .update({
        target_peran: d.target_peran,
        kategori: d.kategori,
        pertanyaan: d.pertanyaan,
        urutan,
        is_aktif: d.is_aktif,
      })
      .eq("indikator_id", id)
      .select(KOLOM)
      .single();
    if (error) throw error;
    catatAudit(req, { userId: admin.userId, aksi: "INDIKATOR_UBAH", entitas: "master_indikator_nilai", entitasId: id, ringkasan: "Ubah indikator", metadata: { lama, baru: data } });
    return NextResponse.json({ item: data });
  } catch (e) {
    return galat(e);
  }
}
