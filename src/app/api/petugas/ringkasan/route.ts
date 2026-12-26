import { NextResponse } from "next/server";
import { getAkunAktif, requireSession } from "@/lib/auth";
import { getSupabaseAdmin } from "@/lib/supabase";
import { hitungLaporan, type TugasRingkas } from "@/lib/ringkasan-pengawas";
import { ambilSemua, idPengguna, potong } from "@/lib/supabase-util";

/**
 * Ringkasan hanya-baca untuk Petugas: laporan perjadin milik sendiri yang diminta revisi.
 * Cakupan sama dengan /api/petugas/kegiatan (LAPANGAN, bukan ARSIP, penugasan PENDATAAN).
 *  GET -> { items[{ kegiatan_id, nama_kegiatan, revisi }] }
 */
const galat = (error: string, status: number) => NextResponse.json({ ok: false, error }, { status });

export async function GET(req: Request) {
  let userId: string | null;
  try {
    userId = idPengguna(await requireSession());
  } catch (e) {
    if (e instanceof Error && e.message === "MUST_CHANGE_PASSWORD") return galat("Anda harus mengganti password terlebih dahulu.", 403);
    return galat("Sesi berakhir. Silakan login ulang.", 401);
  }
  if (!userId) return galat("Sesi tidak valid.", 401);
  const uid = userId;

  try {
    if (!(await getAkunAktif(uid))) return galat("Akun tidak aktif.", 403);
    const sb = getSupabaseAdmin();

    const tugas = await ambilSemua<{ tugas_id: string }>((a, b) =>
      sb.from("penugasan_petugas").select("tugas_id").eq("user_id", uid).eq("status_tugas", "PENDATAAN").order("tugas_id").range(a, b),
    );
    if (new URL(req.url).searchParams.get("rinci") === "1") {
      type Tugas = TugasRingkas & { kegiatan_id: string };
      const milik = await ambilSemua<Tugas>((a, b) =>
        sb.from("penugasan_petugas").select("tugas_id, kegiatan_id, user_id, pengawas_id, status_tugas, max_perjadin, sisa_ditutup_at").eq("user_id", uid).eq("status_tugas", "PENDATAAN").order("tugas_id").range(a, b),
      );
      const status = new Map<string, string[]>();
      for (const bagian of potong(milik.map((t) => t.tugas_id), 100)) {
        const rows = await ambilSemua<{ tugas_id: string; status_laporan: string }>((a, b) =>
          sb.from("laporan_perjadin").select("tugas_id, status_laporan").in("tugas_id", bagian).order("perjadin_id").range(a, b),
        );
        for (const l of rows) status.set(l.tugas_id, [...(status.get(l.tugas_id) ?? []), l.status_laporan]);
      }
      const kegiatan: { kegiatan_id: string; nama_kegiatan: string; tgl_mulai: string | null; tgl_selesai: string | null; hitung: ReturnType<typeof hitungLaporan> }[] = [];
      for (const bagian of potong(Array.from(new Set(milik.map((t) => t.kegiatan_id))), 100)) {
        const { data, error } = await sb.from("kegiatan").select("kegiatan_id, nama_kegiatan, tgl_mulai, tgl_selesai, ada_translok").in("kegiatan_id", bagian).eq("tipe_kegiatan", "LAPANGAN").neq("status_kegiatan", "ARSIP");
        if (error) throw new Error(error.message);
        for (const k of data ?? []) {
          if (k.ada_translok === false) continue;
          kegiatan.push({ kegiatan_id: String(k.kegiatan_id), nama_kegiatan: String(k.nama_kegiatan ?? ""), tgl_mulai: k.tgl_mulai, tgl_selesai: k.tgl_selesai, hitung: hitungLaporan(milik.filter((t) => t.kegiatan_id === k.kegiatan_id), status) });
        }
      }
      kegiatan.sort((a, b) => String(b.tgl_mulai ?? "").localeCompare(String(a.tgl_mulai ?? "")));
      return NextResponse.json({ kegiatan });
    }

    const laporan: { kegiatan_id: string }[] = [];
    for (const bagian of potong(tugas.map((t) => t.tugas_id), 100)) {
      laporan.push(
        ...(await ambilSemua<{ kegiatan_id: string }>((a, b) =>
          sb.from("laporan_perjadin").select("kegiatan_id").in("tugas_id", bagian).eq("status_laporan", "REVISI").order("perjadin_id").range(a, b),
        )),
      );
    }

    const jumlah = new Map<string, number>();
    for (const l of laporan) jumlah.set(l.kegiatan_id, (jumlah.get(l.kegiatan_id) ?? 0) + 1);

    const items: { kegiatan_id: string; nama_kegiatan: string; revisi: number }[] = [];
    for (const bagian of potong(Array.from(jumlah.keys()), 100)) {
      const { data, error } = await sb
        .from("kegiatan")
        .select("kegiatan_id, nama_kegiatan, ada_translok")
        .in("kegiatan_id", bagian)
        .eq("tipe_kegiatan", "LAPANGAN")
        .neq("status_kegiatan", "ARSIP");
      if (error) throw new Error(error.message);
      for (const k of data ?? []) {
        if (k.ada_translok === false) continue;
        items.push({ kegiatan_id: String(k.kegiatan_id), nama_kegiatan: String(k.nama_kegiatan ?? ""), revisi: jumlah.get(String(k.kegiatan_id)) ?? 0 });
      }
    }
    items.sort((a, b) => a.nama_kegiatan.localeCompare(b.nama_kegiatan, "id"));
    return NextResponse.json({ items });
  } catch (e) {
    console.error("[petugas/ringkasan GET]", e);
    return galat("Gagal memuat ringkasan.", 500);
  }
}
