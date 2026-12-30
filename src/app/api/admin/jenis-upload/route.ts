import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { getSupabaseAdmin } from "@/lib/supabase";
import {
  RE_UUID,
  TAHAP_MAX,
  TAHAP_MIN,
  TIPE_KEGIATAN_UPLOAD,
  validateJenisUploadInput,
  type JenisUploadInput,
} from "@/lib/validators";
import { catatAudit } from "@/lib/audit";

/**
 * P2.5 — CRUD master_jenis_upload (khusus ADMIN).
 * GET    ?tipe=RAPAT_RUTIN|LAPANGAN|SEMUA&tahap=1..5 -> { items[] }
 * POST   body jenis upload                            -> 201 { item }
 * PUT    body { jenis_id, ...field sebagian }         -> { item }
 * DELETE ?jenis_id=                                   -> { ok } (409 bila sudah dipakai dokumen_kegiatan)
 */

const KOLOM = "jenis_id, tipe_kegiatan, tahap, nama_dokumen, is_wajib, format_izin, urutan";

function galat(e: unknown) {
  const m = e instanceof Error ? e.message : "";
  if (m === "UNAUTHORIZED") return NextResponse.json({ error: "Sesi berakhir. Silakan login ulang." }, { status: 401 });
  if (m === "MUST_CHANGE_PASSWORD") return NextResponse.json({ error: "Ganti password terlebih dahulu." }, { status: 403 });
  if (m === "FORBIDDEN") return NextResponse.json({ error: "Hanya Admin yang dapat mengakses." }, { status: 403 });
  console.error("[admin/jenis-upload]", e);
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

interface BarisUrutan {
  jenis_id: string;
  nama_dokumen: string;
  urutan: number | null;
}

/** Baris lain pada tipe + tahap yang sama (untuk cek ganda & urutan otomatis). */
async function barisSekelompok(tipe: string, tahap: number, kecualiId?: string): Promise<BarisUrutan[]> {
  const { data, error } = await getSupabaseAdmin()
    .from("master_jenis_upload")
    .select("jenis_id, nama_dokumen, urutan")
    .eq("tipe_kegiatan", tipe)
    .eq("tahap", tahap);
  if (error) throw error;
  return ((data ?? []) as BarisUrutan[]).filter((r) => r.jenis_id !== kecualiId);
}

/** Nama kembar juga dicek lintas tipe: baris SEMUA tampil bersama LAPANGAN maupun RAPAT_RUTIN. */
async function namaKembar(tipe: string, tahap: number, nama: string, kecualiId?: string): Promise<boolean> {
  let q = getSupabaseAdmin().from("master_jenis_upload").select("jenis_id, nama_dokumen").eq("tahap", tahap);
  if (tipe !== "SEMUA") q = q.in("tipe_kegiatan", [tipe, "SEMUA"]);
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []).some((r) => r.jenis_id !== kecualiId && String(r.nama_dokumen).trim().toLowerCase() === nama.toLowerCase());
}

function rapikan(row: Record<string, unknown>) {
  return { ...row, tahap: Number(row.tahap), urutan: row.urutan === null ? null : Number(row.urutan) };
}

export async function GET(req: Request) {
  try {
    await requireAdmin();
    const sp = new URL(req.url).searchParams;
    const tipe = (sp.get("tipe") ?? "").toUpperCase();
    const tahap = Number(sp.get("tahap"));

    let q = getSupabaseAdmin().from("master_jenis_upload").select(KOLOM);
    if ((TIPE_KEGIATAN_UPLOAD as readonly string[]).includes(tipe)) q = q.eq("tipe_kegiatan", tipe);
    if (Number.isInteger(tahap) && tahap >= TAHAP_MIN && tahap <= TAHAP_MAX) q = q.eq("tahap", tahap);

    const { data, error } = await q.order("tahap").order("urutan").order("nama_dokumen");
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

    const v = validateJenisUploadInput(body);
    if (!v.ok) return NextResponse.json({ error: v.errors.join(" "), errors: v.errors }, { status: 400 });
    const d: JenisUploadInput = v.data;

    if (await namaKembar(d.tipe_kegiatan, d.tahap, d.nama_dokumen)) {
      return NextResponse.json({ error: "Nama dokumen yang sama sudah ada pada tahap ini (termasuk tipe SEMUA)." }, { status: 409 });
    }
    const lain = await barisSekelompok(d.tipe_kegiatan, d.tahap);
    const urutan = d.urutan ?? lain.reduce((m, r) => Math.max(m, Number(r.urutan ?? 0)), 0) + 1;

    const { data, error } = await getSupabaseAdmin()
      .from("master_jenis_upload")
      .insert({
        tipe_kegiatan: d.tipe_kegiatan,
        tahap: d.tahap,
        nama_dokumen: d.nama_dokumen,
        is_wajib: d.is_wajib,
        format_izin: d.format_izin,
        urutan,
      })
      .select(KOLOM)
      .single();
    if (error) throw error;
    catatAudit(req, { userId: admin.userId, aksi: "JENIS_UPLOAD_TAMBAH", entitas: "master_jenis_upload", entitasId: null, ringkasan: "Tambah jenis upload", metadata: data });
    return NextResponse.json({ item: rapikan(data as Record<string, unknown>) }, { status: 201 });
  } catch (e) {
    return galat(e);
  }
}

export async function PUT(req: Request) {
  try {
    const admin = await requireAdmin();
    const body = await bacaJson(req);
    const id = typeof body?.jenis_id === "string" ? body.jenis_id : "";
    if (!body || !RE_UUID.test(id)) return NextResponse.json({ error: "jenis_id tidak valid." }, { status: 400 });

    const db = getSupabaseAdmin();
    const { data: lama, error: e1 } = await db.from("master_jenis_upload").select(KOLOM).eq("jenis_id", id).maybeSingle();
    if (e1) throw e1;
    if (!lama) return NextResponse.json({ error: "Jenis upload tidak ditemukan." }, { status: 404 });

    // Gabungkan data lama + perubahan, lalu validasi penuh.
    const { jenis_id: _abaikan, ...perubahan } = body;
    void _abaikan;
    const v = validateJenisUploadInput({ ...(lama as Record<string, unknown>), ...perubahan });
    if (!v.ok) return NextResponse.json({ error: v.errors.join(" "), errors: v.errors }, { status: 400 });
    const d = v.data;

    const tipeBerubah = d.tipe_kegiatan !== lama.tipe_kegiatan;
    const tahapBerubah = d.tahap !== Number(lama.tahap);
    // Hanya dicek bila nama/tipe/tahap berubah, agar baris kembar lama tetap bisa diubah hal lainnya.
    const namaBerubah = d.nama_dokumen.toLowerCase() !== String(lama.nama_dokumen).trim().toLowerCase();
    if ((namaBerubah || tipeBerubah || tahapBerubah) && (await namaKembar(d.tipe_kegiatan, d.tahap, d.nama_dokumen, id))) {
      return NextResponse.json({ error: "Nama dokumen yang sama sudah ada pada tahap ini (termasuk tipe SEMUA)." }, { status: 409 });
    }
    // Sudah berisi file: tahap tetap; tipe hanya boleh diperluas ke SEMUA.
    if (tahapBerubah || (tipeBerubah && d.tipe_kegiatan !== "SEMUA")) {
      const { count, error: eDok } = await db.from("dokumen_kegiatan").select("doc_id", { count: "exact", head: true }).eq("jenis_id", id);
      if (eDok) throw eDok;
      if ((count ?? 0) > 0) {
        return NextResponse.json(
          { error: `Tipe/tahap tidak dapat diubah: sudah dipakai ${count} dokumen kegiatan. Buat jenis baru bila perlu.` },
          { status: 409 }
        );
      }
    }
    const lain = await barisSekelompok(d.tipe_kegiatan, d.tahap, id);
    const urutan = d.urutan ?? lain.reduce((m, r) => Math.max(m, Number(r.urutan ?? 0)), 0) + 1;

    const { data, error } = await db
      .from("master_jenis_upload")
      .update({
        tipe_kegiatan: d.tipe_kegiatan,
        tahap: d.tahap,
        nama_dokumen: d.nama_dokumen,
        is_wajib: d.is_wajib,
        format_izin: d.format_izin,
        urutan,
      })
      .eq("jenis_id", id)
      .select(KOLOM)
      .single();
    if (error) throw error;
    catatAudit(req, { userId: admin.userId, aksi: "JENIS_UPLOAD_UBAH", entitas: "master_jenis_upload", entitasId: null, ringkasan: "Ubah jenis upload", metadata: data });
    return NextResponse.json({ item: rapikan(data as Record<string, unknown>) });
  } catch (e) {
    return galat(e);
  }
}

export async function DELETE(req: Request) {
  try {
    const admin = await requireAdmin();
    const id = new URL(req.url).searchParams.get("jenis_id") ?? "";
    if (!RE_UUID.test(id)) return NextResponse.json({ error: "jenis_id tidak valid." }, { status: 400 });

    const db = getSupabaseAdmin();
    const { count, error: e1 } = await db
      .from("dokumen_kegiatan")
      .select("doc_id", { count: "exact", head: true })
      .eq("jenis_id", id);
    if (e1) throw e1;
    if ((count ?? 0) > 0) {
      return NextResponse.json(
        { error: `Tidak dapat dihapus: sudah dipakai ${count} dokumen kegiatan. Ubah saja namanya bila perlu.` },
        { status: 409 }
      );
    }

    const { data, error } = await db.from("master_jenis_upload").delete().eq("jenis_id", id).select("jenis_id");
    if (error) throw error;
    if (!data || data.length === 0) return NextResponse.json({ error: "Jenis upload tidak ditemukan." }, { status: 404 });
    catatAudit(req, { userId: admin.userId, aksi: "JENIS_UPLOAD_HAPUS", entitas: "master_jenis_upload", entitasId: id, ringkasan: "Hapus jenis upload", metadata: null });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return galat(e);
  }
}
