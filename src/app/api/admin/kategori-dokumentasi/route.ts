import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { catatAudit } from "@/lib/audit";
import { daftarContoh, rapikanTeks } from "@/lib/dokumentasi-umum";
import { getSupabaseAdmin } from "@/lib/supabase";
import { RE_UUID } from "@/lib/validators";

/**
 * Backlog 21 — kategori dokumentasi umum (khusus ADMIN).
 * GET -> { items[] } | POST/PUT {kategori_id?, nama, contoh_isian, urutan, is_aktif} | DELETE ?kategori_id= (409 bila dipakai)
 */
const KOLOM = "kategori_id, nama, contoh_isian, urutan, is_aktif";

function galat(e: unknown) {
  const m = e instanceof Error ? e.message : "";
  if (m === "UNAUTHORIZED") return NextResponse.json({ error: "Sesi berakhir. Silakan login ulang." }, { status: 401 });
  if (m === "MUST_CHANGE_PASSWORD") return NextResponse.json({ error: "Ganti password terlebih dahulu." }, { status: 403 });
  if (m === "FORBIDDEN") return NextResponse.json({ error: "Hanya Admin yang dapat mengakses." }, { status: 403 });
  console.error("[admin/kategori-dokumentasi]", e);
  return NextResponse.json({ error: "Terjadi kesalahan pada server." }, { status: 500 });
}
const tolak = (error: string, status = 400) => NextResponse.json({ error }, { status });

export async function GET() {
  try {
    await requireAdmin();
    const { data, error } = await getSupabaseAdmin().from("kategori_dokumentasi").select(KOLOM).order("urutan").order("nama");
    if (error) throw error;
    return NextResponse.json({ items: data ?? [] });
  } catch (e) {
    return galat(e);
  }
}

async function simpan(req: Request, baru: boolean) {
  try {
    const admin = await requireAdmin();
    const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!b) return tolak("Body permintaan tidak valid.");
    const id = String(b.kategori_id ?? "");
    if (!baru && !RE_UUID.test(id)) return tolak("kategori_id tidak valid.");

    const nama = rapikanTeks(b.nama);
    if (!nama || nama.length > 50) return tolak("Nama kategori wajib diisi, maksimal 50 karakter.");
    const contoh = daftarContoh(rapikanTeks(b.contoh_isian)).join(", ");
    if (contoh.length > 200) return tolak("Contoh isian maksimal 200 karakter.");
    const urutan = Number(b.urutan || 1);
    if (!Number.isInteger(urutan) || urutan < 1 || urutan > 999) return tolak("Urutan harus angka 1-999.");
    const isi = { nama, contoh_isian: contoh, urutan, is_aktif: b.is_aktif !== false };

    const db = getSupabaseAdmin().from("kategori_dokumentasi");
    const { data, error } = await (baru ? db.insert(isi) : db.update(isi).eq("kategori_id", id)).select(KOLOM).maybeSingle();
    if (error?.code === "23505") return tolak("Nama kategori sudah ada.", 409);
    if (error) throw error;
    if (!data) return tolak("Kategori tidak ditemukan.", 404);
    catatAudit(req, { userId: admin.userId, aksi: baru ? "KATEGORI_DOK_TAMBAH" : "KATEGORI_DOK_UBAH", entitas: "kategori_dokumentasi", entitasId: data.kategori_id, ringkasan: `${baru ? "Tambah" : "Ubah"} kategori dokumentasi ${nama}`, metadata: isi });
    return NextResponse.json({ item: data }, { status: baru ? 201 : 200 });
  } catch (e) {
    return galat(e);
  }
}

export const POST = (req: Request) => simpan(req, true);
export const PUT = (req: Request) => simpan(req, false);

export async function DELETE(req: Request) {
  try {
    const admin = await requireAdmin();
    const id = new URL(req.url).searchParams.get("kategori_id") ?? "";
    if (!RE_UUID.test(id)) return tolak("kategori_id tidak valid.");
    const { data, error } = await getSupabaseAdmin().from("kategori_dokumentasi").delete().eq("kategori_id", id).select("nama");
    if (error?.code === "23503") return tolak("Tidak dapat dihapus: sudah dipakai foto. Nonaktifkan saja.", 409);
    if (error) throw error;
    if (!data?.length) return tolak("Kategori tidak ditemukan.", 404);
    catatAudit(req, { userId: admin.userId, aksi: "KATEGORI_DOK_HAPUS", entitas: "kategori_dokumentasi", entitasId: id, ringkasan: `Hapus kategori dokumentasi ${data[0].nama}`, metadata: null });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return galat(e);
  }
}
