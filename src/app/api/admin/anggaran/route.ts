import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { getSupabaseAdmin } from "@/lib/supabase";
import { cleanSearchTerm, MAKS_PANJANG_ANGGARAN, RE_UUID } from "@/lib/validators";
import { catatAudit } from "@/lib/audit";
import { ambilSemua } from "@/lib/supabase-util";

/**
 * P2.4 — CRUD master_anggaran (khusus ADMIN). Soft delete lewat is_aktif.
 * GET  ?q=&aktif=true|false&page=&pageSize= -> { items[], total, page, pageSize }
 * POST body anggaran                         -> 201 { item }
 * PUT  body { anggaran_id, ...field?, is_aktif? } -> { item }
 */

const KOLOM_TEKS = ["program", "kegiatan_anggaran", "output", "komponen", "akun", "label_ringkas"] as const;
type KolomTeks = (typeof KOLOM_TEKS)[number];
const SELECT_COLS = "anggaran_id, program, kegiatan_anggaran, output, komponen, akun, label_ringkas, is_aktif";

function errAuth(e: unknown): NextResponse | null {
  const m = e instanceof Error ? e.message : "";
  if (m === "UNAUTHORIZED") return NextResponse.json({ ok: false, error: "Belum login." }, { status: 401 });
  if (m === "MUST_CHANGE_PASSWORD")
    return NextResponse.json({ ok: false, error: "Wajib ganti password terlebih dahulu." }, { status: 401 });
  if (m === "FORBIDDEN") return NextResponse.json({ ok: false, error: "Hanya Admin." }, { status: 403 });
  return null;
}

function bacaTeks(body: Record<string, unknown>, wajib: boolean): { data: Partial<Record<KolomTeks, string>>; errors: string[] } {
  const data: Partial<Record<KolomTeks, string>> = {};
  const errors: string[] = [];
  for (const k of KOLOM_TEKS) {
    const v = body[k];
    if (v === undefined && !wajib) continue;
    const s = typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : "";
    if (!s) {
      errors.push(`${k} wajib diisi.`);
      continue;
    }
    if (s.length > MAKS_PANJANG_ANGGARAN[k]) {
      errors.push(`${k} maksimal ${MAKS_PANJANG_ANGGARAN[k]} karakter.`);
      continue;
    }
    data[k] = s;
  }
  return { data, errors };
}

function kunci(r: Record<string, unknown>): string {
  return ["program", "kegiatan_anggaran", "output", "komponen", "akun"]
    .map((k) => String(r[k] ?? "").trim().toLowerCase())
    .join("||");
}

/** Cari baris lain dengan kombinasi 5 kolom yang sama (tak peka huruf besar). */
async function cariGanda(
  gabungan: Record<string, unknown>,
  kecualiId?: string
): Promise<boolean> {
  // Semua baris dibaca agar pembandingan akun sama dengan kolom lain; galat baca dilempar.
  const data = await ambilSemua<Record<string, unknown>>((dari, sampai) =>
    getSupabaseAdmin()
      .from("master_anggaran")
      .select("anggaran_id, program, kegiatan_anggaran, output, komponen, akun")
      .order("anggaran_id")
      .range(dari, sampai),
  );
  const target = kunci(gabungan);
  return data.some((r) => r.anggaran_id !== kecualiId && kunci(r) === target);
}

export async function GET(req: Request) {
  try {
    await requireAdmin();
    const url = new URL(req.url);
    const q = cleanSearchTerm(url.searchParams.get("q") ?? "");
    const aktif = url.searchParams.get("aktif");
    const page = Math.max(1, Number(url.searchParams.get("page")) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(url.searchParams.get("pageSize")) || 20));

    let query = getSupabaseAdmin()
      .from("master_anggaran")
      .select(SELECT_COLS, { count: "exact" })
      .order("label_ringkas", { ascending: true })
      .range((page - 1) * pageSize, page * pageSize - 1);
    if (aktif === "true") query = query.eq("is_aktif", true);
    else if (aktif === "false") query = query.eq("is_aktif", false);
    if (q) {
      query = query.or(
        ["label_ringkas", "program", "kegiatan_anggaran", "output", "komponen", "akun"]
          .map((k) => `${k}.ilike.%${q}%`)
          .join(",")
      );
    }
    const { data, count, error } = await query;
    if (error) {
      console.error("[anggaran GET]", error);
      return NextResponse.json({ ok: false, error: "Gagal membaca data anggaran." }, { status: 500 });
    }
    return NextResponse.json({ items: data ?? [], total: count ?? 0, page, pageSize });
  } catch (e) {
    return errAuth(e) ?? NextResponse.json({ ok: false, error: "Terjadi kesalahan server." }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const admin = await requireAdmin();
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body) return NextResponse.json({ ok: false, error: "Body tidak valid." }, { status: 400 });

    const { data, errors } = bacaTeks(body, true);
    if (errors.length) return NextResponse.json({ ok: false, error: errors.join(" "), errors }, { status: 422 });
    if (await cariGanda(data)) {
      return NextResponse.json({ ok: false, error: "Kombinasi anggaran yang sama sudah ada." }, { status: 409 });
    }
    const { data: item, error } = await getSupabaseAdmin()
      .from("master_anggaran")
      .insert({ ...data, created_by: admin.userId, is_aktif: true })
      .select(SELECT_COLS)
      .single();
    if (error) {
      console.error("[anggaran POST]", error);
      return NextResponse.json({ ok: false, error: "Gagal menyimpan anggaran." }, { status: 500 });
    }
    catatAudit(req, { userId: admin.userId, aksi: "ANGGARAN_TAMBAH", entitas: "master_anggaran", entitasId: item.anggaran_id, ringkasan: `Tambah anggaran ${item.label_ringkas}`, metadata: item });
    return NextResponse.json({ item }, { status: 201 });
  } catch (e) {
    return errAuth(e) ?? NextResponse.json({ ok: false, error: "Terjadi kesalahan server." }, { status: 500 });
  }
}

export async function PUT(req: Request) {
  try {
    const admin = await requireAdmin();
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    const id = typeof body?.anggaran_id === "string" ? body.anggaran_id : "";
    if (!body || !RE_UUID.test(id)) return NextResponse.json({ ok: false, error: "anggaran_id wajib dan harus valid." }, { status: 400 });

    const db = getSupabaseAdmin();
    const { data: lama, error: lamaErr } = await db.from("master_anggaran").select(SELECT_COLS).eq("anggaran_id", id).maybeSingle();
    if (lamaErr) {
      console.error("[anggaran PUT] baca", lamaErr);
      return NextResponse.json({ ok: false, error: "Gagal membaca data anggaran." }, { status: 500 });
    }
    if (!lama) return NextResponse.json({ ok: false, error: "Anggaran tidak ditemukan." }, { status: 404 });

    const { data, errors } = bacaTeks(body, false);
    if (errors.length) return NextResponse.json({ ok: false, error: errors.join(" "), errors }, { status: 422 });

    const update: Record<string, unknown> = { ...data };
    if (body.is_aktif !== undefined) {
      if (typeof body.is_aktif !== "boolean") {
        return NextResponse.json({ ok: false, error: "is_aktif harus true/false." }, { status: 422 });
      }
      update.is_aktif = body.is_aktif;
    }
    if (Object.keys(update).length === 0) {
      return NextResponse.json({ ok: false, error: "Tidak ada perubahan." }, { status: 400 });
    }
    // Menonaktifkan saja tidak perlu cek kembar (justru cara membereskan data kembar).
    const hanyaNonaktif = update.is_aktif === false && Object.keys(data).length === 0;
    if (!hanyaNonaktif && (await cariGanda({ ...lama, ...data }, id))) {
      return NextResponse.json({ ok: false, error: "Kombinasi anggaran yang sama sudah ada." }, { status: 409 });
    }
    const { data: item, error } = await db
      .from("master_anggaran")
      .update(update)
      .eq("anggaran_id", id)
      .select(SELECT_COLS)
      .single();
    if (error) {
      console.error("[anggaran PUT]", error);
      return NextResponse.json({ ok: false, error: "Gagal mengubah anggaran." }, { status: 500 });
    }
    catatAudit(req, { userId: admin.userId, aksi: "ANGGARAN_UBAH", entitas: "master_anggaran", entitasId: id, ringkasan: `Ubah anggaran ${item.label_ringkas}`, metadata: { lama, baru: update }, maksMetadata: 6000 });
    return NextResponse.json({ item });
  } catch (e) {
    return errAuth(e) ?? NextResponse.json({ ok: false, error: "Terjadi kesalahan server." }, { status: 500 });
  }
}
