import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { getSupabaseAdmin } from "@/lib/supabase";
import { RE_UUID } from "@/lib/validators";
import { catatAudit } from "@/lib/audit";

/**
 * 11.1 — CRUD jenis_pertemuan, khusus ADMIN. Tidak ada hapus (nonaktifkan lewat is_aktif).
 * GET -> { items[] }
 * POST { nama, kategori } -> 201 { item }
 * PUT  { jenis_pertemuan_id, nama?, kategori?, is_aktif? } -> { item }
 *      Kategori jenis yang sudah dipakai sesi tidak boleh diubah (409).
 */

const KOLOM = "jenis_pertemuan_id, nama, kategori, is_aktif";
const KATEGORI = ["PELATIHAN", "EVALUASI"];

const galat = (status: number, error: string) => NextResponse.json({ error }, { status });

function tangani(e: unknown) {
  const m = e instanceof Error ? e.message : "";
  if (m === "UNAUTHORIZED") return galat(401, "Sesi berakhir. Silakan login ulang.");
  if (m === "MUST_CHANGE_PASSWORD") return galat(403, "Ganti password terlebih dahulu.");
  if (m === "FORBIDDEN") return galat(403, "Hanya Admin yang dapat mengakses.");
  const kode = (e as { code?: string })?.code;
  if (kode === "23505") return galat(409, "Nama jenis pertemuan sudah dipakai.");
  if (kode === "23503") return galat(409, "Jenis ini sudah dipakai sesi, kategorinya tidak boleh diubah.");
  console.error("[admin/jenis-pertemuan]", e);
  return galat(500, "Terjadi kesalahan pada server.");
}

async function bacaJson(req: Request): Promise<Record<string, unknown>> {
  const j = await req.json().catch(() => null);
  return j && typeof j === "object" ? (j as Record<string, unknown>) : {};
}

/** Hanya field yang dikirim; string = pesan galat. */
function periksa(body: Record<string, unknown>): Record<string, unknown> | string {
  const d: Record<string, unknown> = {};
  if (body.nama !== undefined) {
    const nama = typeof body.nama === "string" ? body.nama.trim().replace(/\s+/g, " ") : "";
    if (!nama || nama.length > 80) return "Nama wajib diisi, maksimal 80 karakter.";
    d.nama = nama;
  }
  if (body.kategori !== undefined) {
    if (!KATEGORI.includes(String(body.kategori))) return "Kategori tidak valid.";
    d.kategori = body.kategori;
  }
  if (body.is_aktif !== undefined) {
    if (typeof body.is_aktif !== "boolean") return "Status tidak valid.";
    d.is_aktif = body.is_aktif;
  }
  return d;
}

export async function GET() {
  try {
    await requireAdmin();
    const { data, error } = await getSupabaseAdmin().from("jenis_pertemuan").select(KOLOM).order("kategori", { ascending: false }).order("nama");
    if (error) throw error;
    return NextResponse.json({ items: data ?? [] });
  } catch (e) {
    return tangani(e);
  }
}

export async function POST(req: Request) {
  try {
    const admin = await requireAdmin();
    const d = periksa(await bacaJson(req));
    if (typeof d === "string") return galat(400, d);
    if (!d.nama || !d.kategori) return galat(400, "Nama dan kategori wajib diisi.");
    const { data, error } = await getSupabaseAdmin().from("jenis_pertemuan").insert(d).select(KOLOM).single();
    if (error) throw error;
    catatAudit(req, { userId: admin.userId, aksi: "JENIS_PERTEMUAN_TAMBAH", entitas: "jenis_pertemuan", entitasId: String(data.jenis_pertemuan_id), ringkasan: "Tambah jenis pertemuan", metadata: data });
    return NextResponse.json({ item: data }, { status: 201 });
  } catch (e) {
    return tangani(e);
  }
}

export async function PUT(req: Request) {
  try {
    const admin = await requireAdmin();
    const body = await bacaJson(req);
    const id = typeof body.jenis_pertemuan_id === "string" ? body.jenis_pertemuan_id : "";
    if (!RE_UUID.test(id)) return galat(400, "jenis_pertemuan_id tidak valid.");
    const d = periksa(body);
    if (typeof d === "string") return galat(400, d);
    if (Object.keys(d).length === 0) return galat(400, "Tidak ada perubahan.");
    const { data, error } = await getSupabaseAdmin().from("jenis_pertemuan").update(d).eq("jenis_pertemuan_id", id).select(KOLOM).maybeSingle();
    if (error) throw error;
    if (!data) return galat(404, "Jenis pertemuan tidak ditemukan.");
    catatAudit(req, { userId: admin.userId, aksi: "JENIS_PERTEMUAN_UBAH", entitas: "jenis_pertemuan", entitasId: id, ringkasan: "Ubah jenis pertemuan", metadata: data });
    return NextResponse.json({ item: data });
  } catch (e) {
    return tangani(e);
  }
}
