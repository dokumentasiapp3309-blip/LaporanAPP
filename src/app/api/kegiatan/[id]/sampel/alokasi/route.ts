// 14.1 — Alokasi/realokasi sampel lewat UI.
//  GET  -> { kegiatan, arsip, maks_pindah, total, items[], petugas[] }
//  POST { tugas_id, sampel_ids[] } -> { ok, dipindah, sudah_di_tujuan, terkunci, tidak_ditemukan }
// Hanya pengelola kegiatan; Viewer ditolak. id_pegawai tidak pernah diambil/dikirim.
import { NextRequest, NextResponse } from "next/server";
import { getKegiatanHak } from "@/lib/auth";
import { ambilSesi, galat } from "@/lib/perjadin-akses";
import { getSupabaseAdmin } from "@/lib/supabase";
import { ambilSemua, potong } from "@/lib/supabase-util";
import { RE_UUID } from "@/lib/validators";
import { catatAudit } from "@/lib/audit";
import { verifySession } from "@/lib/auth";

const PERAN_PENGELOLA = ["Admin", "Ketua Tim", "Pembuat", "Operator"];
const MAKS_PINDAH = 2000;

type Ctx = { params: Promise<{ id: string }> };
type Klien = ReturnType<typeof getSupabaseAdmin>;
type HasilHak = NonNullable<Awaited<ReturnType<typeof getKegiatanHak>>>;

interface BarisSampel {
  sampel_id: string;
  jenis_sampel: string;
  status_sampel: string;
  tugas_id: string | null;
  menggantikan_sampel_id: string | null;
  dialihkan_dari_tugas_id: string | null;
  nama_responden: string;
  alamat: string | null;
  nks: string | null;
  no_urut_ruta: string | null;
  kec_id: string;
  desa_id: string;
  id_sub_sls: string | null;
}

interface BarisTugas {
  tugas_id: string;
  user_id: string;
  pengawas_id: string | null;
  status_tugas: string | null;
}

/** null = boleh dipindah. Pasangan ganti/alih ikut dikunci agar relasi utama-cadangan tidak rusak. */
function alasanKunci(s: Pick<BarisSampel, "status_sampel" | "menggantikan_sampel_id" | "dialihkan_dari_tugas_id">): string | null {
  if (s.status_sampel !== "BELUM") return "Sudah dikerjakan";
  if (s.menggantikan_sampel_id) return "Dipakai sebagai pengganti";
  if (s.dialihkan_dari_tugas_id) return "Titipan pengalihan";
  return null;
}

/** Sesi -> UUID -> hak lihat (404) -> pengelola, bukan Viewer (403) -> Lapangan (409). */
async function periksa(ctx: Ctx): Promise<{ res: NextResponse } | { id: string; k: HasilHak }> {
  const sesi = await ambilSesi();
  if ("res" in sesi) return sesi;
  const { id } = await ctx.params;
  if (!RE_UUID.test(id)) return { res: galat(404, "Kegiatan tidak ditemukan.") };
  const k = await getKegiatanHak(sesi.uid, id);
  if (!k) return { res: galat(404, "Kegiatan tidak ditemukan.") };
  const viewer = k.isViewer === true && !k.isAdmin;
  if (viewer || !(k.isAdmin || k.hak.peranSaya.some((p) => PERAN_PENGELOLA.includes(p)))) {
    return { res: galat(403, "Hanya pengelola kegiatan yang dapat mengalokasikan sampel.") };
  }
  if (k.kegiatan.tipe_kegiatan !== "LAPANGAN") return { res: galat(409, "Sampel lapangan hanya untuk kegiatan Lapangan.") };
  return { id, k };
}

async function ambilTugas(sb: Klien, kegiatanId: string): Promise<BarisTugas[]> {
  return ambilSemua<BarisTugas>((a, b) =>
    sb.from("penugasan_petugas").select("tugas_id, user_id, pengawas_id, status_tugas").eq("kegiatan_id", kegiatanId).order("tugas_id").range(a, b),
  );
}

/** Baca tabel rujukan per potongan id -> Map(kunci, nama). */
async function petaNama(sb: Klien, tabel: string, kunci: string, kolom: string, ids: (string | null)[]) {
  const hasil = new Map<string, string>();
  const unik = Array.from(new Set(ids.filter((x): x is string => !!x)));
  for (const bagian of potong(unik, 100)) {
    const { data, error } = await sb.from(tabel).select(`${kunci}, ${kolom}`).in(kunci, bagian);
    if (error) throw new Error(error.message);
    for (const x of (data ?? []) as unknown as Record<string, string | null>[]) hasil.set(String(x[kunci]), x[kolom] ?? "");
  }
  return hasil;
}

export async function GET(_req: NextRequest, ctx: Ctx) {
  try {
    const c = await periksa(ctx);
    if ("res" in c) return c.res;
    const { id, k } = c;
    const sb = getSupabaseAdmin();
    const rows = await ambilSemua<BarisSampel>((a, b) =>
      sb
        .from("sampel_lapangan")
        .select(
          "sampel_id, jenis_sampel, status_sampel, tugas_id, menggantikan_sampel_id, dialihkan_dari_tugas_id, nama_responden, alamat, nks, no_urut_ruta, kec_id, desa_id, id_sub_sls",
        )
        .eq("kegiatan_id", id)
        .order("sampel_id")
        .range(a, b),
    );
    const tugas = await ambilTugas(sb, id);
    const [user, kec, desa, sls, kodeKec, kodeDesa] = await Promise.all([
      petaNama(sb, "users", "user_id", "nama_lengkap", tugas.flatMap((t) => [t.user_id, t.pengawas_id])),
      petaNama(sb, "master_kecamatan", "kec_id", "nama_kec", rows.map((r) => r.kec_id)),
      petaNama(sb, "master_desa", "desa_id", "nama_desa", rows.map((r) => r.desa_id)),
      petaNama(sb, "master_sub_sls", "id_sub_sls", "nama_sls", rows.map((r) => r.id_sub_sls)),
      petaNama(sb, "master_kecamatan", "kec_id", "kode_kec", rows.map((r) => r.kec_id)),
      petaNama(sb, "master_desa", "desa_id", "kode_desa", rows.map((r) => r.desa_id)),
    ]);

    const aktif = await petaNama(sb, "users", "user_id", "is_aktif", tugas.map((t) => t.user_id));
    const jumlah = new Map<string, number>();
    for (const r of rows) if (r.tugas_id) jumlah.set(r.tugas_id, (jumlah.get(r.tugas_id) ?? 0) + 1);

    const items = rows
      .map((r) => ({
        sampel_id: r.sampel_id,
        jenis_sampel: r.jenis_sampel,
        status_sampel: r.status_sampel,
        tugas_id: r.tugas_id,
        nama_responden: r.nama_responden,
        alamat: r.alamat,
        nks: r.nks,
        no_urut_ruta: r.no_urut_ruta,
        kec_id: r.kec_id,
        kode_kec: (kodeKec.get(r.kec_id) ?? "").trim(),
        nama_kec: kec.get(r.kec_id) ?? "",
        desa_id: r.desa_id,
        kode_desa: (kodeDesa.get(r.desa_id) ?? "").trim(),
        nama_desa: desa.get(r.desa_id) ?? "",
        id_sub_sls: r.id_sub_sls,
        nama_sls: r.id_sub_sls ? sls.get(r.id_sub_sls) ?? "" : "",
        alasan_kunci: alasanKunci(r),
      }))
      .sort(
        (a, b) =>
          a.kode_kec.localeCompare(b.kode_kec, "id", { numeric: true }) ||
          a.kode_desa.localeCompare(b.kode_desa, "id", { numeric: true }) ||
          String(a.id_sub_sls ?? "~").localeCompare(String(b.id_sub_sls ?? "~")) ||
          String(a.no_urut_ruta ?? "").localeCompare(String(b.no_urut_ruta ?? ""), "id", { numeric: true }) ||
          a.nama_responden.localeCompare(b.nama_responden, "id"),
      );

    // Semua tugas dikirim (untuk saring & nama pemilik); hanya Pencacah (PENDATAAN) yang boleh menjadi tujuan.
    const petugas = tugas
      .map((t) => ({
        tugas_id: t.tugas_id,
        nama: user.get(t.user_id) ?? "",
        status_tugas: t.status_tugas,
        nama_pengawas: t.pengawas_id ? user.get(t.pengawas_id) ?? "" : "",
        jumlah: jumlah.get(t.tugas_id) ?? 0,
        bisa_menerima: t.status_tugas === "PENDATAAN" && String(aktif.get(t.user_id)) !== "false",
      }))
      .sort((a, b) => a.nama.localeCompare(b.nama, "id"));

    return NextResponse.json({
      kegiatan: { kegiatan_id: id, nama_kegiatan: String(k.kegiatan.nama_kegiatan ?? "") },
      arsip: k.kegiatan.status_kegiatan === "ARSIP",
      maks_pindah: MAKS_PINDAH,
      total: items.length,
      items,
      petugas,
    });
  } catch (e) {
    console.error("[sampel alokasi GET]", e);
    return galat(500, "Gagal memuat daftar alokasi sampel.");
  }
}

export async function POST(req: NextRequest, ctx: Ctx) {
  try {
    const c = await periksa(ctx);
    if ("res" in c) return c.res;
    const { id, k } = c;
    if (k.kegiatan.status_kegiatan === "ARSIP") return galat(409, "Kegiatan sudah diarsipkan.");
    if (!k.hak.bisaUbah) return galat(403, "Anda tidak berhak mengubah kegiatan ini.");

    const body = (await req.json().catch(() => null)) as { tugas_id?: unknown; sampel_ids?: unknown } | null;
    const tujuan = typeof body?.tugas_id === "string" ? body.tugas_id : "";
    if (!RE_UUID.test(tujuan)) return galat(400, "Pilih petugas tujuan.");
    const mentah = Array.isArray(body?.sampel_ids) ? body.sampel_ids : [];
    if (mentah.length === 0) return galat(400, "Pilih minimal satu sampel.");
    if (mentah.length > MAKS_PINDAH) return galat(400, `Maksimal ${MAKS_PINDAH} sampel sekali pindah.`);
    if (!mentah.every((x): x is string => typeof x === "string" && RE_UUID.test(x))) return galat(400, "Daftar sampel tidak valid.");
    const ids = Array.from(new Set(mentah.map((x) => String(x).toLowerCase())));

    const sb = getSupabaseAdmin();
    const { data: tugas, error: galatTugas } = await sb
      .from("penugasan_petugas")
      .select("tugas_id, user_id, status_tugas")
      .eq("kegiatan_id", id)
      .eq("tugas_id", tujuan)
      .maybeSingle();
    if (galatTugas) throw new Error(galatTugas.message);
    if (!tugas) return galat(400, "Petugas tujuan tidak ada di Penugasan kegiatan ini.");
    if (tugas.status_tugas !== "PENDATAAN") return galat(400, "Sampel hanya dapat dialokasikan ke Pencacah.");

    const { data: akun, error: galatAkun } = await sb.from("users").select("is_aktif").eq("user_id", tugas.user_id).maybeSingle();
    if (galatAkun) throw new Error(galatAkun.message);
    if (akun?.is_aktif === false) return galat(400, "Petugas tujuan nonaktif.");

    let ditemukan = 0;
    let sudahDiTujuan = 0;
    let terkunci = 0;
    const kandidat: string[] = [];
    for (const bagian of potong(ids, 100)) {
      const { data, error } = await sb
        .from("sampel_lapangan")
        .select("sampel_id, status_sampel, tugas_id, menggantikan_sampel_id, dialihkan_dari_tugas_id")
        .eq("kegiatan_id", id)
        .in("sampel_id", bagian);
      if (error) throw new Error(error.message);
      for (const s of (data ?? []) as BarisSampel[]) {
        ditemukan++;
        if (s.tugas_id === tujuan) sudahDiTujuan++;
        else if (alasanKunci(s)) terkunci++;
        else kandidat.push(s.sampel_id);
      }
    }

    // Syarat diulang di UPDATE: sampel yang baru saja dikerjakan petugas tetap tidak ikut pindah.
    let dipindah = 0;
    for (const bagian of potong(kandidat, 100)) {
      const { data, error } = await sb
        .from("sampel_lapangan")
        .update({ tugas_id: tujuan })
        .eq("kegiatan_id", id)
        .in("sampel_id", bagian)
        .eq("status_sampel", "BELUM")
        .is("menggantikan_sampel_id", null)
        .is("dialihkan_dari_tugas_id", null)
        .select("sampel_id");
      if (error) throw new Error(error.message);
      dipindah += data?.length ?? 0;
    }
    terkunci += kandidat.length - dipindah;

    catatAudit(req, { userId: (await verifySession())?.userId, aksi: "SAMPEL_ALOKASI", entitas: "sampel_lapangan", entitasId: null, kegiatanId: id, ringkasan: `Pindah alokasi ${dipindah} sampel`, metadata: { tujuan } });
    return NextResponse.json({ ok: true, dipindah, sudah_di_tujuan: sudahDiTujuan, terkunci, tidak_ditemukan: ids.length - ditemukan });
  } catch (e) {
    console.error("[sampel alokasi POST]", e);
    return galat(500, "Gagal memindahkan sampel. Sebagian mungkin sudah pindah; muat ulang daftar.");
  }
}
