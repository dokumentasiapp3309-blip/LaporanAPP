import { connection, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { EXCEL_MIME_TYPE } from "@/lib/excel";
import { templateMitra } from "@/lib/mitra-impor";

/** GET: unduh template Excel import mitra (.xlsx), Admin. */
export async function GET() {
  await connection(); // di luar try: penghentian prerender saat build tidak ikut dicatat sebagai galat
  try {
    await requireAdmin();
    const buf = templateMitra();
    return new NextResponse(new Uint8Array(buf), {
      status: 200,
      headers: {
        "Content-Type": EXCEL_MIME_TYPE,
        "Content-Disposition": `attachment; filename="template-mitra.xlsx"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "";
    if (msg === "UNAUTHORIZED") return NextResponse.json({ error: "Sesi berakhir. Silakan login ulang." }, { status: 401 });
    if (msg === "MUST_CHANGE_PASSWORD") return NextResponse.json({ error: "Ganti password terlebih dahulu." }, { status: 403 });
    if (msg === "FORBIDDEN") return NextResponse.json({ error: "Hanya Admin yang dapat mengakses." }, { status: 403 });
    console.error("[mitra/impor/template]", e);
    return NextResponse.json({ error: "Gagal membuat template." }, { status: 500 });
  }
}
