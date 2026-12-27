import { NextRequest, NextResponse } from "next/server";
import { getKegiatanHak, requireSession } from "@/lib/auth";
import { getSupabaseAdmin } from "@/lib/supabase";
import { ambilSemua, idPengguna, potong } from "@/lib/supabase-util";
import { periksaPeranGanda } from "@/lib/monitoring";
import { teksDomisili, type ProfilDomisili } from "@/lib/domisili";
import {
  MAKS_PERJADIN,
  MAKS_PETUGAS_SEKALI,
  RE_UUID,
  validateDaftarId,
  validatePenugasanInput,
} from "@/lib/validators";
import { catatAudit, ipDari } from "@/lib/audit";

/**
 * P4.1 — Penugasan petugas (tabel penugasan_petugas), hanya kegiatan LAPANGAN.
 *  GET    -> { kegiatan, hak{bisaUbah, lihat_semua}, items[], ... }
 *  GET    ?opsi=1 -> { opsi: { users[] } }  (hanya yang boleh mengubah; dipanggil saat form dibuka)
 *  POST   -> { user_ids[], status_tugas, uraian_kegiatan, tgl_mulai_tugas, tgl_selesai_tugas, kec_id?, desa_id?, pengawas_id?, max_perjadin? }
 *  PUT    -> { tugas_id, ...bidang yang sama tanpa user_ids }  (ubah satu penugasan)
 *  PATCH  -> { tugas_ids[], pengawas_id | null }               (set pengawas massal)
 *  DELETE -> ?tugas_id=
 *  POST   -> { mode: "alokasi", alokasi: [{ pengawas_id, user_ids[] }], ...bidang bersama }  (AL.1, form PML–PPL)
 *  GET    ?salin=<kegiatan_id> -> { pasangan: [{ pengawas_id, user_ids[] }] }  (pasangan PML–PPL kegiatan lain)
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

/** Domisili singkat per user_id; hanya untuk Mitra. */
async function bacaDomisili(users: { user_id: string; status_pegawai?: string | null }[]): Promise<Map<string, string>> {
  const sb = getSupabaseAdmin();
  const ids = Array.from(new Set(users.filter((u) => u.status_pegawai === "MITRA").map((u) => u.user_id)));
  const profil = new Map<string, ProfilDomisili>();
  await Promise.all(
    potong(ids, 100).map(async (bagian) => {
      const { data, error } = await sb.from("mitra_profil").select("user_id, domisili_dalam, kab_nama, kec_nama, desa_nama").in("user_id", bagian);
      if (error) throw new Error(error.message);
      for (const p of (data ?? []) as (ProfilDomisili & { user_id: string })[]) profil.set(p.user_id, p);
    }),
  );
  return new Map(ids.map((id) => [id, teksDomisili(profil.get(id))]));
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

/** id -> nama wilayah, hanya untuk id yang dipakai. */
async function bacaNamaWilayah(tabel: "master_kecamatan" | "master_desa", kunci: string, kolom: string, nilai: (string | null)[]): Promise<Map<string, string>> {
  const peta = new Map<string, string>();
  for (const bagian of potong(Array.from(new Set(nilai.filter((x): x is string => !!x))), 100)) {
    const { data, error } = await getSupabaseAdmin().from(tabel).select(`${kunci}, ${kolom}`).in(kunci, bagian);
    if (error) throw new Error(error.message);
    for (const w of (data ?? []) as unknown as Record<string, string>[]) peta.set(w[kunci], w[kolom]);
  }
  return peta;
}

/** Pilihan petugas untuk form (tanpa id_pegawai). */
async function bacaOpsiPetugas() {
  const users = await ambilSemua<UserRow>((a, b) =>
    getSupabaseAdmin().from("users").select("user_id, nama_lengkap, jabatan, status_pegawai").eq("is_aktif", true).order("nama_lengkap").order("user_id").range(a, b),
  );
  const dipakai = users.slice(0, USERS_MAKS);
  const domisili = await bacaDomisili(dipakai);
  return dipakai.map((u) => ({ ...u, domisili: domisili.get(u.user_id) ?? null }));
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

/* AL.3/AL.6 — satu orang satu peran; hanya Pencacah yang ber-pengawas. Data lama yang melanggar tidak diubah otomatis. */
type BarisTim = { tugas_id: string; user_id: string; status_tugas: string; pengawas_id: string | null };

const bacaTim = (kegiatanId: string) =>
  ambilSemua<BarisTim>((a, b) =>
    getSupabaseAdmin().from("penugasan_petugas").select("tugas_id, user_id, status_tugas, pengawas_id").eq("kegiatan_id", kegiatanId).order("tugas_id").range(a, b),
  );
/** PML hanya boleh berstatus Pengawas atau belum bertugas. */
const bisaJadiPml = (tim: BarisTim[], u: string) => tim.every((r) => r.user_id !== u || r.status_tugas === "PENGAWASAN");
const punyaPpl = (tim: BarisTim[], u: string) => tim.some((r) => r.pengawas_id === u && r.user_id !== u);
const punyaBaris = (tim: BarisTim[], u: string) => tim.some((r) => r.user_id === u);
const GALAT_PML = "Pencacah atau Supervisor tidak boleh menjadi pengawas.";
const GALAT_SUDAH_PML = "sudah menjadi PML, jadi hanya boleh berstatus Pengawas.";

/** Baris penugasan Pengawas untuk PML yang belum bertugas (wilayah tidak diisi karena membawahi banyak PPL). */
function barisPml(kegiatanId: string, pmlId: string, d: { uraian_kegiatan: string; tgl_mulai_tugas: string; tgl_selesai_tugas: string; max_perjadin: number }) {
  return {
    kegiatan_id: kegiatanId,
    user_id: pmlId,
    status_tugas: "PENGAWASAN",
    uraian_kegiatan: d.uraian_kegiatan,
    tgl_mulai_tugas: d.tgl_mulai_tugas,
    tgl_selesai_tugas: d.tgl_selesai_tugas,
    max_perjadin: d.max_perjadin,
    pengawas_id: null,
    kec_id: null,
    desa_id: null,
  };
}

/** AL.4 — isian penugasan Pengawas yang dibuat otomatis (blok "pengawas" pada body). */
const isianPml = (raw: unknown) =>
  validatePenugasanInput({ ...(raw && typeof raw === "object" ? raw : {}), status_tugas: "PENGAWASAN", kec_id: null, desa_id: null, pengawas_id: null });
// Indeks unik uq_penugasan_kegiatan_user (p8-20): satu orang satu penugasan per kegiatan.
const GALAT_GANDA = "Ada petugas yang baru saja ditugaskan di kegiatan ini (mungkin oleh pengguna lain atau tombol tertekan dua kali), jadi penyimpanan ditolak. Muat ulang halaman, lalu periksa daftar penugasan.";
const galatPml = (errors: string[]) => galat(`Isian Pengawas: ${errors.join(" ")}`, 422);

/** AL.7 — maks. perjadin yang diturunkan tidak boleh di bawah jumlah laporan yang sudah dibuat. */
async function laporanMelebihi(tugasIds: string[], maks: number): Promise<number> {
  const jumlah = new Map<string, number>();
  for (const bagian of potong(tugasIds, 100)) {
    const rows = await ambilSemua<{ tugas_id: string }>((a, b) =>
      getSupabaseAdmin().from("laporan_perjadin").select("tugas_id").in("tugas_id", bagian).order("tugas_id").range(a, b),
    );
    for (const r of rows) jumlah.set(r.tugas_id, (jumlah.get(r.tugas_id) ?? 0) + 1);
  }
  return Array.from(jumlah.values()).filter((n) => n > maks).length;
}
const BIDANG_SERENTAK = ["uraian_kegiatan", "tgl_mulai_tugas", "tgl_selesai_tugas", "max_perjadin"] as const;

/** AL.1 — pasangan PML–PPL dari kegiatan sumber; hanya untuk pengelola/Viewer kegiatan itu. */
async function bacaPasangan(userId: string, sumberId: string): Promise<NextResponse> {
  if (!RE_UUID.test(sumberId)) return galat("Kegiatan sumber tidak valid.", 422);
  const k = await getKegiatanHak(userId, sumberId);
  if (!k || !(k.isAdmin || k.hak.peranSaya.some((p) => PERAN_PENGELOLA.includes(p) || p === "Viewer"))) {
    return galat("Anda tidak berhak menyalin dari kegiatan itu.", 403);
  }
  const sb = getSupabaseAdmin();
  const rows = await ambilSemua<{ user_id: string; pengawas_id: string | null; status_tugas: string }>((a, b) =>
    sb.from("penugasan_petugas").select("user_id, pengawas_id, status_tugas").eq("kegiatan_id", sumberId).order("tugas_id").range(a, b),
  );
  const peta = new Map<string, string[]>();
  for (const r of rows) {
    if (r.status_tugas !== "PENDATAAN" || !r.pengawas_id) continue;
    peta.set(r.pengawas_id, [...(peta.get(r.pengawas_id) ?? []), r.user_id]);
  }
  return NextResponse.json({ pasangan: Array.from(peta, ([pengawas_id, user_ids]) => ({ pengawas_id, user_ids })) });
}

/**
 * AL.1 — simpan alokasi. PPL tanpa penugasan dibuatkan (Pencacah); Pencacah tanpa PML hanya diisi pengawasnya;
 * penugasan lain tidak disentuh (ditolak). PML tanpa penugasan dibuatkan penugasan Pengawas.
 */
async function simpanAlokasi(userId: string, id: string, body: Record<string, unknown>, ipAudit: string): Promise<NextResponse> {
  const v = validatePenugasanInput({ ...body, status_tugas: "PENDATAAN", pengawas_id: null });
  if (!v.ok) return galat(v.errors.join(" "), 422);
  const d = v.data;

  const pmlDari = new Map<string, string>(); // PPL -> PML
  for (const g of Array.isArray(body.alokasi) ? (body.alokasi as Record<string, unknown>[]) : []) {
    const pml = String(g?.pengawas_id ?? "");
    for (const u of Array.isArray(g?.user_ids) ? (g.user_ids as unknown[]) : []) {
      const ppl = String(u);
      if (!RE_UUID.test(pml) || !RE_UUID.test(ppl)) return galat("Data alokasi tidak valid.", 422);
      if (pmlDari.has(ppl)) return galat("Satu PPL hanya boleh berada di bawah satu PML.", 422);
      pmlDari.set(ppl, pml);
    }
  }
  const ppl = Array.from(pmlDari.keys());
  const pmls = Array.from(new Set(pmlDari.values()));
  if (ppl.length === 0) return galat("Pilih minimal satu PPL.", 422);
  if (ppl.length > MAKS_PETUGAS_SEKALI) return galat(`Maksimal ${MAKS_PETUGAS_SEKALI} PPL sekali simpan.`, 422);
  if (pmls.some((p) => pmlDari.has(p))) return galat("Seorang PML tidak boleh sekaligus menjadi PPL.", 422);

  const k = await getKegiatanHak(userId, id);
  if (!k) return galat("Kegiatan tidak ditemukan.", 404);
  const tolak = tolakTulis(k);
  if (tolak) return tolak;

  const pengguna = await bacaUsers([...ppl, ...pmls]);
  if ([...ppl, ...pmls].some((u) => !pengguna.get(u)?.is_aktif)) return galat("Ada PML/PPL yang tidak ditemukan atau nonaktif. Muat ulang halaman.", 422);
  const eWil = await periksaWilayah(d.kec_id, d.desa_id);
  if (eWil) return galat(eWil, 422);

  const sb = getSupabaseAdmin();
  const ada = await ambilSemua<{ tugas_id: string; user_id: string; status_tugas: string; pengawas_id: string | null; st_id: string | null }>((a, b) =>
    sb.from("penugasan_petugas").select("tugas_id, user_id, status_tugas, pengawas_id, st_id").eq("kegiatan_id", id).order("tugas_id").range(a, b),
  );
  const terkunci = ada.filter((r) => pmlDari.has(r.user_id) && (r.status_tugas !== "PENDATAAN" || r.pengawas_id));
  if (terkunci.length) {
    const nama = terkunci.slice(0, 5).map((r) => pengguna.get(r.user_id)?.nama_lengkap ?? "-");
    return galat(`Sudah punya PML atau bertugas lain: ${nama.join(", ")}. Muat ulang halaman.`, 409);
  }

  if (pmls.some((u) => !bisaJadiPml(ada, u))) return galat(GALAT_PML, 409);
  const sudahPml = ppl.find((u) => punyaPpl(ada, u));
  if (sudahPml) return galat(`${pengguna.get(sudahPml)?.nama_lengkap} ${GALAT_SUDAH_PML}`, 409);

  const punya = new Set(ada.map((r) => r.user_id));
  const pplBaru = ppl.filter((u) => !punya.has(u));
  const pmlBaru = pmls.filter((u) => !punya.has(u));
  const vp = pmlBaru.length ? isianPml(body.pengawas) : null;
  if (vp && !vp.ok) return galatPml(vp.errors);
  const baris = [
    ...pplBaru.map((u) => ({ ...d, kegiatan_id: id, user_id: u, pengawas_id: pmlDari.get(u)! })),
    ...(vp?.ok ? pmlBaru.map((u) => barisPml(id, u, vp.data)) : []),
  ];
  if (baris.length) {
    const { error } = await sb.from("penugasan_petugas").insert(baris);
    if (error?.code === "23505") return galat(GALAT_GANDA, 409);
    if (error) throw new Error(error.message);
  }

  const lama = ada.filter((r) => pmlDari.has(r.user_id));
  for (const pml of pmls) {
    const ids = lama.filter((r) => pmlDari.get(r.user_id) === pml).map((r) => r.tugas_id);
    for (const bagian of potong(ids, 100)) {
      const { error } = await sb.from("penugasan_petugas").update({ pengawas_id: pml }).eq("kegiatan_id", id).is("pengawas_id", null).in("tugas_id", bagian);
      if (error) throw new Error(error.message);
    }
  }
  catatAudit(ipAudit, { userId: userId, aksi: "PENUGASAN_TAMBAH", entitas: "penugasan_petugas", entitasId: null, kegiatanId: id, ringkasan: `Alokasi ${pplBaru.length} PPL`, metadata: { ppl: pplBaru.length, pml: pmlBaru.length, dipasangkan: lama.length } });
  return NextResponse.json(
    {
      ok: true,
      dibuat: pplBaru.length,
      dipasangkan: lama.length,
      pml_dibuat: pmlBaru.length,
      peringatan: lama.some((r) => r.st_id) ? ["Ada PPL yang surat tugasnya sudah dibuat; buat ulang agar sesuai."] : [],
    },
    { status: 201 },
  );
}

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const s = await sesiAtauGalat();
  if (s instanceof NextResponse) return s;
  if (!RE_UUID.test(id)) return galat("Kegiatan tidak ditemukan.", 404);

  try {
    const salin = req.nextUrl.searchParams.get("salin");
    if (salin !== null) return await bacaPasangan(s.userId, salin);
    const k = await getKegiatanHak(s.userId, id);
    if (!k) return galat("Kegiatan tidak ditemukan.", 404);
    const kg = k.kegiatan;
    if (kg.tipe_kegiatan !== "LAPANGAN") return galat("Penugasan hanya untuk kegiatan Lapangan.", 409);

    const sb = getSupabaseAdmin();
    const bisaUbah = !!k.hak.bisaUbah;
    if (req.nextUrl.searchParams.get("opsi") !== null) {
      if (!bisaUbah) return galat("Anda tidak berhak mengubah penugasan kegiatan ini.", 403);
      return NextResponse.json({ opsi: { users: await bacaOpsiPetugas() } });
    }
    const lihatSemua = k.isAdmin || k.isViewer || k.hak.peranSaya.some((p) => PERAN_PENGELOLA.includes(p));

    const janjiTugas = ambilSemua<TugasRow>((a, b) =>
      sb
        .from("penugasan_petugas")
        .select("tugas_id, user_id, pengawas_id, status_tugas, uraian_kegiatan, tgl_mulai_tugas, tgl_selesai_tugas, kec_id, desa_id, max_perjadin, st_id")
        .eq("kegiatan_id", id)
        .order("tugas_id")
        .range(a, b),
    );
    const semuaTugas = await janjiTugas;
    // Pengawas hanya melihat binaannya (+ tugasnya sendiri); Petugas hanya miliknya.
    const rows = lihatSemua ? semuaTugas : semuaTugas.filter((r) => r.user_id === s.userId || r.pengawas_id === s.userId);
    const [kecamatan, desa, pengguna] = await Promise.all([
      bacaNamaWilayah("master_kecamatan", "kec_id", "nama_kec", rows.map((r) => r.kec_id)),
      bacaNamaWilayah("master_desa", "desa_id", "nama_desa", rows.map((r) => r.desa_id)),
      bacaUsers(rows.flatMap((r) => [r.user_id, ...(r.pengawas_id ? [r.pengawas_id] : [])])),
    ]);
    const domisili = await bacaDomisili([...pengguna.values()]);
    const items = rows
      .map((r) => ({
        domisili: domisili.get(r.user_id) ?? null,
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
        nama_kec: r.kec_id ? (kecamatan.get(r.kec_id) ?? null) : null,
        desa_id: r.desa_id,
        nama_desa: r.desa_id ? (desa.get(r.desa_id) ?? null) : null,
        max_perjadin: r.max_perjadin,
        sudah_st: !!r.st_id,
      }))
      .sort((a, b) => a.nama_petugas.localeCompare(b.nama_petugas, "id"));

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
  if (body.mode === "alokasi") {
    try {
      return await simpanAlokasi(s.userId, id, body, ipDari(req));
    } catch (e) {
      console.error("[penugasan alokasi]", e);
      return galat("Gagal menyimpan alokasi.", 500);
    }
  }
  const daftar = validateDaftarId(body.user_ids, "petugas", MAKS_PETUGAS_SEKALI);
  if (!daftar.ok) return galat(daftar.errors.join(" "), 422);
  const v = validatePenugasanInput(body);
  if (!v.ok) return galat(v.errors.join(" "), 422);
  const d = v.data;
  if (d.status_tugas !== "PENDATAAN") d.pengawas_id = null;
  else if (!d.pengawas_id) return galat("Pengawas wajib dipilih untuk Pencacah.", 422);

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

    const tim = await bacaTim(id);
    if (d.status_tugas !== "PENGAWASAN") {
      const sudahPml = daftar.data.find((u) => punyaPpl(tim, u));
      if (sudahPml) return galat(`${pengguna.get(sudahPml)?.nama_lengkap} ${GALAT_SUDAH_PML}`, 409);
    }
    if (d.pengawas_id && !bisaJadiPml(tim, d.pengawas_id)) return galat(GALAT_PML, 409);
    const pmlBaru: ReturnType<typeof barisPml>[] = [];
    if (d.pengawas_id && !punyaBaris(tim, d.pengawas_id)) {
      const vp = isianPml(body.pengawas);
      if (!vp.ok) return galatPml(vp.errors);
      pmlBaru.push(barisPml(id, d.pengawas_id, vp.data));
    }

    const baris = daftar.data.map((u) => ({ kegiatan_id: id, user_id: u, ...d }));
    const { error } = await sb.from("penugasan_petugas").insert([...pmlBaru, ...baris]);
    if (error?.code === "23505") return galat(GALAT_GANDA, 409);
    if (error) throw new Error(error.message);
    catatAudit(req, { userId: s.userId, aksi: "PENUGASAN_TAMBAH", entitas: "penugasan_petugas", entitasId: null, kegiatanId: id, ringkasan: `Tambah ${baris.length} penugasan`, metadata: null });
    return NextResponse.json({ ok: true, dibuat: baris.length, pml_dibuat: pmlBaru.length }, { status: 201 });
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
  if (d.status_tugas !== "PENDATAAN") d.pengawas_id = null;
  else if (!d.pengawas_id) return galat("Pengawas wajib dipilih untuk Pencacah.", 422);

  try {
    const k = await getKegiatanHak(s.userId, id);
    if (!k) return galat("Kegiatan tidak ditemukan.", 404);
    const tolak = tolakTulis(k);
    if (tolak) return tolak;

    const sb = getSupabaseAdmin();
    const { data: lama, error: eBaca } = await sb
      .from("penugasan_petugas")
      .select("tugas_id, user_id, st_id, status_tugas, pengawas_id, max_perjadin, kec_id, desa_id")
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
      // Pengawas lama yang sudah nonaktif tidak menghalangi perubahan bidang lain.
      const e = d.pengawas_id !== lama.pengawas_id ? await periksaPengawas(d.pengawas_id) : null;
      if (e) return galat(e, 422);
    }
    if (d.kec_id !== lama.kec_id || d.desa_id !== lama.desa_id) {
      const eWil = await periksaWilayah(d.kec_id, d.desa_id);
      if (eWil) return galat(eWil, 422);
    }

    // Pencacah yang sudah punya data lapangan tidak boleh berganti status (datanya akan tertinggal).
    if (lama.status_tugas === "PENDATAAN" && d.status_tugas !== "PENDATAAN") {
      for (const [tabel, nama] of [["sampel_lapangan", "sampel lapangan"], ["laporan_perjadin", "laporan perjadin"], ["updating_sls", "pembagian SLS"]] as const) {
        const { count, error } = await sb.from(tabel).select("tugas_id", { count: "exact", head: true }).eq("tugas_id", tugasId);
        if (error) throw new Error(error.message);
        if (count) return galat(`Status tidak bisa diganti: Pencacah ini sudah memiliki ${nama}.`, 409);
      }
    }

    // Hanya perubahan yang diperiksa, agar data lama yang melanggar masih bisa diperbaiki.
    const tim = await bacaTim(id);
    if (d.status_tugas !== lama.status_tugas && d.status_tugas !== "PENGAWASAN" && punyaPpl(tim, lama.user_id)) {
      return galat("Masih membina PPL. Pindahkan PPL-nya dulu sebelum mengganti status.", 409);
    }
    // AL.7 — "Terapkan juga ke semua <status>": hanya kolom yang diubah, hanya bila statusnya tetap.
    const diminta = Array.isArray(body.terapkan_semua) ? (body.terapkan_semua as unknown[]) : [];
    const bidang = d.status_tugas === lama.status_tugas ? BIDANG_SERENTAK.filter((f) => diminta.includes(f)) : [];
    let lain: { tugas_id: string; tgl_mulai_tugas: string; tgl_selesai_tugas: string; max_perjadin: number; st_id: string | null }[] = [];
    if (bidang.length) {
      lain = await ambilSemua<(typeof lain)[number]>((a, b) =>
        sb
          .from("penugasan_petugas")
          .select("tugas_id, tgl_mulai_tugas, tgl_selesai_tugas, max_perjadin, st_id")
          .eq("kegiatan_id", id)
          .eq("status_tugas", d.status_tugas)
          .neq("tugas_id", tugasId)
          .order("tugas_id")
          .range(a, b),
      );
    }
    const terbalik = lain.filter((o) => {
      const mulai = bidang.includes("tgl_mulai_tugas") ? d.tgl_mulai_tugas : String(o.tgl_mulai_tugas).slice(0, 10);
      const selesai = bidang.includes("tgl_selesai_tugas") ? d.tgl_selesai_tugas : String(o.tgl_selesai_tugas).slice(0, 10);
      return selesai < mulai;
    }).length;
    if (terbalik) return galat(`Tanggal selesai jadi sebelum tanggal mulai pada ${terbalik} penugasan lain. Ubah kedua tanggal.`, 409);
    const turun = [
      ...(d.max_perjadin < Number(lama.max_perjadin) ? [tugasId] : []),
      ...(bidang.includes("max_perjadin") ? lain.filter((o) => d.max_perjadin < o.max_perjadin).map((o) => o.tugas_id) : []),
    ];
    const lebih = await laporanMelebihi(turun, d.max_perjadin);
    if (lebih) return galat(`Maks. perjadin ${d.max_perjadin} di bawah jumlah laporan yang sudah dibuat pada ${lebih} penugasan.`, 409);

    if (d.pengawas_id) {
      if (d.pengawas_id !== lama.pengawas_id && !bisaJadiPml(tim, d.pengawas_id)) return galat(GALAT_PML, 409);
      if (!punyaBaris(tim, d.pengawas_id)) {
        const vp = isianPml(body.pengawas);
        if (!vp.ok) return galatPml(vp.errors);
        const { error: ePml } = await sb.from("penugasan_petugas").insert(barisPml(id, d.pengawas_id, vp.data));
        if (ePml?.code === "23505") return galat(GALAT_GANDA, 409);
        if (ePml) throw new Error(ePml.message);
      }
    }

    const { error } = await sb.from("penugasan_petugas").update(d).eq("tugas_id", tugasId).eq("kegiatan_id", id);
    if (error) throw new Error(error.message);
    const patch = Object.fromEntries(bidang.map((f) => [f, d[f]]));
    for (const bagian of potong(lain.map((o) => o.tugas_id), 100)) {
      const { error: eSerentak } = await sb.from("penugasan_petugas").update(patch).eq("kegiatan_id", id).in("tugas_id", bagian);
      if (eSerentak) throw new Error(eSerentak.message);
    }
    const adaSt = !!lama.st_id || lain.some((o) => o.st_id);
    catatAudit(req, { userId: s.userId, aksi: "PENUGASAN_UBAH", entitas: "penugasan_petugas", entitasId: null, kegiatanId: id, ringkasan: "Ubah penugasan", metadata: null });
    return NextResponse.json({
      ok: true,
      diterapkan: lain.length,
      peringatan: adaSt ? ["Ada surat tugas yang sudah dibuat; buat ulang agar sesuai perubahan."] : [],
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
  if (pengawasId === null) return galat("Pilih pengawas.", 422);
  if (!RE_UUID.test(pengawasId)) return galat("Pengawas tidak valid.", 422);

  try {
    const k = await getKegiatanHak(s.userId, id);
    if (!k) return galat("Kegiatan tidak ditemukan.", 404);
    const tolak = tolakTulis(k);
    if (tolak) return tolak;

    const sb = getSupabaseAdmin();
    const rows: { tugas_id: string; user_id: string; status_tugas: string; st_id: string | null }[] = [];
    for (const bagian of potong(daftar.data, 100)) {
      const { data, error } = await sb.from("penugasan_petugas").select("tugas_id, user_id, status_tugas, st_id").eq("kegiatan_id", id).in("tugas_id", bagian);
      if (error) throw new Error(error.message);
      rows.push(...((data ?? []) as typeof rows));
    }
    if (rows.length !== daftar.data.length) return galat("Sebagian penugasan tidak ditemukan. Muat ulang halaman.", 422);
    if (pengawasId) {
      if (rows.some((r) => r.user_id === pengawasId)) return galat("Pengawas tidak boleh sama dengan petugas yang dipilih.", 422);
      const e = await periksaPengawas(pengawasId);
      if (e) return galat(e, 422);
    }
    if (rows.some((r) => r.status_tugas !== "PENDATAAN")) return galat("Pengawas hanya bisa diatur untuk Pencacah.", 422);
    const tim = await bacaTim(id);
    if (!bisaJadiPml(tim, pengawasId)) return galat(GALAT_PML, 409);
    if (!punyaBaris(tim, pengawasId)) {
      const vp = isianPml(body.pengawas);
      if (!vp.ok) return galatPml(vp.errors);
      const { error } = await sb.from("penugasan_petugas").insert(barisPml(id, pengawasId, vp.data));
      if (error?.code === "23505") return galat(GALAT_GANDA, 409);
      if (error) throw new Error(error.message);
    }

    for (const bagian of potong(daftar.data, 100)) {
      const { error } = await sb.from("penugasan_petugas").update({ pengawas_id: pengawasId }).eq("kegiatan_id", id).in("tugas_id", bagian);
      if (error) throw new Error(error.message);
    }
    catatAudit(req, { userId: s.userId, aksi: "PENUGASAN_UBAH", entitas: "penugasan_petugas", entitasId: null, kegiatanId: id, ringkasan: `Ubah ${rows.length} penugasan`, metadata: null });
    return NextResponse.json({
      ok: true,
      diubah: rows.length,
      peringatan: rows.some((r) => r.st_id) ? ["Ada surat tugas yang sudah dibuat; buat ulang agar sesuai perubahan."] : [],
    });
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
      .select("tugas_id, st_id, user_id, status_tugas")
      .eq("tugas_id", tugasId)
      .eq("kegiatan_id", id)
      .maybeSingle();
    if (eBaca) throw new Error(eBaca.message);
    if (!t) return galat("Penugasan tidak ditemukan.", 404);
    if (t.st_id) return galat("Penugasan sudah tercantum di surat tugas dan tidak dapat dihapus.", 409);

    const tim = await bacaTim(id);
    if (t.status_tugas === "PENGAWASAN" && punyaPpl(tim, t.user_id) && !tim.some((r) => r.user_id === t.user_id && r.tugas_id !== tugasId && r.status_tugas === "PENGAWASAN")) {
      return galat("Masih membina PPL. Pindahkan PPL-nya ke PML lain dulu.", 409);
    }

    const hitung = async (tabel: "sampel_lapangan" | "laporan_perjadin") => {
      const { count, error } = await sb.from(tabel).select("tugas_id", { count: "exact", head: true }).eq("tugas_id", tugasId);
      if (error) throw new Error(error.message);
      return count ?? 0;
    };
    if ((await hitung("sampel_lapangan")) > 0) return galat("Penugasan sudah memiliki sampel lapangan dan tidak dapat dihapus.", 409);
    if ((await hitung("laporan_perjadin")) > 0) return galat("Penugasan sudah memiliki laporan perjadin dan tidak dapat dihapus.", 409);

    const { error } = await sb.from("penugasan_petugas").delete().eq("tugas_id", tugasId).eq("kegiatan_id", id);
    if (error) throw new Error(error.message);
    catatAudit(req, { userId: s.userId, aksi: "PENUGASAN_HAPUS", entitas: "penugasan_petugas", entitasId: tugasId, kegiatanId: id, ringkasan: "Hapus penugasan", metadata: null });
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("[penugasan DELETE]", e);
    return galat("Gagal menghapus penugasan.", 500);
  }
}
