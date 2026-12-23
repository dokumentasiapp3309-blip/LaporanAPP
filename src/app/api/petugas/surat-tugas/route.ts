/**
 * FD.4 — Surat Tugas milik pengguna login (hanya membaca: nomor, tanggal, dan anggota surat tidak berubah).
 *  GET -> { items[{ st_id, nama_kegiatan, no_surat, tgl_surat, lampiran, pdf_url, docx_url }] }   (terbaru dulu)
 * FD.6: hanya surat 3 bulan terakhir menurut tgl_surat (zona WIB).
 * Hanya surat yang tertaut ke penugasan pengguna itu (penugasan_petugas.st_id).
 */
import { NextResponse } from "next/server";
import { getAkunAktif, requireSession } from "@/lib/auth";
import { getSupabaseAdmin } from "@/lib/supabase";
import { ambilSemua, idPengguna, potong } from "@/lib/supabase-util";

const galat = (error: string, status: number) => NextResponse.json({ ok: false, error }, { status });
const urlDrive = (id: string | null) => (id ? `https://drive.google.com/file/d/${id}/view` : null);

interface BarisSt {
  st_id: string;
  kegiatan_id: string;
  no_surat: string;
  tgl_surat: string;
  mode_cetak: string;
  drive_pdf_id: string | null;
  drive_docx_id: string | null;
}

export async function GET() {
  let userId: string | null;
  try {
    userId = idPengguna(await requireSession());
  } catch (e) {
    if (e instanceof Error && e.message === "MUST_CHANGE_PASSWORD") return galat("Anda harus mengganti password terlebih dahulu.", 403);
    return galat("Sesi berakhir. Silakan login ulang.", 401);
  }
  if (!userId) return galat("Sesi tidak valid.", 401);

  try {
    if (!(await getAkunAktif(userId))) return galat("Akun tidak aktif.", 403);
    const sb = getSupabaseAdmin();

    const tugas = await ambilSemua<{ st_id: string | null }>((a, b) =>
      sb.from("penugasan_petugas").select("st_id").eq("user_id", userId).not("st_id", "is", null).order("tugas_id").range(a, b),
    );
    const idSt = Array.from(new Set(tugas.map((t) => t.st_id).filter((x): x is string => !!x)));

    const surat: BarisSt[] = [];
    for (const bagian of potong(idSt, 100)) {
      const { data, error } = await sb.from("surat_tugas").select("st_id, kegiatan_id, no_surat, tgl_surat, mode_cetak, drive_pdf_id, drive_docx_id").in("st_id", bagian);
      if (error) throw new Error(error.message);
      surat.push(...((data ?? []) as BarisSt[]));
    }

    const nama = new Map<string, string>();
    for (const bagian of potong(Array.from(new Set(surat.map((s) => s.kegiatan_id))), 100)) {
      const { data, error } = await sb.from("kegiatan").select("kegiatan_id, nama_kegiatan").in("kegiatan_id", bagian);
      if (error) throw new Error(error.message);
      for (const k of (data ?? []) as { kegiatan_id: string; nama_kegiatan: string }[]) nama.set(k.kegiatan_id, k.nama_kegiatan);
    }

    // Tanggal hari ini (WIB) mundur 3 bulan; akhir bulan dijepit (31 Mei -> 28/29 Feb).
    const [y, m, d] = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(new Date()).split("-").map(Number);
    const akhirBulan = new Date(Date.UTC(y, m - 3, 0)).getUTCDate();
    const batas = new Date(Date.UTC(y, m - 4, Math.min(d, akhirBulan))).toISOString().slice(0, 10);

    const items = surat
      .filter((s) => String(s.tgl_surat ?? "").slice(0, 10) >= batas)
      .filter((s) => s.drive_pdf_id || s.drive_docx_id)
      .sort((a, b) => String(b.tgl_surat).localeCompare(String(a.tgl_surat)) || a.no_surat.localeCompare(b.no_surat, "id"))
      .map((s) => ({
        st_id: s.st_id,
        nama_kegiatan: nama.get(s.kegiatan_id) ?? "-",
        no_surat: s.no_surat,
        tgl_surat: String(s.tgl_surat ?? "").slice(0, 10),
        lampiran: s.mode_cetak === "LAMPIRAN",
        pdf_url: urlDrive(s.drive_pdf_id),
        docx_url: urlDrive(s.drive_docx_id),
      }));
    return NextResponse.json({ items });
  } catch (e) {
    console.error("[petugas/surat-tugas]", e);
    return galat("Terjadi kesalahan pada server.", 500);
  }
}
