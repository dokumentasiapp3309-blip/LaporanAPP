import { NextRequest, NextResponse } from "next/server";
import { getKegiatanHak, requireSession } from "@/lib/auth";
import { catatAudit } from "@/lib/audit";
import { tautanBerkas } from "@/lib/berkas";
import { daftarContoh, DOK_UMUM_MAKS_KETERANGAN, DOK_UMUM_MAKS_PER_ORANG, rapikanTeks } from "@/lib/dokumentasi-umum";
import { ensureSubfolder, pastikanSubfolder, pesanGalatDrive, trashDriveFile, uploadFileToDrive } from "@/lib/drive";
import { kirimFoto } from "@/lib/foto-respons";
import { periksaFileFoto } from "@/lib/sampel-foto";
import { getSupabaseAdmin } from "@/lib/supabase";
import { idPengguna } from "@/lib/supabase-util";
import { isiBerkasCocok, PESAN_ISI_TIDAK_COCOK, RE_UUID, bersihkanNamaFile, ekstensiFile, mimeDariEkstensi } from "@/lib/validators";

/**
 * Backlog 21 — Dokumentasi umum (foto tanpa sampel), kegiatan Lapangan.
 * GET    ?batas=12         -> { items[] (terbaru, sebanyak batas), total, kategori[], bisa_unggah, jumlah_saya, maks }
 * GET    ?lihat=id         -> isi gambar (&ukuran=kecil -> thumbnail)
 * POST   multipart {file, kategori_id, keterangan} -> 201 { ok, dok_umum_id }
 * DELETE ?dok_umum_id=     -> { ok, driveDihapus }
 *
 * Lihat: pengelola & Viewer semua; Pengawas miliknya + binaan; lainnya miliknya.
 * Unggah: peserta/pengelola (bukan Viewer). Hapus: pemilik atau pengelola. ARSIP: hanya-lihat.
 */

type Ctx = { params: Promise<{ id: string }> };
const PERAN_PENGELOLA = ["Admin", "Ketua Tim", "Pembuat", "Operator"];
const galat = (error: string, status: number) => NextResponse.json({ ok: false, error }, { status });

async function ambilSesi(): Promise<string | NextResponse> {
  try {
    return idPengguna(await requireSession()) ?? galat("Sesi tidak valid.", 401);
  } catch (e) {
    if (e instanceof Error && e.message === "MUST_CHANGE_PASSWORD") return galat("Anda harus mengganti password terlebih dahulu.", 403);
    return galat("Sesi berakhir. Silakan login ulang.", 401);
  }
}

async function ambilKonteks(userId: string, id: string) {
  if (!RE_UUID.test(id)) return galat("Kegiatan tidak ditemukan.", 404);
  const sb = getSupabaseAdmin();
  const [k, tugas] = await Promise.all([
    getKegiatanHak(userId, id),
    sb.from("penugasan_petugas").select("user_id, pengawas_id").eq("kegiatan_id", id).or(`user_id.eq.${userId},pengawas_id.eq.${userId}`),
  ]);
  if (!k) return galat("Kegiatan tidak ditemukan.", 404);
  if (k.kegiatan.tipe_kegiatan !== "LAPANGAN") return galat("Dokumentasi umum hanya untuk kegiatan Lapangan.", 409);
  if (tugas.error) throw new Error(tugas.error.message);

  const baris = tugas.data ?? [];
  const pengelola = k.isAdmin || k.hak.peranSaya.some((p) => PERAN_PENGELOLA.includes(p));
  const arsip = k.kegiatan.status_kegiatan === "ARSIP";
  return {
    sb,
    k,
    arsip,
    lihatSemua: pengelola || k.isViewer,
    bolehDilihat: new Set([userId, ...baris.filter((t) => t.pengawas_id === userId).map((t) => String(t.user_id))]),
    bisaUnggah: !arsip && !k.isViewer && (pengelola || baris.length > 0),
    hapusSemua: !arsip && pengelola && !!k.hak.bisaUbah,
  };
}

interface Baris {
  dok_umum_id: string;
  user_id: string;
  kategori_id: string;
  keterangan: string;
  drive_file_id: string;
  created_at: string;
  users: { nama_lengkap: string } | null;
  kategori_dokumentasi: { nama: string } | null;
}

export async function GET(req: NextRequest, ctx: Ctx) {
  const userId = await ambilSesi();
  if (typeof userId !== "string") return userId;
  const { id } = await ctx.params;
  try {
    const c = await ambilKonteks(userId, id);
    if (c instanceof NextResponse) return c;

    const lihat = req.nextUrl.searchParams.get("lihat");
    if (lihat) {
      if (!RE_UUID.test(lihat)) return galat("Foto tidak ditemukan.", 404);
      const { data: f, error } = await c.sb.from("dokumentasi_umum").select("user_id, drive_file_id").eq("dok_umum_id", lihat).eq("kegiatan_id", id).maybeSingle();
      if (error) throw new Error(error.message);
      if (!f || (!c.lihatSemua && !c.bolehDilihat.has(String(f.user_id)))) return galat("Foto tidak ditemukan.", 404);
      return await kirimFoto(String(f.drive_file_id), req.nextUrl.searchParams.get("ukuran") === "kecil");
    }

    // 1000 = batas baris Supabase per permintaan.
    const batas = Math.min(1000, Math.max(1, parseInt(req.nextUrl.searchParams.get("batas") ?? "12", 10) || 12));
    let q = c.sb
      .from("dokumentasi_umum")
      .select("dok_umum_id, user_id, kategori_id, keterangan, drive_file_id, created_at, users(nama_lengkap), kategori_dokumentasi(nama)", { count: "exact" })
      .eq("kegiatan_id", id);
    if (!c.lihatSemua) q = q.in("user_id", [...c.bolehDilihat]);
    const [daftar, kat, milik] = await Promise.all([
      q.order("created_at", { ascending: false }).order("dok_umum_id").range(0, batas - 1),
      c.sb.from("kategori_dokumentasi").select("kategori_id, nama, contoh_isian").eq("is_aktif", true).order("urutan").order("nama"),
      c.sb.from("dokumentasi_umum").select("dok_umum_id", { count: "exact", head: true }).eq("kegiatan_id", id).eq("user_id", userId),
    ]);
    const gagal = daftar.error ?? kat.error ?? milik.error;
    if (gagal) throw new Error(gagal.message);
    const semua = (daftar.data ?? []) as unknown as Baris[];

    return NextResponse.json({
      ok: true,
      items: semua.map((f) => ({
        dok_umum_id: f.dok_umum_id,
        user_id: f.user_id,
        nama: f.users?.nama_lengkap ?? "",
        kategori_id: f.kategori_id,
        kategori: f.kategori_dokumentasi?.nama ?? "",
        keterangan: f.keterangan,
        created_at: f.created_at,
        url: tautanBerkas(userId, f.drive_file_id),
        thumb_url: `/api/kegiatan/${id}/dokumentasi-umum?lihat=${f.dok_umum_id}&ukuran=kecil`,
        bisa_hapus: c.hapusSemua || (!c.arsip && !c.k.isViewer && f.user_id === userId),
      })),
      kategori: (kat.data ?? []).map((k) => ({ kategori_id: k.kategori_id, nama: k.nama, contoh: daftarContoh(k.contoh_isian) })),
      bisa_unggah: c.bisaUnggah,
      jumlah_saya: milik.count ?? 0,
      total: daftar.count ?? semua.length,
      maks: DOK_UMUM_MAKS_PER_ORANG,
    });
  } catch (e) {
    console.error("[dokumentasi umum GET]", e);
    return galat("Gagal memuat dokumentasi.", 500);
  }
}

export async function POST(req: NextRequest, ctx: Ctx) {
  const userId = await ambilSesi();
  if (typeof userId !== "string") return userId;
  const { id } = await ctx.params;

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return galat("Permintaan upload tidak valid (harus multipart/form-data).", 400);
  }
  const berkas = form.get("file");
  if (!(berkas instanceof File)) return galat("Foto belum dipilih.", 422);
  const kategoriId = String(form.get("kategori_id") ?? "");
  const keterangan = rapikanTeks(form.get("keterangan"));
  if (!RE_UUID.test(kategoriId)) return galat("Kategori belum dipilih.", 422);
  if (!keterangan) return galat("Keterangan foto wajib diisi.", 422);
  if (keterangan.length > DOK_UMUM_MAKS_KETERANGAN) return galat(`Keterangan maksimal ${DOK_UMUM_MAKS_KETERANGAN} karakter.`, 422);

  try {
    const c = await ambilKonteks(userId, id);
    if (c instanceof NextResponse) return c;
    if (!c.bisaUnggah) return galat(c.arsip ? "Kegiatan sudah diarsipkan (hanya-lihat)." : "Anda tidak berhak mengunggah dokumentasi.", c.arsip ? 409 : 403);

    const namaAsli = bersihkanNamaFile(berkas.name);
    const pesanFile = periksaFileFoto(namaAsli, berkas.size);
    if (pesanFile) return galat(pesanFile, 422);
  if (!(await isiBerkasCocok(berkas, namaAsli))) return galat(PESAN_ISI_TIDAK_COCOK, 422);

    const [kat, jml] = await Promise.all([
      c.sb.from("kategori_dokumentasi").select("is_aktif").eq("kategori_id", kategoriId).maybeSingle(),
      c.sb.from("dokumentasi_umum").select("dok_umum_id", { count: "exact", head: true }).eq("kegiatan_id", id).eq("user_id", userId),
    ]);
    if (kat.error) throw new Error(kat.error.message);
    if (jml.error) throw new Error(jml.error.message);
    if (!kat.data?.is_aktif) return galat("Kategori tidak tersedia. Muat ulang halaman.", 409);
    if ((jml.count ?? 0) >= DOK_UMUM_MAKS_PER_ORANG) return galat(`Batas ${DOK_UMUM_MAKS_PER_ORANG} foto per orang sudah tercapai.`, 409);

    const ext = ekstensiFile(namaAsli);
    const mime = mimeDariEkstensi(ext);
    let fileId: string;
    try {
      const kg = c.k.kegiatan;
      const folderLama = (kg.folder_drive_id as string | null) ?? null;
      const peta = await pastikanSubfolder(
        {
          tahunAnggaran: Number(kg.tahun_anggaran),
          kodeKegiatan: String(kg.kode_kegiatan ?? ""),
          namaKegiatan: String(kg.nama_kegiatan ?? ""),
          kegiatanFolderId: folderLama ?? undefined,
        },
        "lapangan"
      );
      if (peta.kegiatanFolderId !== folderLama) {
        const { error } = await c.sb.from("kegiatan").update({ folder_drive_id: peta.kegiatanFolderId }).eq("kegiatan_id", id);
        if (error) console.error("[dokumentasi umum POST] simpan folder_drive_id:", error.message);
      }
      const hasil = await uploadFileToDrive({
        buffer: Buffer.from(await berkas.arrayBuffer()),
        fileName: bersihkanNamaFile(`dok-${Date.now()}.${ext}`, "foto.jpg"),
        mimeType: mime,
        folderId: await ensureSubfolder(peta.subfolderId, "Dokumentasi Umum"),
      });
      fileId = hasil.fileId;
    } catch (e) {
      console.error("[dokumentasi umum POST] Drive:", e);
      return galat(pesanGalatDrive(e, "Gagal mengunggah ke Google Drive. Coba lagi beberapa saat."), 502);
    }

    const { data, error } = await c.sb
      .from("dokumentasi_umum")
      .insert({ kegiatan_id: id, user_id: userId, kategori_id: kategoriId, keterangan, drive_file_id: fileId, mime_type: mime })
      .select("dok_umum_id")
      .single();
    if (error || !data) {
      console.error("[dokumentasi umum POST] insert:", error?.message);
      await trashDriveFile(fileId).catch((e) => console.error("[dokumentasi umum POST] bersihkan Drive:", e));
      return galat("Foto terunggah tetapi gagal dicatat. Silakan coba lagi.", 500);
    }
    return NextResponse.json({ ok: true, dok_umum_id: data.dok_umum_id }, { status: 201 });
  } catch (e) {
    console.error("[dokumentasi umum POST]", e);
    return galat("Terjadi kesalahan saat mengunggah foto.", 500);
  }
}

export async function DELETE(req: NextRequest, ctx: Ctx) {
  const userId = await ambilSesi();
  if (typeof userId !== "string") return userId;
  const { id } = await ctx.params;
  const dokId = req.nextUrl.searchParams.get("dok_umum_id") ?? "";
  if (!RE_UUID.test(dokId)) return galat("Foto tidak ditemukan.", 404);

  try {
    const c = await ambilKonteks(userId, id);
    if (c instanceof NextResponse) return c;
    const { data: f, error } = await c.sb.from("dokumentasi_umum").select("user_id, keterangan, drive_file_id").eq("dok_umum_id", dokId).eq("kegiatan_id", id).maybeSingle();
    if (error) throw new Error(error.message);
    if (!f || (!c.lihatSemua && !c.bolehDilihat.has(String(f.user_id)))) return galat("Foto tidak ditemukan.", 404);
    if (c.arsip) return galat("Kegiatan sudah diarsipkan (hanya-lihat).", 409);
    const milik = f.user_id === userId && !c.k.isViewer;
    if (!milik && !c.hapusSemua) return galat("Anda tidak berhak menghapus foto ini.", 403);

    const { error: e2 } = await c.sb.from("dokumentasi_umum").delete().eq("dok_umum_id", dokId);
    if (e2) throw new Error(e2.message);
    let driveDihapus = true;
    try {
      await trashDriveFile(String(f.drive_file_id));
    } catch (e) {
      driveDihapus = false;
      console.error("[dokumentasi umum DELETE] Drive:", e);
    }
    // Hanya penghapusan foto orang lain yang dicatat (unggah/hapus sendiri tidak, sama dengan foto lain).
    if (!milik) catatAudit(req, { userId, aksi: "DOKUMENTASI_HAPUS", entitas: "dokumentasi_umum", entitasId: dokId, kegiatanId: id, ringkasan: `Hapus dokumentasi: ${f.keterangan}`, metadata: null });
    return NextResponse.json({ ok: true, driveDihapus });
  } catch (e) {
    console.error("[dokumentasi umum DELETE]", e);
    return galat("Terjadi kesalahan saat menghapus foto.", 500);
  }
}
