import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { galat } from "@/lib/mitra-data";
import { IMPOR_MAKS_BYTES, uraiImporMitra } from "@/lib/mitra-impor";
import { buatPratinjau } from "@/lib/mitra-impor-data";

export const maxDuration = 60;

/** POST multipart: file (.xlsx), tahun. Admin. Tidak menulis apa pun. */
export async function POST(req: Request) {
  try {
    await requireAdmin();
    const form = await req.formData().catch(() => null);
    const file = form?.get("file");
    const tahun = Number(form?.get("tahun"));
    if (!(file instanceof File)) return galat(400, "File Excel wajib diunggah.");
    if (!Number.isInteger(tahun) || tahun < 2000 || tahun > 2100) return galat(400, "Tahun tidak valid.");
    if (file.size > IMPOR_MAKS_BYTES) return galat(413, "Ukuran file melebihi 4 MB.");

    const hasil = uraiImporMitra(await file.arrayBuffer());
    const tolak = hasil.galat.find((g) => g.baris === 0);
    if (tolak) return galat(422, tolak.pesan);

    return NextResponse.json({ ok: true, pratinjau: await buatPratinjau(hasil, tahun) });
  } catch (e) {
    const p = e instanceof Error ? e.message : "";
    if (p === "UNAUTHORIZED") return galat(401, "Silakan login kembali.");
    if (p === "FORBIDDEN" || p === "MUST_CHANGE_PASSWORD") return galat(403, "Akses ditolak.");
    console.error("[mitra/impor/pratinjau]", e);
    return galat(500, "Gagal membuat pratinjau.");
  }
}
