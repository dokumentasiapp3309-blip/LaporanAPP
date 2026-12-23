// P6.1 — Foto laporan perjalanan dinas (perjadin_foto), maks 5 per laporan, jpg/jpeg/png, 4 MB.
// GET ?perjadin_id= [&lihat=foto_id -> isi gambar, lewat API agar tidak kena 429 Google] / POST multipart {file, perjadin_id} / DELETE ?foto_id=
import { Readable } from "node:stream";
import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase";
import { ensureDriveFolderTree, getDriveClient, uploadFileToDrive, trashDriveFile } from "@/lib/drive";
import { RE_UUID } from "@/lib/validators";
import { periksaFileFoto } from "@/lib/sampel-foto";
import { ambilSesi, ambilKonteksPerjadin, galat, type KonteksPerjadin } from "@/lib/perjadin-akses";
import { MAKS_FOTO_PERJADIN, bolehUbahLaporan } from "@/lib/perjadin";

type Params = { params: Promise<{ id: string }> };

const urlLihat = (kegiatanId: string, perjadinId: string, fotoId: string) => `/api/kegiatan/${kegiatanId}/perjadin/foto?perjadin_id=${perjadinId}&lihat=${fotoId}`;

async function siapLaporan(params: Params["params"], perjadinId: unknown, tulis: boolean) {
  const s = await ambilSesi();
  if ("res" in s) return s;
  const { id } = await params;
  const c = await ambilKonteksPerjadin(s.uid, id);
  if ("res" in c) return c;
  const k: KonteksPerjadin = c.k;
  if (typeof perjadinId !== "string" || !RE_UUID.test(perjadinId)) return { res: galat(422, "perjadin_id tidak valid.") };
  const sb = getSupabaseAdmin();
  const { data: l } = await sb
    .from("laporan_perjadin")
    .select("perjadin_id, user_id, tugas_id, perjadin_ke, status_laporan")
    .eq("perjadin_id", perjadinId)
    .eq("kegiatan_id", k.kegiatanId)
    .maybeSingle();
  if (!l) return { res: galat(404, "Laporan tidak ditemukan.") };
  const pemilik = l.user_id === k.uid;
  const lihat = pemilik || k.lihatSemua || k.tugasBinaan.includes(l.tugas_id);
  if (!lihat) return { res: galat(404, "Laporan tidak ditemukan.") };
  if (tulis) {
    if (!pemilik) return { res: galat(403, "Hanya pemilik laporan yang boleh mengubah foto.") };
    if (k.arsip) return { res: galat(409, "Kegiatan diarsipkan.") };
    if (!bolehUbahLaporan(l.status_laporan)) return { res: galat(409, "Laporan yang sudah diajukan/disetujui tidak bisa diubah fotonya.") };
  }
  return { sb, k, l, pemilik };
}

export async function GET(req: Request, { params }: Params) {
  const a = await siapLaporan(params, new URL(req.url).searchParams.get("perjadin_id"), false);
  if ("res" in a) return a.res;
  const lihat = new URL(req.url).searchParams.get("lihat");
  if (lihat) {
    if (!RE_UUID.test(lihat)) return galat(422, "foto_id tidak valid.");
    const { data: f } = await a.sb.from("perjadin_foto").select("drive_file_id").eq("foto_id", lihat).eq("perjadin_id", a.l.perjadin_id).maybeSingle();
    if (!f?.drive_file_id) return galat(404, "Foto tidak ditemukan.");
    try {
      const res = await getDriveClient().files.get({ fileId: f.drive_file_id, alt: "media", supportsAllDrives: true }, { responseType: "stream" });
      return new Response(Readable.toWeb(res.data as Readable) as ReadableStream, {
        // Foto tidak pernah ditimpa (ganti foto = foto_id baru), jadi aman disimpan di browser.
        headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=86400" },
      });
    } catch (e) {
      console.error("[perjadin foto]", e);
      return galat(502, "Gagal memuat foto.");
    }
  }
  const { data } = await a.sb
    .from("perjadin_foto")
    .select("foto_id, drive_file_id, drive_url, urutan")
    .eq("perjadin_id", a.l.perjadin_id)
    .order("urutan");
  const items = (data ?? []).map((f: { foto_id: string; drive_file_id: string; drive_url: string; urutan: number }) => ({
    foto_id: f.foto_id,
    urutan: f.urutan,
    drive_url: f.drive_url,
    thumb_url: urlLihat(a.k.kegiatanId, a.l.perjadin_id, f.foto_id),
  }));
  const bisaUbah = a.pemilik && !a.k.arsip && bolehUbahLaporan(a.l.status_laporan);
  return NextResponse.json({ items, maks: MAKS_FOTO_PERJADIN, bisa_ubah: bisaUbah });
}

export async function POST(req: Request, { params }: Params) {
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return galat(400, "Permintaan harus multipart/form-data.");
  }
  const file = form.get("file");
  const a = await siapLaporan(params, form.get("perjadin_id"), true);
  if ("res" in a) return a.res;
  if (!(file instanceof File)) return galat(422, "File foto wajib dikirim.");
  const pesanFile = periksaFileFoto(file.name, file.size);
  if (pesanFile) return galat(422, pesanFile);

  const { data: ada } = await a.sb.from("perjadin_foto").select("urutan").eq("perjadin_id", a.l.perjadin_id);
  const terpakai = (ada ?? []).map((f: { urutan: number }) => f.urutan);
  if (terpakai.length >= MAKS_FOTO_PERJADIN) return galat(409, `Foto maksimal ${MAKS_FOTO_PERJADIN} per laporan.`);
  let urutan = 0;
  for (let i = 1; i <= MAKS_FOTO_PERJADIN; i++) if (!terpakai.includes(i)) { urutan = i; break; }
  if (!urutan) return galat(409, `Foto maksimal ${MAKS_FOTO_PERJADIN} per laporan.`);

  const sb = a.sb;
  const kg = a.k.kegiatan;
  let tree;
  try {
    tree = await ensureDriveFolderTree({
      tahunAnggaran: kg.tahun_anggaran,
      kodeKegiatan: kg.kode_kegiatan,
      namaKegiatan: kg.nama_kegiatan,
      kegiatanFolderId: kg.folder_drive_id ?? undefined,
    });
    if (tree.kegiatanFolderId && tree.kegiatanFolderId !== kg.folder_drive_id) {
      await sb.from("kegiatan").update({ folder_drive_id: tree.kegiatanFolderId }).eq("kegiatan_id", kg.kegiatan_id);
    }
  } catch {
    return galat(502, "Gagal menyiapkan folder Google Drive.");
  }
  const ext = file.name.toLowerCase().endsWith(".png") ? "png" : "jpg";
  const mime = ext === "png" ? "image/png" : "image/jpeg";
  let up;
  try {
    up = await uploadFileToDrive({
      buffer: Buffer.from(await file.arrayBuffer()),
      fileName: `perjadin_${a.l.perjadin_ke}_${urutan}_${Date.now()}.${ext}`,
      mimeType: mime,
      folderId: tree.subfolders.perjadin,
    });
  } catch {
    return galat(502, "Gagal mengunggah foto ke Google Drive.");
  }
  const { data: baru, error } = await sb
    .from("perjadin_foto")
    .insert({ perjadin_id: a.l.perjadin_id, drive_file_id: up.fileId, drive_url: up.url, urutan })
    .select("foto_id, urutan")
    .single();
  if (error) {
    try {
      await trashDriveFile(up.fileId);
    } catch {
      /* best-effort */
    }
    if ((error as { code?: string }).code === "23505") return galat(409, "Foto bentrok dengan unggahan lain, coba lagi.");
    return galat(500, "Gagal menyimpan foto.");
  }
  return NextResponse.json(
    { ok: true, item: { foto_id: baru.foto_id, urutan: baru.urutan, drive_url: up.url, thumb_url: urlLihat(a.k.kegiatanId, a.l.perjadin_id, baru.foto_id) }, jumlah: terpakai.length + 1 },
    { status: 201 },
  );
}

export async function DELETE(req: Request, { params }: Params) {
  const u = new URL(req.url).searchParams;
  const fotoId = u.get("foto_id");
  if (!fotoId || !RE_UUID.test(fotoId)) return galat(422, "foto_id tidak valid.");
  const sb0 = getSupabaseAdmin();
  const { data: f } = await sb0.from("perjadin_foto").select("foto_id, perjadin_id, drive_file_id").eq("foto_id", fotoId).maybeSingle();
  if (!f) return galat(404, "Foto tidak ditemukan.");
  const a = await siapLaporan(params, f.perjadin_id, true);
  if ("res" in a) return a.res;
  const { error } = await a.sb.from("perjadin_foto").delete().eq("foto_id", fotoId);
  if (error) return galat(500, "Gagal menghapus foto.");
  let driveDihapus = true;
  try {
    await trashDriveFile(f.drive_file_id);
  } catch {
    driveDihapus = false;
  }
  const { count } = await a.sb.from("perjadin_foto").select("foto_id", { count: "exact", head: true }).eq("perjadin_id", a.l.perjadin_id);
  return NextResponse.json({ ok: true, driveDihapus, jumlah: count ?? 0 });
}
