import { Readable } from "node:stream";
import { NextRequest } from "next/server";
import { requireSession } from "@/lib/auth";
import { periksaTautan } from "@/lib/berkas";
import { getDriveClient } from "@/lib/drive";
import { idPengguna } from "@/lib/supabase-util";

/**
 * B1 — GET ?f=<fileId>&e=<kedaluwarsa>&s=<tanda tangan>[&unduh=1] -> isi file Drive.
 * Hak akses diperiksa saat tautan dibuat (lib/berkas.ts).
 */

/** Hanya tipe ini yang boleh tampil di browser; lainnya diunduh (cegah HTML/SVG berjalan di domain aplikasi). */
const BOLEH_TAMPIL = ["application/pdf", "image/jpeg", "image/png", "image/gif", "image/webp"];

const pesan = (teks: string, status: number) => new Response(teks, { status, headers: { "Content-Type": "text/plain; charset=utf-8" } });

export async function GET(req: NextRequest) {
  let userId: string | null;
  try {
    userId = idPengguna(await requireSession());
  } catch {
    userId = null;
  }
  if (!userId) return pesan("Sesi berakhir. Silakan login ulang.", 401);

  const q = req.nextUrl.searchParams;
  const fileId = q.get("f") ?? "";
  if (!periksaTautan(userId, fileId, Number(q.get("e")), q.get("s") ?? "")) {
    return pesan("Tautan tidak berlaku atau sudah kedaluwarsa. Muat ulang halaman lalu coba lagi.", 403);
  }

  try {
    const drive = getDriveClient();
    // Info dan isi diminta bersamaan.
    const [{ data: meta }, res] = await Promise.all([
      drive.files.get({ fileId, fields: "name, mimeType, trashed", supportsAllDrives: true }),
      drive.files.get({ fileId, alt: "media", supportsAllDrives: true }, { responseType: "stream" }),
    ]);
    if (meta.trashed) {
      (res.data as Readable).destroy();
      return pesan("File tidak ditemukan.", 404);
    }
    const tipe = meta.mimeType ?? "application/octet-stream";
    const cara = q.get("unduh") !== "1" && BOLEH_TAMPIL.includes(tipe) ? "inline" : "attachment";
    return new Response(Readable.toWeb(res.data as Readable) as ReadableStream, {
      headers: {
        "Content-Type": tipe,
        "Content-Disposition": `${cara}; filename*=UTF-8''${encodeURIComponent(meta.name ?? "berkas")}`,
        "Cache-Control": "private, max-age=3600",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (e) {
    if (Number((e as { code?: number | string }).code) === 404) return pesan("File tidak ditemukan.", 404);
    console.error("[berkas]", e);
    return pesan("Gagal mengambil file. Coba lagi.", 502);
  }
}
