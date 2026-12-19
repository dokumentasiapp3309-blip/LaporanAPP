import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { EXCEL_MIME_TYPE, exportTemplateExcel, getExcelTemplateFileName } from "@/lib/excel";

/** GET /api/admin/sub-sls/template -> .xlsx template Master Sub SLS (khusus ADMIN). */
export async function GET() {
  try {
    await requireAdmin();
  } catch (e) {
    const kode = e instanceof Error ? e.message : "ERROR";
    if (kode === "UNAUTHORIZED") return NextResponse.json({ error: "Belum login." }, { status: 401 });
    if (kode === "MUST_CHANGE_PASSWORD") return NextResponse.json({ error: "Wajib ganti password." }, { status: 403 });
    if (kode === "FORBIDDEN") return NextResponse.json({ error: "Khusus Admin." }, { status: 403 });
    return NextResponse.json({ error: "Terjadi kesalahan." }, { status: 500 });
  }

  const buf = exportTemplateExcel("SUB_SLS");
  return new Response(new Uint8Array(buf), {
    status: 200,
    headers: {
      "Content-Type": EXCEL_MIME_TYPE,
      "Content-Disposition": `attachment; filename="${getExcelTemplateFileName("SUB_SLS")}"`,
      "Cache-Control": "no-store",
    },
  });
}
