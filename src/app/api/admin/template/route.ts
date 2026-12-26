import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { getSupabaseAdmin } from "@/lib/supabase";
import { RE_UUID, validateTemplateDocInput } from "@/lib/validators";
import { catatAudit } from "@/lib/audit";

/**
 * P2.5 — CRUD master_template_doc (khusus ADMIN).
 * Admin menempel LINK atau ID Google Docs; sistem mengurai ID-nya (parseGoogleDocId).
 * GET  -> { items[{template_id, kode_template, nama_template, google_doc_id, daftar_placeholder[], is_aktif}] }
 * POST body { kode_template, nama_template, google_doc_id (link/ID), daftar_placeholder?, is_aktif? } -> 201 { item }
 * PUT  body { template_id, nama_template?, google_doc_id?, daftar_placeholder?, is_aktif? } -> { item }
 *      (kode_template tidak dapat diubah: dipakai kode sebagai kunci.)
 * Tidak ada hapus (soft delete lewat is_aktif). Satu baris per kode_template.
 */

const KOLOM = "template_id, kode_template, nama_template, google_doc_id, daftar_placeholder, is_aktif";

function galat(e: unknown) {
  const m = e instanceof Error ? e.message : "";
  if (m === "UNAUTHORIZED") return NextResponse.json({ error: "Sesi berakhir. Silakan login ulang." }, { status: 401 });
  if (m === "MUST_CHANGE_PASSWORD") return NextResponse.json({ error: "Ganti password terlebih dahulu." }, { status: 403 });
  if (m === "FORBIDDEN") return NextResponse.json({ error: "Hanya Admin yang dapat mengakses." }, { status: 403 });
  console.error("[admin/template]", e);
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

function rapikan(row: Record<string, unknown>) {
  const dp = row.daftar_placeholder;
  return {
    ...row,
    daftar_placeholder: Array.isArray(dp) ? dp.filter((x): x is string => typeof x === "string") : [],
  };
}

interface BarisRingkas {
  template_id: string;
  kode_template: string;
  google_doc_id: string | null;
}

async function semuaRingkas(): Promise<BarisRingkas[]> {
  const { data, error } = await getSupabaseAdmin().from("master_template_doc").select("template_id, kode_template, google_doc_id");
  if (error) throw error;
  return (data ?? []) as BarisRingkas[];
}

export async function GET() {
  try {
    await requireAdmin();
    const { data, error } = await getSupabaseAdmin().from("master_template_doc").select(KOLOM).order("kode_template");
    if (error) throw error;
    return NextResponse.json({ items: (data ?? []).map((r) => rapikan(r as Record<string, unknown>)) });
  } catch (e) {
    return galat(e);
  }
}

export async function POST(req: Request) {
  try {
    const admin = await requireAdmin();
    const body = await bacaJson(req);
    if (!body) return NextResponse.json({ error: "Body permintaan tidak valid." }, { status: 400 });

    const v = validateTemplateDocInput(body);
    if (!v.ok) return NextResponse.json({ error: v.errors.join(" "), errors: v.errors }, { status: 400 });
    const d = v.data;

    const semua = await semuaRingkas();
    if (semua.some((r) => r.kode_template.toUpperCase() === d.kode_template)) {
      return NextResponse.json({ error: `Kode ${d.kode_template} sudah ada. Ubah barisnya saja.` }, { status: 409 });
    }
    const dipakai = semua.find((r) => r.google_doc_id === d.google_doc_id);
    if (dipakai) {
      return NextResponse.json({ error: `Dokumen Google Docs ini sudah dipakai oleh kode ${dipakai.kode_template}.` }, { status: 409 });
    }

    const { data, error } = await getSupabaseAdmin()
      .from("master_template_doc")
      .insert({
        kode_template: d.kode_template,
        nama_template: d.nama_template,
        google_doc_id: d.google_doc_id,
        daftar_placeholder: d.daftar_placeholder,
        is_aktif: d.is_aktif,
      })
      .select(KOLOM)
      .single();
    if (error) throw error;
    catatAudit(req, { userId: admin.userId, aksi: "TEMPLATE_TAMBAH", entitas: "master_template_doc", entitasId: null, ringkasan: "Tambah template", metadata: data });
    return NextResponse.json({ item: rapikan(data as Record<string, unknown>) }, { status: 201 });
  } catch (e) {
    return galat(e);
  }
}

export async function PUT(req: Request) {
  try {
    const admin = await requireAdmin();
    const body = await bacaJson(req);
    const id = typeof body?.template_id === "string" ? body.template_id : "";
    if (!body || !RE_UUID.test(id)) return NextResponse.json({ error: "template_id tidak valid." }, { status: 400 });

    const db = getSupabaseAdmin();
    const { data: lama, error: e1 } = await db.from("master_template_doc").select(KOLOM).eq("template_id", id).maybeSingle();
    if (e1) throw e1;
    if (!lama) return NextResponse.json({ error: "Template tidak ditemukan." }, { status: 404 });

    const { template_id: _t, kode_template: _k, ...perubahan } = body;
    void _t;
    void _k;
    const v = validateTemplateDocInput({ ...rapikan(lama as Record<string, unknown>), ...perubahan, kode_template: (lama as { kode_template: string }).kode_template });
    if (!v.ok) return NextResponse.json({ error: v.errors.join(" "), errors: v.errors }, { status: 400 });
    const d = v.data;

    const semua = await semuaRingkas();
    const dipakai = semua.find((r) => r.template_id !== id && r.google_doc_id === d.google_doc_id);
    if (dipakai) {
      return NextResponse.json({ error: `Dokumen Google Docs ini sudah dipakai oleh kode ${dipakai.kode_template}.` }, { status: 409 });
    }

    const { data, error } = await db
      .from("master_template_doc")
      .update({
        nama_template: d.nama_template,
        google_doc_id: d.google_doc_id,
        daftar_placeholder: d.daftar_placeholder,
        is_aktif: d.is_aktif,
      })
      .eq("template_id", id)
      .select(KOLOM)
      .single();
    if (error) throw error;
    catatAudit(req, { userId: admin.userId, aksi: "TEMPLATE_UBAH", entitas: "master_template_doc", entitasId: null, ringkasan: "Ubah template", metadata: data });
    return NextResponse.json({ item: rapikan(data as Record<string, unknown>) });
  } catch (e) {
    return galat(e);
  }
}
