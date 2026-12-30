import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { getSupabaseAdmin } from "@/lib/supabase";
import { cleanSearchTerm } from "@/lib/validators";
import { catatAudit } from "@/lib/audit";
import { verifySession } from "@/lib/auth";

const RE_16 = /^\d{16}$/;

async function guard(): Promise<NextResponse | null> {
  try {
    await requireAdmin();
    return null;
  } catch (e) {
    const kode = e instanceof Error ? e.message : "ERROR";
    if (kode === "UNAUTHORIZED") return NextResponse.json({ error: "Belum login." }, { status: 401 });
    if (kode === "MUST_CHANGE_PASSWORD") return NextResponse.json({ error: "Wajib ganti password." }, { status: 403 });
    if (kode === "FORBIDDEN") return NextResponse.json({ error: "Khusus Admin." }, { status: 403 });
    return NextResponse.json({ error: "Terjadi kesalahan." }, { status: 500 });
  }
}

/** GET /api/admin/sub-sls?q=&kec_id=&aktif=true|false&page=&pageSize= -> {items[], total, page, pageSize, kecamatan[]} */
export async function GET(req: Request) {
  const tolak = await guard();
  if (tolak) return tolak;

  const sp = new URL(req.url).searchParams;
  const page = Math.max(1, Number(sp.get("page")) || 1);
  const pageSize = Math.min(100, Math.max(1, Number(sp.get("pageSize")) || 25));
  const q = cleanSearchTerm(sp.get("q") ?? "");
  const kecId = sp.get("kec_id") ?? "";
  const aktif = sp.get("aktif");

  const db = getSupabaseAdmin();
  let query = db
    .from("master_sub_sls")
    .select("id_sub_sls, nama_sls, is_aktif, kec_id, desa_id, master_kecamatan(nama_kec), master_desa(nama_desa)", {
      count: "exact",
    })
    .order("id_sub_sls")
    .range((page - 1) * pageSize, page * pageSize - 1);

  if (RE_16.test(q)) query = query.eq("id_sub_sls", q);
  else if (/^\d{4,15}$/.test(q)) query = query.or(`id_sub_sls.like.${q}%,nama_sls.ilike.%${q}%`);
  else if (q) {
    const { data: desa, error: eDesa } = await db.from("master_desa").select("desa_id").ilike("nama_desa", `%${q}%`).limit(100);
    if (eDesa) return NextResponse.json({ error: "Gagal membaca data desa." }, { status: 500 });
    query = desa?.length
      ? query.or(`nama_sls.ilike.%${q}%,desa_id.in.(${desa.map((d) => d.desa_id).join(",")})`)
      : query.ilike("nama_sls", `%${q}%`);
  }
  if (kecId) query = query.eq("kec_id", kecId);
  if (aktif === "true" || aktif === "false") query = query.eq("is_aktif", aktif === "true");

  const { data, count, error } = await query;
  if (error) return NextResponse.json({ error: "Gagal membaca data Sub SLS." }, { status: 500 });

  const { data: kec } = await db
    .from("master_kecamatan")
    .select("kec_id, kode_kec, nama_kec")
    .eq("is_aktif", true)
    .order("kode_kec");

  // Hasil embed bisa objek atau array tergantung inferensi; ratakan.
  const pilih = (v: unknown, k: string): string => {
    const o = Array.isArray(v) ? v[0] : v;
    return ((o as Record<string, string> | null | undefined)?.[k] ?? "") as string;
  };
  const items = (data ?? []).map((r) => {
    const x = r as unknown as Record<string, unknown>;
    return {
      id_sub_sls: String(x.id_sub_sls).trim(),
      nama_sls: (x.nama_sls as string | null) ?? null,
      is_aktif: x.is_aktif as boolean,
      nama_kec: pilih(x.master_kecamatan, "nama_kec"),
      nama_desa: pilih(x.master_desa, "nama_desa"),
    };
  });

  return NextResponse.json({ items, total: count ?? 0, page, pageSize, kecamatan: kec ?? [] });
}

/** PUT { id_sub_sls, is_aktif } -> { ok } (soft delete / aktifkan kembali). */
export async function PUT(req: Request) {
  const tolak = await guard();
  if (tolak) return tolak;

  let body: { id_sub_sls?: unknown; is_aktif?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Body harus JSON." }, { status: 400 });
  }
  if (typeof body.id_sub_sls !== "string" || !RE_16.test(body.id_sub_sls) || typeof body.is_aktif !== "boolean") {
    return NextResponse.json({ error: "id_sub_sls (16 digit) dan is_aktif (boolean) wajib." }, { status: 400 });
  }

  const { data, error } = await getSupabaseAdmin()
    .from("master_sub_sls")
    .update({ is_aktif: body.is_aktif })
    .eq("id_sub_sls", body.id_sub_sls)
    .select("id_sub_sls");
  if (error) return NextResponse.json({ error: "Gagal menyimpan." }, { status: 500 });
  if (!data || data.length === 0) return NextResponse.json({ error: "Sub SLS tidak ditemukan." }, { status: 404 });
  catatAudit(req, { userId: (await verifySession())?.userId, aksi: "SUB_SLS_UBAH", entitas: "master_sub_sls", entitasId: body.id_sub_sls, ringkasan: `${body.is_aktif ? "Aktifkan" : "Nonaktifkan"} Sub SLS ${body.id_sub_sls}`, metadata: null });
  return NextResponse.json({ ok: true });
}
