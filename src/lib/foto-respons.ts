// A6 — Satu cara mengirim isi foto Drive (server-only). Hak akses diperiksa pemanggil.
import "server-only";
import { Readable } from "node:stream";
import { getDriveClient, getGoogleAuth } from "@/lib/drive";

/** Foto tidak pernah ditimpa (ganti foto = id baru), jadi aman disimpan lama di browser pemakai. */
const CACHE = "private, max-age=604800, immutable";
const TIPE_GAMBAR = ["image/jpeg", "image/png", "image/gif", "image/webp"];

const galatFoto = (status: number) =>
  new Response("Gagal memuat foto.", { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });

/** Thumbnail ~400px buatan Drive, diambil di server (browser tidak menyentuh Google). */
async function ambilKecil(fileId: string): Promise<Response | null> {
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
    return new Response(await res.arrayBuffer(), { headers: { "Content-Type": tipe, "Cache-Control": CACHE } });
  } catch (e) {
    console.error("[foto kecil]", e);
    return null;
  }
}

/**
 * kecil = thumbnail saja: bila gagal dibalas 502 (FotoThumb mencoba ulang), TIDAK diganti foto penuh
 * karena URL-nya akan menyimpan foto besar di browser selama 7 hari.
 */
export async function kirimFoto(fileId: string, kecil: boolean): Promise<Response> {
  if (kecil) return (await ambilKecil(fileId)) ?? galatFoto(502);
  try {
    const drive = getDriveClient();
    const [meta, res] = await Promise.all([
      drive.files.get({ fileId, fields: "mimeType", supportsAllDrives: true }),
      drive.files.get({ fileId, alt: "media", supportsAllDrives: true }, { responseType: "stream" }),
    ]);
    const tipe = meta.data.mimeType ?? "";
    return new Response(Readable.toWeb(res.data as Readable) as ReadableStream, {
      headers: {
        "Content-Type": TIPE_GAMBAR.includes(tipe) ? tipe : "image/jpeg",
        "Cache-Control": CACHE,
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (e) {
    console.error("[foto]", e);
    return galatFoto(502);
  }
}
