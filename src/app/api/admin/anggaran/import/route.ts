import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { getSupabaseAdmin } from "@/lib/supabase";
import { EXCEL_MAX_FILE_BYTES, parseExcelFile } from "@/lib/excel";
import { catatAudit } from "@/lib/audit";
import { potong } from "@/lib/supabase-util";

/**
 * P2.4 — Import Excel master_anggaran (khusus ADMIN).
 * multipart: file (.xlsx), perbarui=true|false
 * -> { ok, totalBaris, dibuat, diperbarui, dilewati, nonaktif } / 422 { ok:false, error, jumlahError, errors[] }
 * Validasi file all-or-nothing (satu error = tidak ada yang disimpan).
 * Kombinasi (program, kegiatan_anggaran, output, komponen, akun) yang sudah ada:
 * dilewati, atau (perbarui=true) label_ringkas diperbarui. Status aktif tidak diubah.
 * Label yang sama persis dihitung dilewati.
 */

export const maxDuration = 60;

const BATCH = 500;
const PARALEL = 20;
const MAX_ERR = 200;

function kunci(r: Record<string, unknown>): string {
  return ["program", "kegiatan_anggaran", "output", "komponen", "akun"]
    .map((k) => String(r[k] ?? "").trim().toLowerCase())
    .join("||");
}

export async function POST(req: Request) {
  try {
    const admin = await requireAdmin();
    const form = await req.formData().catch(() => null);
    const file = form?.get("file");
    if (!form || !(file instanceof File)) {
      return NextResponse.json({ ok: false, error: "File .xlsx wajib dilampirkan." }, { status: 400 });
    }
    if (file.size > EXCEL_MAX_FILE_BYTES) {
      return NextResponse.json({ ok: false, error: "Ukuran file melebihi 4 MB." }, { status: 413 });
    }
    const perbarui = String(form.get("perbarui") ?? "") === "true";

    const hasil = parseExcelFile(Buffer.from(await file.arrayBuffer()), "ANGGARAN");
    if (hasil.errors.length > 0) {
      return NextResponse.json(
        {
          ok: false,
          error: "File memiliki kesalahan. Tidak ada data yang disimpan.",
          jumlahError: hasil.errors.length,
          errors: hasil.errors.slice(0, MAX_ERR),
        },
        { status: 422 }
      );
    }

    const db = getSupabaseAdmin();

    // Baca semua anggaran yang ada (halaman 1000).
    const ada = new Map<string, { anggaran_id: string; label_ringkas: string; is_aktif: boolean }>();
    for (let dari = 0; ; dari += 1000) {
      const { data, error } = await db
        .from("master_anggaran")
        .select("anggaran_id, program, kegiatan_anggaran, output, komponen, akun, label_ringkas, is_aktif")
        .order("anggaran_id")
        .range(dari, dari + 999);
      if (error) {
        console.error("[anggaran import] baca", error);
        return NextResponse.json({ ok: false, error: "Gagal membaca data anggaran." }, { status: 500 });
      }
      for (const r of data ?? []) ada.set(kunci(r), r);
      if (!data || data.length < 1000) break;
    }

    const baru: Record<string, unknown>[] = [];
    const ubah: { id: string; lama: string; baru: string }[] = [];
    let dilewati = 0;
    let nonaktif = 0;
    for (const row of hasil.rows) {
      const lama = ada.get(kunci(row));
      if (!lama) {
        baru.push({
          program: row.program,
          kegiatan_anggaran: row.kegiatan_anggaran,
          output: row.output,
          komponen: row.komponen,
          akun: row.akun,
          label_ringkas: row.label_ringkas,
          created_by: admin.userId,
          is_aktif: true,
        });
      } else {
        if (!lama.is_aktif) nonaktif++;
        if (perbarui && lama.label_ringkas !== String(row.label_ringkas)) {
          ubah.push({ id: lama.anggaran_id, lama: lama.label_ringkas, baru: String(row.label_ringkas) });
        } else {
          dilewati++;
        }
      }
    }

    // Dicatat juga bila gagal di tengah, dengan baris yang benar-benar sudah tersimpan.
    let dibuat = 0;
    const diubah: typeof ubah = [];
    const catat = (selesai: boolean) =>
      catatAudit(req, { userId: admin.userId, aksi: "ANGGARAN_IMPOR", entitas: "master_anggaran", entitasId: null, ringkasan: `Impor anggaran${selesai ? "" : " (gagal sebagian)"}: ${dibuat} baru, ${diubah.length} diperbarui`, metadata: { totalBaris: hasil.totalBaris, dibuat, diperbarui: diubah.length, perubahan: diubah }, maksMetadata: 100000 });

    for (const kelompok of potong(baru, BATCH)) {
      const { error } = await db.from("master_anggaran").insert(kelompok);
      if (error) {
        console.error("[anggaran import] insert", error);
        if (dibuat) catat(false);
        return NextResponse.json(
          { ok: false, error: "Gagal menyimpan sebagian data. Unggah ulang file yang sama (baris yang sudah masuk akan dilewati)." },
          { status: 500 }
        );
      }
      dibuat += kelompok.length;
    }
    for (const kelompok of potong(ubah, PARALEL)) {
      const hasilUbah = await Promise.all(
        kelompok.map(async (u) => {
          const { error } = await db.from("master_anggaran").update({ label_ringkas: u.baru }).eq("anggaran_id", u.id);
          if (error) console.error("[anggaran import] update", error);
          else diubah.push(u);
          return !error;
        })
      );
      if (hasilUbah.includes(false)) {
        if (dibuat || diubah.length) catat(false);
        return NextResponse.json({ ok: false, error: "Gagal memperbarui sebagian data. Unggah ulang file yang sama." }, { status: 500 });
      }
    }

    catat(true);
    return NextResponse.json({
      ok: true,
      totalBaris: hasil.totalBaris,
      dibuat,
      diperbarui: diubah.length,
      dilewati,
      nonaktif,
    });
  } catch (e) {
    const m = e instanceof Error ? e.message : "";
    if (m === "UNAUTHORIZED" || m === "MUST_CHANGE_PASSWORD")
      return NextResponse.json({ ok: false, error: "Belum login." }, { status: 401 });
    if (m === "FORBIDDEN") return NextResponse.json({ ok: false, error: "Hanya Admin." }, { status: 403 });
    console.error("[anggaran import]", e);
    return NextResponse.json({ ok: false, error: "Terjadi kesalahan server." }, { status: 500 });
  }
}
