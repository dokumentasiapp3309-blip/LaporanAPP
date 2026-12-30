import { NextRequest, NextResponse } from "next/server";
import { getKegiatanHak, requireSession } from "@/lib/auth";
import { getSupabaseAdmin } from "@/lib/supabase";
import { ambilSemua, idPengguna, potong } from "@/lib/supabase-util";
import { RE_UUID, tanggalValid } from "@/lib/validators";
import { catatAudit } from "@/lib/audit";
import { galat } from "@/lib/galat";

/**
 * 11.2a — Sesi pertemuan (kelas pelatihan, rapat evaluasi), kegiatan LAPANGAN.
 *  GET ?kategori=  POST { kategori, ..., kelas: "A, B" }  PUT { sesi_id, ... }  DELETE ?sesi_id=
 *  11.2b: GET ?peserta=1&kategori=   PATCH { sesi_id, tambah[], keluar[] } (hanya perubahan; RPC p8-24, satu transaksi)
 * Tanpa baris sesi, atau sesi tunggal yang kosong = mengikuti kegiatan.
 */

type Ctx = { params: Promise<{ id: string }> };
const KOLOM = "sesi_id, jenis_pertemuan_id, kategori, gelombang, kelas, lokasi, tgl_mulai, tgl_selesai";
const teks = (v: unknown, maks: number) => (typeof v === "string" ? v.trim().slice(0, maks) : "");

/** `baca`: pengelola (bukan Viewer) tetap boleh membaca sesi kegiatan ARSIP (357). */
async function akses(ctx: Ctx, baca = false) {
  const { id } = await ctx.params;
  let userId: string | null;
  try {
    userId = idPengguna(await requireSession());
  } catch {
    return galat("Sesi tidak valid. Silakan masuk lagi.", 401);
  }
  if (!userId) return galat("Sesi tidak valid. Silakan masuk lagi.", 401);
  const k = RE_UUID.test(id) ? await getKegiatanHak(userId, id) : null;
  if (!k) return galat("Kegiatan tidak ditemukan.", 404);
  const bacaArsip = baca && k.kegiatan.status_kegiatan === "ARSIP" &&
    (k.isAdmin || k.hak.peranSaya.some((p) => ["Ketua Tim", "Pembuat", "Operator"].includes(p)));
  if (!k.hak.bisaUbah && !bacaArsip) return galat("Anda tidak berhak mengelola sesi kegiatan ini.", 403);
  if (k.kegiatan.tipe_kegiatan !== "LAPANGAN") return galat("Sesi hanya untuk kegiatan Lapangan.", 409);
  return { id, kg: k.kegiatan, userId };
}

async function daftarSesi(kegiatanId: string, kategori: string) {
  const { data, error } = await getSupabaseAdmin()
    .from("sesi").select(KOLOM).eq("kegiatan_id", kegiatanId).eq("kategori", kategori)
    .order("created_at").order("sesi_id");
  if (error) throw error;
  return data ?? [];
}

/** Petugas = yang punya penugasan aktif di kegiatan ini. */
async function idPetugas(kegiatanId: string) {
  const rows = await ambilSemua<{ user_id: string; status_tugas: string }>((x, y) =>
    getSupabaseAdmin().from("penugasan_petugas").select("user_id, status_tugas")
      .eq("kegiatan_id", kegiatanId).order("tugas_id").range(x, y));
  return new Map(rows.map((r) => [r.user_id, r.status_tugas]));
}

async function bacaPeserta(kegiatanId: string, kategori: string) {
  const sb = getSupabaseAdmin();
  const [tugas, rows] = await Promise.all([
    idPetugas(kegiatanId),
    ambilSemua<{ sesi_id: string; user_id: string }>((x, y) =>
      sb.from("sesi_peserta").select("sesi_id, user_id").eq("kegiatan_id", kegiatanId).eq("kategori", kategori)
        .order("sesi_id").order("user_id").range(x, y)),
  ]);
  const hasil = await Promise.all(potong([...tugas.keys()], 100).map(async (bagian) => {
    const { data, error } = await sb.from("users").select("user_id, nama_lengkap, status_pegawai").in("user_id", bagian);
    if (error) throw error;
    return data ?? [];
  }));
  const petugas = hasil.flat().map((u) => ({ user_id: String(u.user_id), nama: String(u.nama_lengkap), peran: tugas.get(u.user_id)!, pegawai: String(u.status_pegawai) }));
  petugas.sort((x, y) => x.nama.localeCompare(y.nama, "id"));
  return { petugas, peserta: rows.filter((r) => tugas.has(r.user_id)) };
}

export async function PATCH(req: NextRequest, ctx: Ctx) {
  try {
    const a = await akses(ctx);
    if (a instanceof NextResponse) return a;
    if (a.kg.status_kegiatan === "ARSIP") return galat("Kegiatan sudah diarsipkan (hanya-lihat).", 409);
    const b = ((await req.json().catch(() => null)) ?? {}) as Record<string, unknown>;
    const sesiId = teks(b.sesi_id, 36);
    if (!RE_UUID.test(sesiId)) return galat("Sesi tidak ditemukan.", 404);
    // Layar lama (mengirim daftar penuh) harus dimuat ulang dulu.
    if (!Array.isArray(b.tambah) || !Array.isArray(b.keluar)) return galat("Muat ulang halaman lalu coba lagi.", 409);
    const tambah = Array.from(new Set(b.tambah.map(String)));
    const keluar = Array.from(new Set(b.keluar.map(String)));
    if ([...tambah, ...keluar].some((u) => !RE_UUID.test(u))) return galat("Peserta tidak valid.");

    const tugas = await idPetugas(a.id);
    if (tambah.some((u) => !tugas.has(u))) return galat("Ada peserta yang bukan petugas kegiatan ini. Muat ulang halaman.", 409);

    const sb = getSupabaseAdmin();
    const { data: sesi, error: e0 } = await sb.from("sesi").select("sesi_id").eq("sesi_id", sesiId).eq("kegiatan_id", a.id).maybeSingle();
    if (e0) throw e0;
    if (!sesi) return galat("Sesi tidak ditemukan.", 404);

    const { error } = await sb.rpc("ubah_peserta_sesi", { p_sesi: sesiId, p_tambah: tambah, p_keluar: keluar });
    if (error) throw error;
    catatAudit(req, { userId: a.userId, aksi: "SESI_PESERTA", entitas: "sesi", entitasId: sesiId, kegiatanId: a.id, ringkasan: `Ubah peserta sesi (+${tambah.length}, -${keluar.length})`, metadata: null });
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("sesi peserta", e);
    return galat("Gagal menyimpan peserta.", 500);
  }
}

export async function GET(req: NextRequest, ctx: Ctx) {
  try {
    const a = await akses(ctx, true);
    if (a instanceof NextResponse) return a;
    const kategori = req.nextUrl.searchParams.get("kategori") === "EVALUASI" ? "EVALUASI" : "PELATIHAN";
    if (kategori === "PELATIHAN" && !a.kg.ada_pelatihan) return NextResponse.json({ ok: true, aktif: false });
    if (req.nextUrl.searchParams.has("peserta"))
      return NextResponse.json({ ok: true, ...(await bacaPeserta(a.id, kategori)) });
    const sb = getSupabaseAdmin();
    // Pilihan dropdown lokasi: lokasi kegiatan + semua sesi (pelatihan & evaluasi), ejaan apa adanya.
    const [{ data: jenis, error }, { data: semua, error: e2 }, items] = await Promise.all([
      sb.from("jenis_pertemuan").select("jenis_pertemuan_id, nama, is_aktif").eq("kategori", kategori).order("created_at"),
      sb.from("sesi").select("lokasi").eq("kegiatan_id", a.id).order("created_at"),
      daftarSesi(a.id, kategori),
    ]);
    if (error) throw error;
    if (e2) throw e2;
    const daftar_lokasi = Array.from(new Set([a.kg.lokasi_pelatihan, ...(semua ?? []).map((x) => x.lokasi)].filter(Boolean)));
    return NextResponse.json({
      ok: true,
      daftar_lokasi,
      aktif: true,
      items,
      jenis,
      kegiatan: { tgl_mulai: a.kg.tgl_mulai, tgl_selesai: a.kg.tgl_selesai, lokasi: a.kg.lokasi_pelatihan },
    });
  } catch (e) {
    console.error("sesi GET", e);
    return galat("Gagal memuat sesi.", 500);
  }
}

async function simpan(req: NextRequest, ctx: Ctx, ubah: boolean) {
  try {
    const a = await akses(ctx);
    if (a instanceof NextResponse) return a;
    if (a.kg.status_kegiatan === "ARSIP") return galat("Kegiatan sudah diarsipkan (hanya-lihat).", 409);

    const b = ((await req.json().catch(() => null)) ?? {}) as Record<string, unknown>;
    const kategori = b.kategori === "EVALUASI" ? "EVALUASI" : "PELATIHAN";
    if (kategori === "PELATIHAN" && !a.kg.ada_pelatihan) return galat("Kegiatan ini tanpa pelatihan.", 409);
    const sesiId = teks(b.sesi_id, 36);
    const jenisId = teks(b.jenis_pertemuan_id, 36);
    if (!RE_UUID.test(jenisId)) return galat("Pilih jenis pertemuan.");
    const mulai = teks(b.tgl_mulai, 10) || null;
    const selesai = teks(b.tgl_selesai, 10) || mulai;
    if ((mulai && !tanggalValid(mulai)) || (selesai && (!tanggalValid(selesai) || !mulai || selesai < mulai)))
      return galat("Tanggal tidak sah.");
    const lokasi = teks(b.lokasi, 200);
    const kelas = Array.from(new Set(String(b.kelas ?? "").split(",").map((x) => teks(x, 30)).filter(Boolean)));
    if (kelas.length > (ubah ? 1 : 26)) return galat(ubah ? "Satu sesi hanya satu kelas." : "Maksimal 26 kelas sekali buat.");
    if (!kelas.length) kelas.push("");

    const ada = await daftarSesi(a.id, kategori);
    if (ubah && !ada.some((s) => s.sesi_id === sesiId)) return galat("Sesi tidak ditemukan.", 404);
    const { data: jenis, error: ej } = await getSupabaseAdmin()
      .from("jenis_pertemuan").select("kategori, is_aktif").eq("jenis_pertemuan_id", jenisId).maybeSingle();
    if (ej) throw ej;
    if (!jenis || jenis.kategori !== kategori) return galat("Jenis pertemuan tidak sesuai. Muat ulang halaman.");
    // Jenis nonaktif hanya boleh dipertahankan pada sesi yang sudah memakainya.
    const tetap = ubah && ada.some((s) => s.sesi_id === sesiId && s.jenis_pertemuan_id === jenisId);
    if (!jenis.is_aktif && !tetap) return galat("Jenis pertemuan sudah nonaktif. Pilih yang lain.");
    const lain = ada.filter((s) => !ubah || s.sesi_id !== sesiId);
    const wajib = kategori === "EVALUASI" || lain.length + kelas.length > 1;
    if (wajib && (!mulai || !lokasi)) return galat("Tanggal dan lokasi wajib diisi.");
    if (wajib && lain.some((s) => !s.tgl_mulai || !s.lokasi))
      return galat("Isi dulu tanggal dan lokasi pada sesi yang masih mengikuti kegiatan.", 409);

    const isi = { jenis_pertemuan_id: jenisId, gelombang: teks(b.gelombang, 30), lokasi, tgl_mulai: mulai, tgl_selesai: selesai };
    const sb = getSupabaseAdmin();
    const kini = Date.now();
    const { data: tersimpan, error } = ubah
      ? await sb.from("sesi").update({ ...isi, kelas: kelas[0], updated_at: new Date(kini).toISOString() })
          .eq("sesi_id", sesiId).eq("kegiatan_id", a.id).select("sesi_id")
      : // created_at berurutan supaya urutan kelas tetap (sesi pertama = paling awal).
        await sb.from("sesi").insert(kelas.map((x, i) => ({
          ...isi, kelas: x, kategori, kegiatan_id: a.id, created_at: new Date(kini + i).toISOString(),
        }))).select("sesi_id");
    if (error?.code === "23505") return galat("Gelombang + lokasi + kelas itu sudah ada.", 409);
    if (error) throw error;
    catatAudit(req, { userId: a.userId, aksi: "SESI_SIMPAN", entitas: "sesi", entitasId: String(tersimpan?.[0]?.sesi_id ?? sesiId), kegiatanId: a.id, ringkasan: `${ubah ? "Ubah sesi" : "Tambah sesi"}: ${[isi.gelombang && `Gel ${isi.gelombang}`, kelas.filter(Boolean).join("/"), lokasi].filter(Boolean).join(" ")}`, metadata: null });
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("sesi simpan", e);
    return galat("Gagal menyimpan sesi.", 500);
  }
}

export const POST = (req: NextRequest, ctx: Ctx) => simpan(req, ctx, false);
export const PUT = (req: NextRequest, ctx: Ctx) => simpan(req, ctx, true);

export async function DELETE(req: NextRequest, ctx: Ctx) {
  try {
    const a = await akses(ctx);
    if (a instanceof NextResponse) return a;
    if (a.kg.status_kegiatan === "ARSIP") return galat("Kegiatan sudah diarsipkan (hanya-lihat).", 409);
    const sesiId = req.nextUrl.searchParams.get("sesi_id") ?? "";
    if (!RE_UUID.test(sesiId)) return galat("Sesi tidak ditemukan.", 404);
    const sb = getSupabaseAdmin();

    // Dokumen tahap 1 tanpa sesi_id milik sesi pertama.
    const pelatihan = await daftarSesi(a.id, "PELATIHAN");
    if (pelatihan.length > 1 && pelatihan[0].sesi_id === sesiId) {
      const { count, error } = await sb
        .from("dokumen_kegiatan")
        .select("jenis_id, master_jenis_upload!inner(tahap)", { count: "exact", head: true })
        .eq("kegiatan_id", a.id).is("sesi_id", null).eq("master_jenis_upload.tahap", 1);
      if (error) throw error;
      if (count) return galat("Sesi pertama sudah punya dokumen, tidak bisa dihapus.", 409);
    }
    const { error } = await sb.from("sesi").delete().eq("sesi_id", sesiId).eq("kegiatan_id", a.id);
    if (error?.code === "23503") return galat("Sesi sudah punya dokumen, tidak bisa dihapus.", 409);
    if (error) throw error;
    catatAudit(req, { userId: a.userId, aksi: "SESI_HAPUS", entitas: "sesi", entitasId: sesiId, kegiatanId: a.id, ringkasan: "Hapus sesi", metadata: null });
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("sesi DELETE", e);
    return galat("Gagal menghapus sesi.", 500);
  }
}
