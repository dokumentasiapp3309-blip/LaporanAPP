// 12.1 — Updating SLS.
//  GET    -> { arsip, pengelola, items[], petugas[] }  (petugas[] hanya untuk pengelola)
//  GET    ?master=kec | ?master=desa&kec_id= | ?master=sls&desa_id= -> { pilihan[{id,nama}] }  pengelola (12.2)
//  POST   { tugas_id, id_sub_sls[] } -> { ok, dibagi }              pengelola; status yang sudah ada dipertahankan
//  DELETE { id_sub_sls[] }           -> { ok, dihapus, dipertahankan } pengelola; hanya yang masih BELUM
//  PATCH  { id_sub_sls, status }     -> { ok, status }              pengelola atau petugas pemilik SLS
// id_pegawai tidak pernah diambil/dikirim.
import { NextRequest, NextResponse } from "next/server";
import { getKegiatanHak } from "@/lib/auth";
import { ambilSesi, galat } from "@/lib/perjadin-akses";
import { getSupabaseAdmin } from "@/lib/supabase";
import { ambilSemua, potong } from "@/lib/supabase-util";
import { RE_UUID } from "@/lib/validators";
import { bacaDaftarSls, MAKS_SLS_SEKALI, statusUpdatingSah } from "@/lib/updating";

const PERAN_PENGELOLA = ["Admin", "Ketua Tim", "Pembuat", "Operator"];

type Ctx = { params: Promise<{ id: string }> };

interface Konteks {
  id: string;
  uid: string;
  arsip: boolean;
  pengelola: boolean;
  lihatSemua: boolean;
}

interface BarisUpdating {
  id_sub_sls: string;
  tugas_id: string | null;
  status: string;
  status_at: string | null;
}

interface BarisTugas {
  tugas_id: string;
  user_id: string;
  pengawas_id: string | null;
  status_tugas: string | null;
}

/** Sesi -> UUID -> hak lihat (404) -> Lapangan & updating aktif (409). */
async function periksa(ctx: Ctx): Promise<{ res: NextResponse } | { c: Konteks }> {
  const sesi = await ambilSesi();
  if ("res" in sesi) return sesi;
  const { id } = await ctx.params;
  if (!RE_UUID.test(id)) return { res: galat(404, "Kegiatan tidak ditemukan.") };
  const k = await getKegiatanHak(sesi.uid, id);
  if (!k) return { res: galat(404, "Kegiatan tidak ditemukan.") };
  if (k.kegiatan.tipe_kegiatan !== "LAPANGAN") return { res: galat(409, "Updating SLS hanya untuk kegiatan Lapangan.") };
  if (k.kegiatan.ada_updating !== true) return { res: galat(409, "Updating tidak diaktifkan untuk kegiatan ini.") };
  const viewer = k.isViewer && !k.isAdmin;
  const pengelola = !viewer && (k.isAdmin || k.hak.peranSaya.some((p) => PERAN_PENGELOLA.includes(p)));
  return { c: { id, uid: sesi.uid, arsip: k.kegiatan.status_kegiatan === "ARSIP", pengelola, lihatSemua: pengelola || viewer } };
}

/** Penolakan bersama untuk POST/DELETE. */
function tolakKelola(c: Konteks): NextResponse | null {
  if (!c.pengelola) return galat(403, "Hanya pengelola kegiatan yang dapat membagi SLS.");
  if (c.arsip) return galat(409, "Kegiatan sudah diarsipkan.");
  return null;
}

async function bacaBody(req: NextRequest): Promise<Record<string, unknown>> {
  const b: unknown = await req.json().catch(() => null);
  return b && typeof b === "object" ? (b as Record<string, unknown>) : {};
}

async function ambilTugas(kegiatanId: string): Promise<BarisTugas[]> {
  const sb = getSupabaseAdmin();
  return ambilSemua<BarisTugas>((a, b) =>
    sb.from("penugasan_petugas").select("tugas_id, user_id, pengawas_id, status_tugas").eq("kegiatan_id", kegiatanId).order("tugas_id").range(a, b),
  );
}

/** Baca tabel rujukan per potongan id -> Map(id, baris). */
async function petaBaris(tabel: string, kunci: string, kolom: string, ids: (string | null)[]) {
  const sb = getSupabaseAdmin();
  const hasil = new Map<string, Record<string, string | null>>();
  const unik = Array.from(new Set(ids.filter((x): x is string => !!x)));
  for (const bagian of potong(unik, 100)) {
    const { data, error } = await sb.from(tabel).select(`${kunci}, ${kolom}`).in(kunci, bagian);
    if (error) throw new Error(`${tabel}: ${error.message}`);
    for (const x of (data ?? []) as unknown as Record<string, string | null>[]) hasil.set(String(x[kunci]), x);
  }
  return hasil;
}

/** 12.2 — Pilihan wilayah dari master untuk membagi SLS: kecamatan -> desa -> SLS aktif. */
async function pilihanMaster(tingkat: string, sp: URLSearchParams): Promise<NextResponse> {
  const sb = getSupabaseAdmin();
  const urut = (a: { nama: string }, b: { nama: string }) => a.nama.localeCompare(b.nama, "id", { numeric: true });
  if (tingkat === "kec") {
    const rows = await ambilSemua<{ kec_id: string; nama_kec: string; is_aktif: boolean }>((a, b) =>
      sb.from("master_kecamatan").select("kec_id, nama_kec, is_aktif").order("kec_id").range(a, b),
    );
    return NextResponse.json({ pilihan: rows.filter((x) => x.is_aktif !== false).map((x) => ({ id: x.kec_id, nama: x.nama_kec })).sort(urut) });
  }
  if (tingkat === "desa") {
    const kecId = sp.get("kec_id") ?? "";
    if (!kecId || kecId.length > 50) return galat(400, "Kecamatan tidak valid.");
    const rows = await ambilSemua<{ desa_id: string; nama_desa: string }>((a, b) =>
      sb.from("master_desa").select("desa_id, nama_desa").eq("kec_id", kecId).order("desa_id").range(a, b),
    );
    return NextResponse.json({ pilihan: rows.map((x) => ({ id: x.desa_id, nama: x.nama_desa })).sort(urut) });
  }
  if (tingkat === "sls") {
    const desaId = sp.get("desa_id") ?? "";
    if (!desaId || desaId.length > 50) return galat(400, "Desa tidak valid.");
    const rows = await ambilSemua<{ id_sub_sls: string; nama_sls: string | null; is_aktif: boolean }>((a, b) =>
      sb.from("master_sub_sls").select("id_sub_sls, nama_sls, is_aktif").eq("desa_id", desaId).order("id_sub_sls").range(a, b),
    );
    return NextResponse.json({ pilihan: rows.filter((x) => x.is_aktif !== false).map((x) => ({ id: x.id_sub_sls, nama: x.nama_sls ?? "" })) });
  }
  return galat(400, "Permintaan tidak dikenal.");
}

export async function GET(req: NextRequest, ctx: Ctx) {
  try {
    const p = await periksa(ctx);
    if ("res" in p) return p.res;
    const { c } = p;
    const master = req.nextUrl.searchParams.get("master");
    if (master !== null) {
      if (!c.pengelola) return galat(403, "Hanya pengelola kegiatan yang dapat membagi SLS.");
      return await pilihanMaster(master, req.nextUrl.searchParams);
    }
    const sb = getSupabaseAdmin();
    const tugas = await ambilTugas(c.id);
    // Selain pengelola/Viewer: hanya SLS milik sendiri atau milik binaan.
    const tampak = new Set(tugas.filter((t) => t.user_id === c.uid || t.pengawas_id === c.uid).map((t) => t.tugas_id));
    if (!c.lihatSemua && tampak.size === 0) return galat(403, "Anda tidak memiliki SLS pada kegiatan ini.");

    const semua = await ambilSemua<BarisUpdating>((a, b) =>
      sb.from("updating_sls").select("id_sub_sls, tugas_id, status, status_at").eq("kegiatan_id", c.id).order("id_sub_sls").range(a, b),
    );
    const rows = c.lihatSemua ? semua : semua.filter((r) => r.tugas_id !== null && tampak.has(r.tugas_id));

    const [sls, user] = await Promise.all([
      petaBaris("master_sub_sls", "id_sub_sls", "nama_sls, kec_id, desa_id", rows.map((r) => r.id_sub_sls)),
      petaBaris("users", "user_id", "nama_lengkap", tugas.map((t) => t.user_id)),
    ]);
    const [kec, desa] = await Promise.all([
      petaBaris("master_kecamatan", "kec_id", "nama_kec", Array.from(sls.values(), (w) => w.kec_id)),
      petaBaris("master_desa", "desa_id", "nama_desa", Array.from(sls.values(), (w) => w.desa_id)),
    ]);
    const namaTugas = new Map(tugas.map((t) => [t.tugas_id, user.get(t.user_id)?.nama_lengkap ?? ""]));
    const milikSaya = new Set(tugas.filter((t) => t.user_id === c.uid).map((t) => t.tugas_id));

    const items = rows.map((r) => {
      const w = sls.get(r.id_sub_sls);
      const milik = r.tugas_id !== null && milikSaya.has(r.tugas_id);
      return {
        id_sub_sls: r.id_sub_sls,
        nama_sls: w?.nama_sls ?? "",
        nama_desa: desa.get(w?.desa_id ?? "")?.nama_desa ?? "",
        nama_kec: kec.get(w?.kec_id ?? "")?.nama_kec ?? "",
        tugas_id: r.tugas_id,
        nama_petugas: r.tugas_id ? (namaTugas.get(r.tugas_id) ?? "") : "",
        status: r.status,
        status_at: r.status_at,
        bisa_ubah: !c.arsip && (c.pengelola || milik),
      };
    });
    const petugas = c.pengelola
      ? tugas
          .filter((t) => t.status_tugas === "PENDATAAN")
          .map((t) => ({ tugas_id: t.tugas_id, nama: namaTugas.get(t.tugas_id) ?? "" }))
          .sort((a, b) => a.nama.localeCompare(b.nama, "id"))
      : [];

    return NextResponse.json({ arsip: c.arsip, pengelola: c.pengelola, items, petugas });
  } catch (e) {
    console.error("[updating GET]", e);
    return galat(500, "Gagal memuat daftar updating SLS.");
  }
}

export async function POST(req: NextRequest, ctx: Ctx) {
  try {
    const p = await periksa(ctx);
    if ("res" in p) return p.res;
    const { c } = p;
    const tolak = tolakKelola(c);
    if (tolak) return tolak;

    const body = await bacaBody(req);
    const tugasId = typeof body.tugas_id === "string" ? body.tugas_id : "";
    if (!RE_UUID.test(tugasId)) return galat(400, "Pilih petugas tujuan.");
    const ids = bacaDaftarSls(body.id_sub_sls);
    if (!ids) return galat(400, `Pilih 1 sampai ${MAKS_SLS_SEKALI} SLS.`);

    const sb = getSupabaseAdmin();
    const { data: tugas, error: eTugas } = await sb
      .from("penugasan_petugas")
      .select("tugas_id, status_tugas")
      .eq("kegiatan_id", c.id)
      .eq("tugas_id", tugasId)
      .maybeSingle();
    if (eTugas) throw new Error(eTugas.message);
    if (!tugas) return galat(400, "Petugas tujuan tidak ada di Penugasan kegiatan ini.");
    if (tugas.status_tugas !== "PENDATAAN") return galat(400, "SLS hanya dapat dibagi ke Pencacah.");

    const sah = new Set<string>();
    for (const bagian of potong(ids, 100)) {
      const { data, error } = await sb.from("master_sub_sls").select("id_sub_sls, is_aktif").in("id_sub_sls", bagian);
      if (error) throw new Error(error.message);
      for (const w of data ?? []) if (w.is_aktif !== false) sah.add(String(w.id_sub_sls));
    }
    const asing = ids.filter((x) => !sah.has(x));
    if (asing.length) {
      return galat(422, `SLS tidak ada di master Sub SLS atau nonaktif: ${asing.slice(0, 5).join(", ")}${asing.length > 5 ? ", …" : ""}.`);
    }

    // Kolom status tidak dikirim: baris baru memakai default BELUM, baris lama hanya berganti petugas.
    const { error } = await sb
      .from("updating_sls")
      .upsert(
        ids.map((x) => ({ kegiatan_id: c.id, id_sub_sls: x, tugas_id: tugasId })),
        { onConflict: "kegiatan_id,id_sub_sls" },
      );
    if (error) throw new Error(error.message);
    return NextResponse.json({ ok: true, dibagi: ids.length });
  } catch (e) {
    console.error("[updating POST]", e);
    return galat(500, "Gagal membagi SLS.");
  }
}

export async function DELETE(req: NextRequest, ctx: Ctx) {
  try {
    const p = await periksa(ctx);
    if ("res" in p) return p.res;
    const { c } = p;
    const tolak = tolakKelola(c);
    if (tolak) return tolak;

    const ids = bacaDaftarSls((await bacaBody(req)).id_sub_sls);
    if (!ids) return galat(400, `Pilih 1 sampai ${MAKS_SLS_SEKALI} SLS.`);

    const sb = getSupabaseAdmin();
    let dihapus = 0;
    for (const bagian of potong(ids, 100)) {
      const { data, error } = await sb
        .from("updating_sls")
        .delete()
        .eq("kegiatan_id", c.id)
        .eq("status", "BELUM")
        .in("id_sub_sls", bagian)
        .select("id_sub_sls");
      if (error) throw new Error(error.message);
      dihapus += data?.length ?? 0;
    }
    return NextResponse.json({ ok: true, dihapus, dipertahankan: ids.length - dihapus });
  } catch (e) {
    console.error("[updating DELETE]", e);
    return galat(500, "Gagal membatalkan pembagian SLS.");
  }
}

export async function PATCH(req: NextRequest, ctx: Ctx) {
  try {
    const p = await periksa(ctx);
    if ("res" in p) return p.res;
    const { c } = p;
    if (c.arsip) return galat(409, "Kegiatan sudah diarsipkan.");

    const body = await bacaBody(req);
    const idSls = typeof body.id_sub_sls === "string" ? body.id_sub_sls.trim() : "";
    if (!idSls) return galat(400, "SLS tidak valid.");
    const status = body.status;
    if (!statusUpdatingSah(status)) return galat(422, "Status harus BELUM, SEDANG, atau SELESAI.");

    const sb = getSupabaseAdmin();
    const { data: baris, error: eBaca } = await sb
      .from("updating_sls")
      .select("tugas_id")
      .eq("kegiatan_id", c.id)
      .eq("id_sub_sls", idSls)
      .maybeSingle();
    if (eBaca) throw new Error(eBaca.message);
    if (!baris) return galat(404, "SLS belum dibagi pada kegiatan ini.");

    if (!c.pengelola) {
      const milik = (await ambilTugas(c.id)).some((t) => t.user_id === c.uid && t.tugas_id === baris.tugas_id);
      if (!milik) return galat(403, "Anda tidak berhak mengubah SLS ini.");
    }

    let q = sb
      .from("updating_sls")
      .update({ status, status_at: new Date().toISOString(), status_by: c.uid })
      .eq("kegiatan_id", c.id)
      .eq("id_sub_sls", idSls);
    // Anti balapan: petugas tidak boleh mengubah SLS yang baru saja dipindah ke orang lain.
    if (!c.pengelola) q = q.eq("tugas_id", String(baris.tugas_id));
    const { data, error } = await q.select("id_sub_sls");
    if (error) throw new Error(error.message);
    if (!data?.length) return galat(409, "Pembagian SLS baru saja berubah. Muat ulang daftar.");
    return NextResponse.json({ ok: true, status });
  } catch (e) {
    console.error("[updating PATCH]", e);
    return galat(500, "Gagal menyimpan status SLS.");
  }
}
