import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { EXCEL_MIME_TYPE, exportTemplateExcel, getExcelTemplateFileName } from "@/lib/excel";

/** P2.4 — GET template Excel master anggaran (khusus ADMIN). */
export async function GET() {
  try {
    await requireAdmin();
    const buf = exportTemplateExcel("ANGGARAN");
    return new Response(new Uint8Array(buf), {
      headers: {
        "Content-Type": EXCEL_MIME_TYPE,
        "Content-Disposition": `attachment; filename="${getExcelTemplateFileName("ANGGARAN")}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (e) {
    const m = e instanceof Error ? e.message : "";
    if (m === "UNAUTHORIZED" || m === "MUST_CHANGE_PASSWORD")
      return NextResponse.json({ ok: false, error: "Belum login." }, { status: 401 });
    if (m === "FORBIDDEN") return NextResponse.json({ ok: false, error: "Hanya Admin." }, { status: 403 });
    return NextResponse.json({ ok: false, error: "Gagal membuat template." }, { status: 500 });
  }
}
