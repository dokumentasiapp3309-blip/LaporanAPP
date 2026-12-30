import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { DEFAULT_PASSWORD, requireAdmin } from "@/lib/auth";
import { galat } from "@/lib/mitra-data";
import { IMPOR_MAKS_BYTES, uraiImporMitra } from "@/lib/mitra-impor";
import { PerluKonfirmasi, PratinjauUsang, terapkanImpor, type JejakImpor, type PilihanImpor } from "@/lib/mitra-impor-data";
import { catatAudit } from "@/lib/audit";

export const maxDuration = 60;

function bacaPilihan(v: FormDataEntryValue | null | undefined): PilihanImpor | null {
  let x: unknown;
  try {
    x = JSON.parse(typeof v === "string" && v ? v : "{}");
  } catch {
    return null;
  }
  const obj = (o: unknown): Record<string, unknown> => (o && typeof o === "object" ? (o as Record<string, unknown>) : {});
  const p = obj(x);
  return {
    kecualikanNonaktif: Array.isArray(p.kecualikanNonaktif) ? p.kecualikanNonaktif.filter((s): s is string => typeof s === "string") : [],
    pilihField: obj(p.pilihField) as PilihanImpor["pilihField"],
    gantiId: Array.isArray(p.gantiId)
      ? p.gantiId.map(obj).filter((g) => typeof g.userId === "string" && typeof g.idBaru === "string") as PilihanImpor["gantiId"]
      : [],
    konfirmasiNonaktif: p.konfirmasiNonaktif === true,
    nonaktifDilihat: Array.isArray(p.nonaktifDilihat) ? p.nonaktifDilihat.filter((s): s is string => typeof s === "string") : [],
  };
}

/** POST multipart: file (.xlsx), tahun, pilihan (JSON, opsional). Admin. */
export async function POST(req: Request) {
  const jejak: JejakImpor = { tahap: "", gantiId: [] };
  let pelaku = "";
  try {
    pelaku = (await requireAdmin()).userId;
    const form = await req.formData().catch(() => null);
    const file = form?.get("file");
    const tahun = Number(form?.get("tahun"));
    if (!(file instanceof File)) return galat(400, "File Excel wajib diunggah.");
    if (!Number.isInteger(tahun) || tahun < 2000 || tahun > 2100) return galat(400, "Tahun tidak valid.");
    if (file.size > IMPOR_MAKS_BYTES) return galat(413, "Ukuran file melebihi 4 MB.");
    const pilihan = bacaPilihan(form?.get("pilihan"));
    if (!pilihan) return galat(400, "Pilihan tidak valid.");

    const hasil = uraiImporMitra(await file.arrayBuffer());
    const tolak = hasil.galat.find((g) => g.baris === 0);
    if (tolak) return galat(422, tolak.pesan);
    // Tanpa satu pun baris sah, impor hanya akan menonaktifkan semua mitra.
    if (!hasil.baris.length) return galat(422, "Tidak ada baris yang bisa diimpor.");

    const ringkasan = await terapkanImpor(hasil, tahun, pilihan, () => bcrypt.hash(DEFAULT_PASSWORD, 10), jejak);
    catatAudit(req, { userId: pelaku, aksi: "MITRA_IMPOR", entitas: "users", entitasId: null, ringkasan: `Terapkan impor mitra tahun ${tahun}`, metadata: { ...ringkasan, gantiId: jejak.gantiId }, maksMetadata: 20000 });
    return NextResponse.json({ ok: true, ringkasan });
  } catch (e) {
    if (e instanceof PerluKonfirmasi) return galat(409, e.message);
    if (e instanceof PratinjauUsang) return galat(412, e.message);
    if (jejak.tahap) {
      catatAudit(req, { userId: pelaku, aksi: "MITRA_IMPOR", entitas: "users", entitasId: null, ringkasan: `Impor mitra terhenti pada tahap ${jejak.tahap}`, metadata: { terhenti: jejak.tahap, gantiId: jejak.gantiId }, maksMetadata: 20000 });
    }
    const p = e instanceof Error ? e.message : "";
    if (p === "UNAUTHORIZED") return galat(401, "Silakan login kembali.");
    if (p === "FORBIDDEN" || p === "MUST_CHANGE_PASSWORD") return galat(403, "Akses ditolak.");
    console.error("[mitra/impor/terapkan]", e);
    return galat(500, "Impor terhenti di tengah proses. Unggah ulang file yang sama; data tidak akan ganda.");
  }
}
