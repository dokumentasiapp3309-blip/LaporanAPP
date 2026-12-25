import { NextResponse } from "next/server";
import { getAkunAktif, requireSession } from "@/lib/auth";
import { getSupabaseAdmin } from "@/lib/supabase";
import { ambilSemua, idPengguna, potong } from "@/lib/supabase-util";
import { analisisSampel } from "@/lib/progres";
import { persenDitangani } from "@/lib/sampel-mobile";

/**
 * P5.1b — Daftar kegiatan Lapangan (bukan ARSIP) tempat pengguna login bertugas sebagai petugas
 * (penugasan_petugas.user_id = saya, status_tugas selain SUPERVISI), untuk tampilan mobile /petugas.
 *  GET -> { items[{ kegiatan_id, nama_kegiatan, tgl_mulai, tgl_selesai, status_kegiatan, wajib_foto_sampel,
 *                   progres{ ditangani, utama, persen } }] }   (urut tgl_mulai terbaru)
 * Progres PRIBADI: hanya sampel ber-`tugas_id` milik pengguna; ditangani/utama dari `analisisSampel` (aturan sama dengan progres kegiatan).
 */
const galat = (error: string, status: number) => NextResponse.json({ ok: false, error }, { status });

interface BarisKegiatan {
  ada_translok?: boolean;
  kegiatan_id: string;
  nama_kegiatan: string;
  tgl_mulai: string | null;
  tgl_selesai: string | null;
  status_kegiatan: string;
  wajib_foto_sampel: boolean | null;
}
interface BarisSampel {
  sampel_id: string;
  kegiatan_id: string;
  jenis_sampel: string;
  status_sampel: string;
  menggantikan_sampel_id: string | null;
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

    const tugas = await ambilSemua<{ tugas_id: string; kegiatan_id: string }>((a, b) =>
      sb
        .from("penugasan_petugas")
        .select("tugas_id, kegiatan_id")
        .eq("user_id", userId)
        .neq("status_tugas", "SUPERVISI")
        .order("tugas_id")
        .range(a, b),
    );
    if (tugas.length === 0) return NextResponse.json({ items: [] });

    const kegiatan: BarisKegiatan[] = [];
    for (const bagian of potong(Array.from(new Set(tugas.map((t) => t.kegiatan_id))), 100)) {
      const { data, error } = await sb
        .from("kegiatan")
        .select("kegiatan_id, nama_kegiatan, tgl_mulai, tgl_selesai, status_kegiatan, wajib_foto_sampel, ada_translok")
        .in("kegiatan_id", bagian)
        .eq("tipe_kegiatan", "LAPANGAN")
        .neq("status_kegiatan", "ARSIP");
      if (error) throw new Error(error.message);
      kegiatan.push(...((data ?? []) as BarisKegiatan[]));
    }
    const aktif = new Set(kegiatan.map((k) => k.kegiatan_id));

    const sampelPer = new Map<string, BarisSampel[]>();
    for (const bagian of potong(tugas.filter((t) => aktif.has(t.kegiatan_id)).map((t) => t.tugas_id), 100)) {
      const rows = await ambilSemua<BarisSampel>((a, b) =>
        sb
          .from("sampel_lapangan")
          .select("sampel_id, kegiatan_id, jenis_sampel, status_sampel, menggantikan_sampel_id")
          .in("tugas_id", bagian)
          .order("sampel_id")
          .range(a, b),
      );
      for (const r of rows) {
        const arr = sampelPer.get(r.kegiatan_id) ?? [];
        arr.push(r);
        sampelPer.set(r.kegiatan_id, arr);
      }
    }

    const items = kegiatan
      .sort((a, b) => String(b.tgl_mulai ?? "").localeCompare(String(a.tgl_mulai ?? "")) || a.nama_kegiatan.localeCompare(b.nama_kegiatan, "id"))
      .map((k) => {
        const a = analisisSampel(sampelPer.get(k.kegiatan_id) ?? []);
        return {
          kegiatan_id: k.kegiatan_id,
          nama_kegiatan: String(k.nama_kegiatan ?? ""),
          tgl_mulai: k.tgl_mulai,
          tgl_selesai: k.tgl_selesai,
          status_kegiatan: String(k.status_kegiatan ?? ""),
          ada_translok: k.ada_translok !== false,
          wajib_foto_sampel: !!k.wajib_foto_sampel,
          progres: { ditangani: a.ditangani, utama: a.totalUtama, persen: persenDitangani(a.ditangani, a.totalUtama) },
        };
      });
    return NextResponse.json({ items });
  } catch (e) {
    console.error("[petugas/kegiatan GET]", e);
    return galat("Gagal memuat daftar kegiatan.", 500);
  }
}
