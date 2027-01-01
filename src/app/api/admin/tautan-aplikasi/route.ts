import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { getSupabaseAdmin } from "@/lib/supabase";
import { RE_UUID } from "@/lib/validators";
import { catatAudit } from "@/lib/audit";

/** CRUD tautan_aplikasi, khusus ADMIN. Tidak ada hapus (sembunyikan lewat is_aktif). */
const KOLOM = "tautan_id, nama, url, keterangan, urutan, is_aktif";
const galat = (status: number, error: string) => NextResponse.json({ error }, { status });

function tangani(e: unknown) {
  const m = e instanceof Error ? e.message : "";
  if (m === "UNAUTHORIZED") return galat(401, "Sesi berakhir. Silakan login ulang.");
  if (m === "MUST_CHANGE_PASSWORD") return galat(403, "Ganti password terlebih dahulu.");
  if (m === "FORBIDDEN") return galat(403, "Hanya Admin yang dapat mengakses.");
  console.error("[admin/tautan-aplikasi]", e);
  return galat(500, "Terjadi kesalahan pada server.");
}

const teks = (v: unknown) => (typeof v === "string" ? v.trim() : "");

function periksa(b: Record<string, unknown>) {
  const nama = teks(b.nama);
  if (!nama || nama.length > 40) return "Nama wajib diisi, maksimal 40 karakter.";
  let url: URL;
  try {
    url = new URL(teks(b.url));
  } catch {
    return "Alamat tidak valid. Contoh: https://contoh.go.id";
  }
  if (url.protocol !== "https:" || url.username || url.password || url.href.length > 500) return "Alamat harus diawali https:// dan tanpa nama pengguna/sandi.";
  const keterangan = teks(b.keterangan);
  if (keterangan.length > 100) return "Keterangan maksimal 100 karakter.";
  const urutan = Number(b.urutan ?? 0);
  if (!Number.isInteger(urutan) || urutan < 0 || urutan > 999) return "Urutan harus angka 0 sampai 999.";
  return { nama, url: url.href, keterangan: keterangan || null, urutan, is_aktif: b.is_aktif !== false };
}

export async function GET() {
  try {
    await requireAdmin();
    const { data, error } = await getSupabaseAdmin().from("tautan_aplikasi").select(KOLOM).order("urutan").order("nama");
    if (error) throw error;
    return NextResponse.json({ items: data ?? [] });
  } catch (e) {
    return tangani(e);
  }
}

async function simpan(req: Request, baru: boolean) {
  try {
    const admin = await requireAdmin();
    const b = ((await req.json().catch(() => null)) ?? {}) as Record<string, unknown>;
    const id = teks(b.tautan_id);
    if (!baru && !RE_UUID.test(id)) return galat(400, "tautan_id tidak valid.");
    const d = periksa(b);
    if (typeof d === "string") return galat(400, d);
    const tabel = getSupabaseAdmin().from("tautan_aplikasi");
    const { data, error } = await (baru ? tabel.insert(d) : tabel.update(d).eq("tautan_id", id)).select(KOLOM).maybeSingle();
    if (error) throw error;
    if (!data) return galat(404, "Tautan tidak ditemukan.");
    catatAudit(req, { userId: admin.userId, aksi: baru ? "TAUTAN_TAMBAH" : "TAUTAN_UBAH", entitas: "tautan_aplikasi", entitasId: String(data.tautan_id), ringkasan: `${baru ? "Tambah" : "Ubah"} tautan aplikasi`, metadata: data });
    return NextResponse.json({ item: data }, { status: baru ? 201 : 200 });
  } catch (e) {
    return tangani(e);
  }
}

export const POST = (req: Request) => simpan(req, true);
export const PUT = (req: Request) => simpan(req, false);
