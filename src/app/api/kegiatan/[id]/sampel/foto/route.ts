import { Readable } from "node:stream";
import { NextRequest, NextResponse } from "next/server";
import { getKegiatanHak, requireSession } from "@/lib/auth";
import { ensureDriveFolderTree, getDriveClient, getGoogleAuth, trashDriveFile, uploadFileToDrive } from "@/lib/drive";
import { getSupabaseAdmin } from "@/lib/supabase";
import { idPengguna } from "@/lib/supabase-util";
import {
  FOTO_MAKS_PER_SAMPEL,
  namaFileFoto,
  periksaFileFoto,
  periksaHapusFoto,
  periksaUnggahFoto,
} from "@/lib/sampel-foto";
import { bolehUbahSampel } from "@/lib/sampel-status";
import { RE_UUID, bersihkanNamaFile, ekstensiFile, mimeDariEkstensi } from "@/lib/validators";

/**
 * P5.2 — Foto sampel (tabel sampel_foto). File di Google Drive pada sub-folder "3 - Lapangan" kegiatan
 * (pola sama dengan dokumen P3.2); baris metadata di Supabase. Foto dikompres di browser (lib/foto-client.ts).
 *
 * GET    ?sampel_id=            -> { items[{foto_id, drive_url, thumb_url, uploaded_at}], maks, bisa_ubah, wajib_foto }
 * GET    ?sampel_id=&lihat=foto_id -> isi gambar (lewat API agar tidak kena 429 Google)
 *        &ukuran=kecil -> thumbnail ~400px (diambil server dari Drive; gagal -> foto penuh)
 * POST   multipart {file, sampel_id} -> 201 { ok, item, jumlah }
 * DELETE ?foto_id=              -> { ok, driveDihapus, jumlah }
 *
 * Lihat: pengelola (Admin/Ketua Tim/Pembuat/Operator), Petugas pemilik sampel, Pengawas binaan.
 * Ubah (unggah/hapus): `bolehUbahSampel` (pengelola bisaUbah atau Petugas pemilik); kegiatan ARSIP -> hanya-lihat.
 * Tanpa `export const dynamic` / segment config (lihat ROADMAP Bagian 10, cacheComponents).
 */

type Ctx = { params: Promise<{ id: string }> };
const PERAN_PENGELOLA = ["Admin", "Ketua Tim", "Pembuat", "Operator"];
const galat = (error: string, status: number) => NextResponse.json({ ok: false, error }, { status });

interface BarisSampel {
  sampel_id: string;
  tugas_id: string | null;
  jenis_sampel: string;
  status_sampel: string;
  menggantikan_sampel_id: string | null;
  nks: string | null;
  no_urut_ruta: string | null;
}
const KOLOM = "sampel_id, tugas_id, jenis_sampel, status_sampel, menggantikan_sampel_id, nks, no_urut_ruta";

async function ambilSesi(): Promise<{ userId: string } | { res: NextResponse }> {
  try {
    const u = idPengguna(await requireSession());
    if (!u) return { res: galat("Sesi tidak valid.", 401) };
    return { userId: u };
  } catch (e) {
    if (e instanceof Error && e.message === "MUST_CHANGE_PASSWORD") return { res: galat("Anda harus mengganti password terlebih dahulu.", 403) };
    return { res: galat("Sesi berakhir. Silakan login ulang.", 401) };
  }
}

type HasilHak = NonNullable<Awaited<ReturnType<typeof getKegiatanHak>>>;
interface KonteksOk {
  sb: ReturnType<typeof getSupabaseAdmin>;
  k: HasilHak;
  id: string;
  sampel: BarisSampel;
  arsip: boolean;
  bisaUbah: boolean;
  wajibFoto: boolean;
}

/** Hak kegiatan + sampel + hak lihat/ubah. Tidak berhak lihat -> 404 (keberadaan tidak dibocorkan). */
async function ambilKonteks(userId: string, id: string, sampelId: string): Promise<{ res: NextResponse } | KonteksOk> {
  if (!RE_UUID.test(id) || !RE_UUID.test(sampelId)) return { res: galat("Sampel tidak ditemukan.", 404) };
  const k = await getKegiatanHak(userId, id);
  if (!k) return { res: galat("Kegiatan tidak ditemukan.", 404) };
  if (k.kegiatan.tipe_kegiatan !== "LAPANGAN") return { res: galat("Foto sampel hanya untuk kegiatan Lapangan.", 409) };

  const sb = getSupabaseAdmin();
  const { data, error } = await sb.from("sampel_lapangan").select(KOLOM).eq("sampel_id", sampelId).eq("kegiatan_id", id).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return { res: galat("Sampel tidak ditemukan.", 404) };
  const sampel = data as BarisSampel;

  let milik = false;
  let binaan = false;
  if (sampel.tugas_id) {
    const { data: t, error: e2 } = await sb.from("penugasan_petugas").select("user_id, pengawas_id").eq("tugas_id", sampel.tugas_id).maybeSingle();
    if (e2) throw new Error(e2.message);
    milik = t?.user_id === userId;
    binaan = t?.pengawas_id === userId;
  }
  const lihatSemua = k.isAdmin || k.isViewer || k.hak.peranSaya.some((p) => PERAN_PENGELOLA.includes(p));
  if (!lihatSemua && !milik && !binaan) return { res: galat("Sampel tidak ditemukan.", 404) };

  const arsip = k.kegiatan.status_kegiatan === "ARSIP";
  const bisaUbah = bolehUbahSampel({
    arsip,
    pengelola: !!k.hak.bisaUbah,
    tugasSaya: new Set<string>(milik && sampel.tugas_id ? [sampel.tugas_id] : []),
    tugasIdSampel: sampel.tugas_id,
  });
  return { sb, k, id, sampel, arsip, bisaUbah, wajibFoto: !!k.kegiatan.wajib_foto_sampel };
}

function tolakBilaTidakBisaUbah(arsip: boolean, bisaUbah: boolean): NextResponse | null {
  if (bisaUbah) return null;
  if (arsip) return galat("Kegiatan sudah diarsipkan (hanya-lihat). Foto tidak dapat diubah.", 409);
  return galat("Anda tidak berhak mengubah foto sampel ini.", 403);
}

interface FotoRow {
  foto_id: string;
  drive_file_id: string | null;
  drive_url: string | null;
  uploaded_at: string | null;
}
const urlLihat = (kegiatanId: string, sampelId: string, fotoId: string) => `/api/kegiatan/${kegiatanId}/sampel/foto?sampel_id=${sampelId}&lihat=${fotoId}`;
const bentukFoto = (f: FotoRow, kegiatanId: string, sampelId: string) => ({
  foto_id: f.foto_id,
  drive_url: f.drive_url,
  thumb_url: f.drive_file_id ? urlLihat(kegiatanId, sampelId, f.foto_id) : null,
  uploaded_at: f.uploaded_at,
});

/** 16.5: thumbnail Drive diambil di server (browser tidak menyentuh Google). null = pakai foto penuh. */
async function thumbKecil(fileId: string): Promise<Response | null> {
  try {
    const meta = await getDriveClient().files.get({ fileId, fields: "thumbnailLink", supportsAllDrives: true });
    const tautan = meta.data.thumbnailLink;
    if (!tautan) return null;
    const { token } = await getGoogleAuth().getAccessToken();
    const res = await fetch(tautan.replace(/=s\d+$/, "=s400"), {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      signal: AbortSignal.timeout(8000),
    });
    const tipe = res.headers.get("content-type") ?? "";
    if (!res.ok || !tipe.startsWith("image/")) return null;
    return new Response(await res.arrayBuffer(), { headers: { "Content-Type": tipe, "Cache-Control": "private, max-age=86400" } });
  } catch (e) {
    console.error("[sampel foto thumb]", e);
    return null;
  }
}

export async function GET(req: NextRequest, ctx: Ctx) {
  const sesi = await ambilSesi();
  if ("res" in sesi) return sesi.res;
  const { id } = await ctx.params;
  try {
    const c = await ambilKonteks(sesi.userId, id, req.nextUrl.searchParams.get("sampel_id") ?? "");
    if ("res" in c) return c.res;
    const lihat = req.nextUrl.searchParams.get("lihat");
    if (lihat) {
      if (!RE_UUID.test(lihat)) return galat("foto_id tidak valid.", 422);
      const { data: f, error: fErr } = await c.sb.from("sampel_foto").select("drive_file_id").eq("foto_id", lihat).eq("sampel_id", c.sampel.sampel_id).maybeSingle();
      if (fErr) throw new Error(fErr.message);
      if (!f?.drive_file_id) return galat("Foto tidak ditemukan.", 404);
      if (req.nextUrl.searchParams.get("ukuran") === "kecil") {
        const kecil = await thumbKecil(String(f.drive_file_id));
        if (kecil) return kecil;
      }
      try {
        const res = await getDriveClient().files.get({ fileId: String(f.drive_file_id), alt: "media", supportsAllDrives: true }, { responseType: "stream" });
        return new Response(Readable.toWeb(res.data as Readable) as ReadableStream, {
          // Foto tidak pernah ditimpa (ganti foto = foto_id baru), jadi aman disimpan di browser.
          // PNG/JPEG dikenali browser dari isinya.
          headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=86400" },
        });
      } catch (e) {
        console.error("[sampel foto GET lihat]", e);
        return galat("Gagal memuat foto.", 502);
      }
    }
    const { data, error } = await c.sb
      .from("sampel_foto")
      .select("foto_id, drive_file_id, drive_url, uploaded_at")
      .eq("sampel_id", c.sampel.sampel_id)
      .order("uploaded_at", { ascending: true });
    if (error) throw new Error(error.message);
    return NextResponse.json({
      items: ((data ?? []) as FotoRow[]).map((f) => bentukFoto(f, id, c.sampel.sampel_id)),
      maks: FOTO_MAKS_PER_SAMPEL,
      bisa_ubah: c.bisaUbah,
      wajib_foto: c.wajibFoto,
    });
  } catch (e) {
    console.error("[sampel foto GET]", e);
    return galat("Gagal memuat foto sampel.", 500);
  }
}

export async function POST(req: NextRequest, ctx: Ctx) {
  const sesi = await ambilSesi();
  if ("res" in sesi) return sesi.res;
  const { id } = await ctx.params;

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return galat("Permintaan upload tidak valid (harus multipart/form-data).", 400);
  }
  const berkas = form.get("file");
  if (!(berkas instanceof File)) return galat("Foto belum dipilih.", 422);

  try {
    const c = await ambilKonteks(sesi.userId, id, String(form.get("sampel_id") ?? "").trim());
    if ("res" in c) return c.res;
    const tolakUbah = tolakBilaTidakBisaUbah(c.arsip, c.bisaUbah);
    if (tolakUbah) return tolakUbah;

    const { count, error: cErr } = await c.sb.from("sampel_foto").select("foto_id", { count: "exact", head: true }).eq("sampel_id", c.sampel.sampel_id);
    if (cErr) {
      console.error("[sampel foto POST] hitung:", cErr.message);
      return galat("Gagal memeriksa jumlah foto.", 500);
    }
    const tolakSampel = periksaUnggahFoto(c.sampel, count ?? 0);
    if (tolakSampel) return galat(tolakSampel, 409);

    const namaAsli = bersihkanNamaFile(berkas.name);
    const pesanFile = periksaFileFoto(namaAsli, berkas.size);
    if (pesanFile) return galat(pesanFile, 422);
    const ext = ekstensiFile(namaAsli);
    const namaFile = bersihkanNamaFile(namaFileFoto(c.sampel, Date.now(), ext), "foto.jpg");
    const mime = mimeDariEkstensi(ekstensiFile(namaFile));

    let fileId: string;
    let url: string;
    try {
      const kg = c.k.kegiatan;
      const folderLama = (kg.folder_drive_id as string | null) ?? null;
      const peta = await ensureDriveFolderTree({
        tahunAnggaran: Number(kg.tahun_anggaran),
        kodeKegiatan: String(kg.kode_kegiatan ?? ""),
        namaKegiatan: String(kg.nama_kegiatan ?? ""),
        kegiatanFolderId: folderLama ?? undefined,
      });
      if (peta.kegiatanFolderId !== folderLama) {
        const { error: fErr } = await c.sb.from("kegiatan").update({ folder_drive_id: peta.kegiatanFolderId }).eq("kegiatan_id", id);
        if (fErr) console.error("[sampel foto POST] simpan folder_drive_id:", fErr.message);
      }
      const hasil = await uploadFileToDrive({
        buffer: Buffer.from(await berkas.arrayBuffer()),
        fileName: namaFile,
        mimeType: mime,
        folderId: peta.subfolders.lapangan,
      });
      fileId = hasil.fileId;
      url = hasil.url;
    } catch (e) {
      console.error("[sampel foto POST] Drive:", e);
      return galat("Gagal mengunggah ke Google Drive. Coba lagi beberapa saat.", 502);
    }

    const { data: baris, error: iErr } = await c.sb
      .from("sampel_foto")
      .insert({ sampel_id: c.sampel.sampel_id, drive_file_id: fileId, drive_url: url, uploaded_by: sesi.userId, uploaded_at: new Date().toISOString() })
      .select("foto_id, drive_file_id, drive_url, uploaded_at")
      .single();
    if (iErr || !baris) {
      console.error("[sampel foto POST] insert:", iErr?.message);
      try {
        await trashDriveFile(fileId);
      } catch (e) {
        console.error("[sampel foto POST] bersihkan Drive:", e);
      }
      return galat("Foto terunggah tetapi gagal dicatat. Silakan coba lagi.", 500);
    }
    return NextResponse.json({ ok: true, item: bentukFoto(baris as FotoRow, id, c.sampel.sampel_id), jumlah: (count ?? 0) + 1 }, { status: 201 });
  } catch (e) {
    console.error("[sampel foto POST]", e);
    return galat("Terjadi kesalahan saat mengunggah foto.", 500);
  }
}

export async function DELETE(req: NextRequest, ctx: Ctx) {
  const sesi = await ambilSesi();
  if ("res" in sesi) return sesi.res;
  const { id } = await ctx.params;
  const fotoId = req.nextUrl.searchParams.get("foto_id") ?? "";
  if (!RE_UUID.test(fotoId)) return galat("foto_id tidak valid.", 422);

  try {
    const sb = getSupabaseAdmin();
    const { data: f, error: fErr } = await sb.from("sampel_foto").select("foto_id, sampel_id, drive_file_id").eq("foto_id", fotoId).maybeSingle();
    if (fErr) throw new Error(fErr.message);
    if (!f) return galat("Foto tidak ditemukan.", 404);

    const c = await ambilKonteks(sesi.userId, id, String(f.sampel_id));
    if ("res" in c) return c.res.status === 404 ? galat("Foto tidak ditemukan.", 404) : c.res;
    const tolakUbah = tolakBilaTidakBisaUbah(c.arsip, c.bisaUbah);
    if (tolakUbah) return tolakUbah;

    const { count, error: cErr } = await c.sb.from("sampel_foto").select("foto_id", { count: "exact", head: true }).eq("sampel_id", c.sampel.sampel_id);
    if (cErr) throw new Error(cErr.message);
    const tolak = periksaHapusFoto({ wajibFoto: c.wajibFoto, statusSampel: c.sampel.status_sampel, jumlahFoto: count ?? 0 });
    if (tolak) return galat(tolak, 409);

    const { error: dErr } = await c.sb.from("sampel_foto").delete().eq("foto_id", fotoId).eq("sampel_id", c.sampel.sampel_id);
    if (dErr) {
      console.error("[sampel foto DELETE] hapus:", dErr.message);
      return galat("Gagal menghapus foto.", 500);
    }
    // Baris sudah terhapus; file Drive dipindah ke Sampah (best-effort, pola P3.2).
    let driveDihapus = true;
    const fileId = f.drive_file_id ? String(f.drive_file_id) : "";
    if (fileId) {
      try {
        await trashDriveFile(fileId);
      } catch (e) {
        driveDihapus = false;
        console.error("[sampel foto DELETE] Drive:", e);
      }
    }
    return NextResponse.json({ ok: true, driveDihapus, jumlah: Math.max(0, (count ?? 1) - 1) });
  } catch (e) {
    console.error("[sampel foto DELETE]", e);
    return galat("Terjadi kesalahan saat menghapus foto.", 500);
  }
}
