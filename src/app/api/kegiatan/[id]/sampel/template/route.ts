import { NextRequest, NextResponse } from "next/server";
import { getKegiatanHak, requireSession } from "@/lib/auth";
import { EXCEL_MIME_TYPE, exportTemplateExcel, getExcelTemplateFileName } from "@/lib/excel";
import { idPengguna } from "@/lib/supabase-util";
import { RE_UUID } from "@/lib/validators";

/** P4.4 — GET template Excel sampel lapangan (khusus pengelola kegiatan LAPANGAN). */

const galat = (error: string, status: number) => NextResponse.json({ ok: false, error }, { status });

export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  let userId: string | null;
  try {
    userId = idPengguna(await requireSession());
  } catch (e) {
    if (e instanceof Error && e.message === "MUST_CHANGE_PASSWORD") return galat("Anda harus mengganti password terlebih dahulu.", 403);
    return galat("Sesi berakhir. Silakan login ulang.", 401);
  }
  if (!userId) return galat("Sesi tidak valid.", 401);
  if (!RE_UUID.test(id)) return galat("Kegiatan tidak ditemukan.", 404);

  try {
    const k = await getKegiatanHak(userId, id);
    if (!k) return galat("Kegiatan tidak ditemukan.", 404);
    if (k.kegiatan.tipe_kegiatan !== "LAPANGAN") return galat("Sampel lapangan hanya untuk kegiatan Lapangan.", 409);
    if (!k.hak.bisaUbah) return galat("Anda tidak berhak mengelola sampel kegiatan ini.", 403);

    const buf = exportTemplateExcel("SAMPEL_LAPANGAN", { jumlahBarisFormatTeks: 2000 });
    return new NextResponse(new Uint8Array(buf), {
      status: 200,
      headers: {
        "Content-Type": EXCEL_MIME_TYPE,
        "Content-Disposition": `attachment; filename="${getExcelTemplateFileName("SAMPEL_LAPANGAN")}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (e) {
    console.error("[sampel template GET]", e);
    return galat("Gagal membuat template.", 500);
  }
}
