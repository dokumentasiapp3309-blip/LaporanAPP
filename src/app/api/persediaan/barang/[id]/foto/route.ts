import { NextRequest, NextResponse } from "next/server";
import { ensureSubfolder, pesanGalatDrive, trashDriveFile, uploadFileToDrive } from "@/lib/drive";
import { kirimFoto } from "@/lib/foto-respons";
import { aksesPersediaan } from "@/lib/persediaan/akses";
import { getSupabaseAdmin } from "@/lib/supabase";
import { RE_UUID } from "@/lib/validators";

type Ctx = { params: Promise<{ id: string }> };
const galat = (status: number, error: string) => NextResponse.json({ error }, { status });
const MAKS = 4 * 1024 * 1024;

async function siapkan(ctx: Ctx) {
  const { id } = await ctx.params;
  if (!RE_UUID.test(id)) return galat(404, "Barang tidak ditemukan.");
  let akses;
  try {
    akses = await aksesPersediaan();
  } catch {
    return galat(401, "Sesi berakhir. Silakan login ulang.");
  }
  if (!akses) return galat(403, "Khusus ASN.");
  const { data, error } = await getSupabaseAdmin().from("barang").select("nama, foto_file_id").eq("barang_id", id).maybeSingle();
  if (error) return galat(500, "Gagal memuat barang.");
  if (!data) return galat(404, "Barang tidak ditemukan.");
  return { id, akses, barang: data };
}

export async function GET(req: NextRequest, ctx: Ctx) {
  const s = await siapkan(ctx);
  if (s instanceof NextResponse) return s;
  if (!s.barang.foto_file_id) return galat(404, "Belum ada foto.");
  return kirimFoto(String(s.barang.foto_file_id), req.nextUrl.searchParams.get("kecil") === "1");
}

export async function POST(req: NextRequest, ctx: Ctx) {
  try {
    const s = await siapkan(ctx);
    if (s instanceof NextResponse) return s;
    if (!s.akses.pengelola) return galat(403, "Hanya pengelola barang.");
    const file = (await req.formData()).get("foto");
    if (!(file instanceof File) || !file.size || file.size > MAKS) return galat(422, "Pilih foto JPG/PNG, maksimal 4 MB.");
    const isi = Buffer.from(await file.arrayBuffer());
    const jpg = isi[0] === 0xff && isi[1] === 0xd8;
    const png = isi.subarray(0, 4).toString("hex") === "89504e47";
    if (!jpg && !png) return galat(422, "File harus berupa foto JPG atau PNG.");
    const akar = process.env.GOOGLE_DRIVE_ROOT_FOLDER_ID;
    if (!akar) return galat(500, "Folder Drive belum diatur. Hubungi Admin.");

    const folderId = await ensureSubfolder(akar, "Persediaan");
    const baru = await uploadFileToDrive({ folderId, fileName: `${s.barang.nama} - ${s.id.slice(0, 8)}.${jpg ? "jpg" : "png"}`, mimeType: jpg ? "image/jpeg" : "image/png", buffer: isi });
    const { error } = await getSupabaseAdmin().from("barang").update({ foto_file_id: baru.fileId }).eq("barang_id", s.id);
    if (error) {
      await trashDriveFile(baru.fileId);
      return galat(500, "Gagal menyimpan foto. Coba lagi.");
    }
    if (s.barang.foto_file_id) await trashDriveFile(String(s.barang.foto_file_id)).catch(() => {});
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("[persediaan/foto]", e);
    return galat(500, pesanGalatDrive(e, "Gagal mengunggah foto. Coba lagi."));
  }
}
