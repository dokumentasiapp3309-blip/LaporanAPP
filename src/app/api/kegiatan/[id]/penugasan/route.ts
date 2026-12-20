import { NextRequest, NextResponse } from "next/server";
import { getKegiatanHak, requireSession } from "@/lib/auth";
import { getSupabaseAdmin } from "@/lib/supabase";
import { ambilSemua, idPengguna, potong } from "@/lib/supabase-util";
import { periksaPeranGanda } from "@/lib/monitoring";
import {
  MAKS_PERJADIN,
  MAKS_PETUGAS_SEKALI,
  RE_UUID,
  validateDaftarId,
  validatePenugasanInput,
} from "@/lib/validators";

/**
 * P4.1 — Penugasan petugas (tabel penugasan_petugas), hanya kegiatan LAPANGAN.
 *  GET    -> { kegiatan, hak{bisaUbah, lihat_semua}, items[], opsi | null, ... }
 *  POST   -> { user_ids[], status_tugas, uraian_kegiatan, tgl_mulai_tugas, tgl_selesai_tugas, kec_id?, desa_id?, pengawas_id?, max_perjadin? }
 *  PUT    -> { tugas_id, ...bidang yang sama tanpa user_ids }  (ubah satu penugasan)
 *  PATCH  -> { tugas_ids[], pengawas_id | null }               (set pengawas massal)
 *  DELETE -> ?tugas_id=
 * Satu petugas satu penugasan per kegiatan (dijaga di kode). Penulisan butuh hak.bisaUbah (ARSIP = hanya-lihat).
 */

const USERS_MAKS = 3000;
const PERAN_PENGELOLA = ["Admin", "Ketua Tim", "Pembuat", "Operator"];

interface TugasRow {
  tugas_id: string;
  user_id: string;
  pengawas_id: string | null;
  status_tugas: string;
  uraian_kegiatan: string;
  tgl_mulai_tugas: string;
  tgl_selesai_tugas: string;
  kec_id: string | null;
  desa_id: string | null;
  max_perjadin: number;
  st_id: string | null;
}
interface UserRow {
  user_id: string;
  nama_lengkap: string;
  jabatan: string;
  status_pegawai: string;
}

const galat = (error: string, status: number) => NextResponse.json({ ok: false, error }, { status });

async function sesiAtauGalat(): Promise<{ userId: string } | NextResponse> {
  try {
    const sesi = await requireSession();
    const userId = idPengguna(sesi);
    if (!userId) return galat("Sesi tidak valid.", 401);
    return { userId };
  } catch (e) {
    if (e instanceof Error && e.message === "MUST_CHANGE_PASSWORD") return galat("Anda harus mengganti password terlebih dahulu.", 403);
    return galat("Sesi berakhir. Silakan login ulang.", 401);
  }
}

type Konteks = NonNullable<Awaited<ReturnType<typeof getKegiatanHak>>>;

/** Hak untuk MENULIS penugasan. Mengembalikan respons galat, atau null bila boleh. */
function tolakTulis(k: Konteks): NextResponse | null {
  if (k.kegiatan.tipe_kegiatan !== "LAPANGAN") return galat("Penugasan hanya untuk kegiatan Lapangan.", 409);
  if (k.kegiatan.status_kegiatan === "ARSIP") return galat("Kegiatan sudah diarsipkan (hanya-lihat).", 409);
  if (!k.hak.bisaUbah) return galat("Anda tidak berhak mengubah penugasan kegiatan ini.", 403);
  return null;
}

async function bacaUsers(ids: string[]): Promise<Map<string, UserRow & { is_aktif: boolean }>> {
  const sb = getSupabaseAdmin();
  const peta = new Map<string, UserRow & { is_aktif: boolean }>();
  for (const bagian of potong(Array.from(new Set(ids)), 100)) {
    const { data, error } = await sb.from("users").select("user_id, nama_lengkap, jabatan, status_pegawai, is_aktif").in("user_id", bagian);
    if (error) throw new Error(error.message);
    for (const u of (data ?? []) as (UserRow & { is_aktif: boolean })[]) peta.set(u.user_id, u);
  }
  return peta;
}

/** Galat rujukan wilayah (kecamatan aktif; desa milik kecamatan itu), atau null. */
async function periksaWilayah(kecId: string | null, desaId: string | null): Promise<string | null> {
  const sb = getSupabaseAdmin();
  if (kecId) {
    const { data, error } = await sb.from("master_kecamatan").select("kec_id, is_aktif").eq("kec_id", kecId).maybeSingle();
    if (error) throw new Error(error.message);
    if (!data || data.is_aktif === false) return "Kecamatan tidak ditemukan atau nonaktif.";
  }
  if (desaId) {
    const { data, error } = await sb.from("master_desa").select("desa_id, kec_id").eq("desa_id", desaId).maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) return "Desa tidak ditemukan.";
    if (data.kec_id !== kecId) return "Desa tidak berada di kecamatan yang dipilih.";
  }
  return null;
}

async function periksaPengawas(pengawasId: string): Promise<string | null> {
  const u = (await bacaUsers([pengawasId])).get(pengawasId);
  return !u || !u.is_aktif ? "Pengawas tidak ditemukan atau nonaktif." : null;
}

async function bacaBody(req: NextRequest): Promise<Record<string, unknown> | null> {
  try {
    const b = await req.json();
    return b && typeof b === "object" ? (b as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const s = await sesiAtauGalat();
  if (s instanceof NextResponse) return s;
  if (!RE_UUID.test(id)) return galat("Kegiatan tidak ditemukan.", 404);

  try {
    const k = await getKegiatanHak(s.userId, id);
    if (!k) return galat("Kegiatan tidak ditemukan.", 404);
    const kg = k.kegiatan;
    if (kg.tipe_kegiatan !== "LAPANGAN") return galat("Penugasan hanya untuk kegiatan Lapangan.", 409);

    const sb = getSupabaseAdmin();
    const bisaUbah = !!k.hak.bisaUbah;
    const lihatSemua = k.isAdmin || k.hak.peranSaya.some((p) => PERAN_PENGELOLA.includes(p));

    let rows = await ambilSemua<TugasRow>((a, b) =>
      sb
        .from("penugasan_petugas")
        .select("tugas_id, user_id, pengawas_id, status_tugas, uraian_kegiatan, tgl_mulai_tugas, tgl_selesai_tugas, kec_id, desa_id, max_perjadin, st_id")
        .eq("kegiatan_id", id)
        .order("tugas_id")
        .range(a, b),
    );
    // Pengawas hanya melihat binaannya (+ tugasnya sendiri); Petugas hanya miliknya.
    if (!lihatSemua) rows = rows.filter((r) => r.user_id === s.userId || r.pengawas_id === s.userId);

    const kecamatan = await ambilSemua<{ kec_id: string; nama_kec: string; is_aktif: boolean }>((a, b) =>
      sb.from("master_kecamatan").select("kec_id, nama_kec, is_aktif").order("nama_kec").order("kec_id").range(a, b),
    );
    const desa = await ambilSemua<{ desa_id: string; kec_id: string; nama_desa: string }>((a, b) =>
      sb.from("master_desa").select("desa_id, kec_id, nama_desa").order("nama_desa").order("desa_id").range(a, b),
    );
    const namaKec = new Map(kecamatan.map((x) => [x.kec_id, x.nama_kec]));
    const namaDesa = new Map(desa.map((x) => [x.desa_id, x.nama_desa]));

    const pengguna = await bacaUsers(rows.flatMap((r) => [r.user_id, ...(r.pengawas_id ? [r.pengawas_id] : [])]));
    const items = rows
      .map((r) => ({
        tugas_id: r.tugas_id,
        user_id: r.user_id,
        nama_petugas: pengguna.get(r.user_id)?.nama_lengkap ?? "-",
        jabatan: pengguna.get(r.user_id)?.jabatan ?? "-",
        pengawas_id: r.pengawas_id,
        nama_pengawas: r.pengawas_id ? (pengguna.get(r.pengawas_id)?.nama_lengkap ?? "-") : null,
        status_tugas: r.status_tugas,
        uraian_kegiatan: r.uraian_kegiatan,
        tgl_mulai_tugas: String(r.tgl_mulai_tugas).slice(0, 10),
        tgl_selesai_tugas: String(r.tgl_selesai_tugas).slice(0, 10),
        kec_id: r.kec_id,
        nama_kec: r.kec_id ? (namaKec.get(r.kec_id) ?? null) : null,
        desa_id: r.desa_id,
        nama_desa: r.desa_id ? (namaDesa.get(r.desa_id) ?? null) : null,
        max_perjadin: r.max_perjadin,
        sudah_st: !!r.st_id,
      }))
      .sort((a, b) => a.nama_petugas.localeCompare(b.nama_petugas, "id"));

    // Opsi form hanya untuk yang boleh menulis (tanpa id_pegawai).
    let opsi: unknown = null;
    if (bisaUbah) {
      const users = await ambilSemua<UserRow>((a, b) =>
        sb.from("users").select("user_id, nama_lengkap, jabatan, status_pegawai").eq("is_aktif", true).order("nama_lengkap").order("user_id").range(a, b),
      );
      opsi = {
        users: users.slice(0, USERS_MAKS),
        kecamatan: kecamatan.filter((x) => x.is_aktif !== false).map((x) => ({ kec_id: x.kec_id, nama_kec: x.nama_kec })),
        desa,
      };
    }

    return NextResponse.json({
      kegiatan: {
        kegiatan_id: String(kg.kegiatan_id),
        kode_kegiatan: String(kg.kode_kegiatan ?? ""),
        nama_kegiatan: String(kg.nama_kegiatan ?? ""),
        status_kegiatan: String(kg.status_kegiatan ?? ""),
        tgl_mulai: String(kg.tgl_mulai ?? "").slice(0, 10),
        tgl_selesai: String(kg.tgl_selesai ?? "").slice(0, 10),
      },
      hak: { bisaUbah, lihat_semua: lihatSemua },
      maks_perjadin: MAKS_PERJADIN,
      maks_sekali: MAKS_PETUGAS_SEKALI,
      items,
      opsi,
    });
  } catch (e) {
    console.error("[penugasan GET]", e);
    return galat("Gagal memuat penugasan.", 500);
  }
}

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const s = await sesiAtauGalat();
  if (s instanceof NextResponse) return s;
  if (!RE_UUID.test(id)) return galat("Kegiatan tidak ditemukan.", 404);

  const body = await bacaBody(req);
  if (!body) return galat("Body harus berupa JSON.", 422);
  const daftar = validateDaftarId(body.user_ids, "petugas", MAKS_PETUGAS_SEKALI);
  if (!daftar.ok) return galat(daftar.errors.join(" "), 422);
  const v = validatePenugasanInput(body);
  if (!v.ok) return galat(v.errors.join(" "), 422);
  const d = v.data;

  try {
    const k = await getKegiatanHak(s.userId, id);
    if (!k) return galat("Kegiatan tidak ditemukan.", 404);
    const tolak = tolakTulis(k);
    if (tolak) return tolak;

    const pengguna = await bacaUsers(daftar.data);
    if (daftar.data.some((u) => !pengguna.get(u)?.is_aktif)) return galat("Ada petugas yang tidak ditemukan atau nonaktif. Muat ulang halaman.", 422);
    if (d.pengawas_id) {
      if (daftar.data.includes(d.pengawas_id)) return galat("Pengawas tidak boleh sekaligus menjadi petugas yang ditugaskan.", 422);
      const e = await periksaPengawas(d.pengawas_id);
      if (e) return galat(e, 422);
    }
    const eWil = await periksaWilayah(d.kec_id, d.desa_id);
    if (eWil) return galat(eWil, 422);

    const sb = getSupabaseAdmin();
    const ada = await ambilSemua<{ tugas_id: string; user_id: string; status_tugas: string | null }>((a, b) =>
      sb.from("penugasan_petugas").select("tugas_id, user_id, status_tugas").eq("kegiatan_id", id).order("tugas_id").range(a, b),
    );
    // P5.3a (Aturan 19a): pengawas != petugas; satu orang tidak boleh sekaligus petugas dan Supervisi di kegiatan yang sama.
    const gandaPeran = periksaPeranGanda({
      userIds: daftar.data,
      statusTugas: String((d as unknown as Record<string, unknown>).status_tugas ?? ""),
      pengawasId: d.pengawas_id ?? null,
      lain: ada,
      namaDari: (u) => pengguna.get(u)?.nama_lengkap ?? u,
    });
    if (gandaPeran) return galat(gandaPeran.pesan, gandaPeran.kode === "SAMA" ? 422 : 409);
    const sudah = new Set(ada.map((x) => x.user_id));
    const ganda = daftar.data.filter((u) => sudah.has(u)).map((u) => pengguna.get(u)?.nama_lengkap ?? u);
    if (ganda.length) {
      return galat(`Sudah punya penugasan di kegiatan ini: ${ganda.slice(0, 5).join(", ")}${ganda.length > 5 ? ` dan ${ganda.length - 5} lainnya` : ""}. Ubah penugasan yang ada.`, 409);
    }

    const baris = daftar.data.map((u) => ({ kegiatan_id: id, user_id: u, ...d }));
    const { error } = await sb.from("penugasan_petugas").insert(baris);
    if (error) throw new Error(error.message);
    return NextResponse.json({ ok: true, dibuat: baris.length }, { status: 201 });
  } catch (e) {
    console.error("[penugasan POST]", e);
    return galat("Gagal menyimpan penugasan.", 500);
  }
}

export async function PUT(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const s = await sesiAtauGalat();
  if (s instanceof NextResponse) return s;
  if (!RE_UUID.test(id)) return galat("Kegiatan tidak ditemukan.", 404);

  const body = await bacaBody(req);
  if (!body) return galat("Body harus berupa JSON.", 422);
  const tugasId = String(body.tugas_id ?? "");
  if (!RE_UUID.test(tugasId)) return galat("Penugasan tidak valid.", 422);
  const v = validatePenugasanInput(body);
  if (!v.ok) return galat(v.errors.join(" "), 422);
  const d = v.data;

  try {
    const k = await getKegiatanHak(s.userId, id);
    if (!k) return galat("Kegiatan tidak ditemukan.", 404);
    const tolak = tolakTulis(k);
    if (tolak) return tolak;

    const sb = getSupabaseAdmin();
    const { data: lama, error: eBaca } = await sb
      .from("penugasan_petugas")
      .select("tugas_id, user_id, st_id")
      .eq("tugas_id", tugasId)
      .eq("kegiatan_id", id)
      .maybeSingle();
    if (eBaca) throw new Error(eBaca.message);
    if (!lama) return galat("Penugasan tidak ditemukan.", 404);

    // P5.3a (Aturan 19a): peran ganda di kegiatan yang sama (data lama bisa punya baris lain untuk orang yang sama).
    const { data: lainRows, error: eLain } = await sb
      .from("penugasan_petugas")
      .select("user_id, status_tugas")
      .eq("kegiatan_id", id)
      .eq("user_id", lama.user_id)
      .neq("tugas_id", tugasId);
    if (eLain) throw new Error(eLain.message);
    const gandaPeran = periksaPeranGanda({
      userIds: [lama.user_id],
      statusTugas: String((d as unknown as Record<string, unknown>).status_tugas ?? ""),
      pengawasId: d.pengawas_id ?? null,
      lain: (lainRows ?? []) as { user_id: string; status_tugas: string | null }[],
      namaDari: () => "Petugas ini",
    });
    if (gandaPeran) return galat(gandaPeran.pesan, gandaPeran.kode === "SAMA" ? 422 : 409);

    if (d.pengawas_id) {
      if (d.pengawas_id === lama.user_id) return galat("Pengawas tidak boleh sama dengan petugasnya.", 422);
      const e = await periksaPengawas(d.pengawas_id);
      if (e) return galat(e, 422);
    }
    const eWil = await periksaWilayah(d.kec_id, d.desa_id);
    if (eWil) return galat(eWil, 422);

    const { error } = await sb.from("penugasan_petugas").update(d).eq("tugas_id", tugasId).eq("kegiatan_id", id);
    if (error) throw new Error(error.message);
    return NextResponse.json({
      ok: true,
      peringatan: lama.st_id ? ["Surat tugas untuk petugas ini sudah dibuat; buat ulang agar sesuai perubahan."] : [],
    });
  } catch (e) {
    console.error("[penugasan PUT]", e);
    return galat("Gagal mengubah penugasan.", 500);
  }
}

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const s = await sesiAtauGalat();
  if (s instanceof NextResponse) return s;
  if (!RE_UUID.test(id)) return galat("Kegiatan tidak ditemukan.", 404);

  const body = await bacaBody(req);
  if (!body) return galat("Body harus berupa JSON.", 422);
  const daftar = validateDaftarId(body.tugas_ids, "penugasan", 500);
  if (!daftar.ok) return galat(daftar.errors.join(" "), 422);
  const pengawasId = body.pengawas_id === null || body.pengawas_id === "" || body.pengawas_id === undefined ? null : String(body.pengawas_id);
  if (pengawasId !== null && !RE_UUID.test(pengawasId)) return galat("Pengawas tidak valid.", 422);

  try {
    const k = await getKegiatanHak(s.userId, id);
    if (!k) return galat("Kegiatan tidak ditemukan.", 404);
    const tolak = tolakTulis(k);
    if (tolak) return tolak;

    const sb = getSupabaseAdmin();
    const rows: { tugas_id: string; user_id: string }[] = [];
    for (const bagian of potong(daftar.data, 100)) {
      const { data, error } = await sb.from("penugasan_petugas").select("tugas_id, user_id").eq("kegiatan_id", id).in("tugas_id", bagian);
      if (error) throw new Error(error.message);
      rows.push(...((data ?? []) as typeof rows));
    }
    if (rows.length !== daftar.data.length) return galat("Sebagian penugasan tidak ditemukan. Muat ulang halaman.", 422);
    if (pengawasId) {
      if (rows.some((r) => r.user_id === pengawasId)) return galat("Pengawas tidak boleh sama dengan petugas yang dipilih.", 422);
      const e = await periksaPengawas(pengawasId);
      if (e) return galat(e, 422);
    }

    for (const bagian of potong(daftar.data, 100)) {
      const { error } = await sb.from("penugasan_petugas").update({ pengawas_id: pengawasId }).eq("kegiatan_id", id).in("tugas_id", bagian);
      if (error) throw new Error(error.message);
    }
    return NextResponse.json({ ok: true, diubah: rows.length });
  } catch (e) {
    console.error("[penugasan PATCH]", e);
    return galat("Gagal mengatur pengawas.", 500);
  }
}

export async function DELETE(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const s = await sesiAtauGalat();
  if (s instanceof NextResponse) return s;
  if (!RE_UUID.test(id)) return galat("Kegiatan tidak ditemukan.", 404);
  const tugasId = req.nextUrl.searchParams.get("tugas_id") ?? "";
  if (!RE_UUID.test(tugasId)) return galat("Penugasan tidak valid.", 422);

  try {
    const k = await getKegiatanHak(s.userId, id);
    if (!k) return galat("Kegiatan tidak ditemukan.", 404);
    const tolak = tolakTulis(k);
    if (tolak) return tolak;

    const sb = getSupabaseAdmin();
    const { data: t, error: eBaca } = await sb
      .from("penugasan_petugas")
      .select("tugas_id, st_id")
      .eq("tugas_id", tugasId)
      .eq("kegiatan_id", id)
      .maybeSingle();
    if (eBaca) throw new Error(eBaca.message);
    if (!t) return galat("Penugasan tidak ditemukan.", 404);
    if (t.st_id) return galat("Penugasan sudah tercantum di surat tugas dan tidak dapat dihapus.", 409);

    const hitung = async (tabel: "sampel_lapangan" | "laporan_perjadin") => {
      const { count, error } = await sb.from(tabel).select("tugas_id", { count: "exact", head: true }).eq("tugas_id", tugasId);
      if (error) throw new Error(error.message);
      return count ?? 0;
    };
    if ((await hitung("sampel_lapangan")) > 0) return galat("Penugasan sudah memiliki sampel lapangan dan tidak dapat dihapus.", 409);
    if ((await hitung("laporan_perjadin")) > 0) return galat("Penugasan sudah memiliki laporan perjadin dan tidak dapat dihapus.", 409);

    const { error } = await sb.from("penugasan_petugas").delete().eq("tugas_id", tugasId).eq("kegiatan_id", id);
    if (error) throw new Error(error.message);
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("[penugasan DELETE]", e);
    return galat("Gagal menghapus penugasan.", 500);
  }
}
