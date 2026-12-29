import { NextResponse } from "next/server";
import { getAkunAktif, requireSession } from "@/lib/auth";
import { getSupabaseAdmin } from "@/lib/supabase";
import { ambilSemua, idPengguna, potong } from "@/lib/supabase-util";
import { analisisSampel } from "@/lib/progres";
import { antreanPengalihan, type SampelAlih } from "@/lib/sampel-alih";
import { persenDitangani } from "@/lib/sampel-mobile";

/**
 * P5.3c — Daftar kegiatan Lapangan (bukan ARSIP) tempat pengguna login menjadi Pengawas (penugasan.pengawas_id = saya)
 * dan/atau Supervisi (penugasan milik saya berstatus SUPERVISI), untuk tampilan mobile /pengawas (Aturan 17, 19b).
 *  GET -> { items[{ kegiatan_id, nama_kegiatan, tgl_mulai, tgl_selesai, status_kegiatan, peran[("PENGAWAS"|"SUPERVISI")],
 *                   jumlah_petugas, progres{ ditangani, utama, persen } }] }   (urut tgl_mulai terbaru)
 * Cakupan progres: Supervisi = seluruh sampel kegiatan; Pengawas saja = sampel binaan (+ pengganti utama binaan, selaras `ambilSampelLingkup`).
 * Detail & aturan hak tetap dinilai `GET .../sampel?lihat=monitoring` (cookie/tampilan BUKAN kontrol akses).
 */
const galat = (error: string, status: number) => NextResponse.json({ ok: false, error }, { status });

interface BarisKegiatan {
  ada_translok?: boolean;
  kegiatan_id: string;
  nama_kegiatan: string;
  tgl_mulai: string | null;
  tgl_selesai: string | null;
  status_kegiatan: string;
}
interface BarisTugas {
  tugas_id: string;
  kegiatan_id: string;
  user_id: string;
  pengawas_id: string | null;
  status_tugas: string;
}
interface BarisSampel {
  sampel_id: string;
  kegiatan_id: string;
  tugas_id: string | null;
  jenis_sampel: string;
  status_sampel: string;
  menggantikan_sampel_id: string | null;
}

const KOLOM_SAMPEL = "sampel_id, kegiatan_id, tugas_id, jenis_sampel, status_sampel, menggantikan_sampel_id";

export async function GET() {
  let userId: string | null;
  try {
    userId = idPengguna(await requireSession());
  } catch (e) {
    if (e instanceof Error && e.message === "MUST_CHANGE_PASSWORD") return galat("Anda harus mengganti password terlebih dahulu.", 403);
    if (e instanceof Error && e.message === "FORBIDDEN") return galat("Akses ditolak.", 403);
    return galat("Sesi berakhir. Silakan login ulang.", 401);
  }
  if (!userId) return galat("Sesi tidak valid.", 401);

  try {
    if (!(await getAkunAktif(userId))) return galat("Akun tidak aktif.", 403);
    const sb = getSupabaseAdmin();

    const kolomTugas = "tugas_id, kegiatan_id, user_id, pengawas_id, status_tugas";
    const [binaan, milikSaya] = await Promise.all([
      ambilSemua<BarisTugas>((a, b) => sb.from("penugasan_petugas").select(kolomTugas).eq("pengawas_id", userId).order("tugas_id").range(a, b)),
      ambilSemua<BarisTugas>((a, b) =>
        sb.from("penugasan_petugas").select(kolomTugas).eq("user_id", userId).in("status_tugas", ["SUPERVISI", "PENGAWASAN"]).order("tugas_id").range(a, b),
      ),
    ]);
    const supervisi = milikSaya.filter((t) => t.status_tugas === "SUPERVISI");
    const idKegiatan = Array.from(new Set([...binaan, ...milikSaya].map((t) => t.kegiatan_id)));
    if (idKegiatan.length === 0) return NextResponse.json({ items: [] });

    const kegiatan: BarisKegiatan[] = [];
    for (const bagian of potong(idKegiatan, 100)) {
      const { data, error } = await sb
        .from("kegiatan")
        .select("kegiatan_id, nama_kegiatan, tgl_mulai, tgl_selesai, status_kegiatan, ada_translok, mode_cadangan")
        .in("kegiatan_id", bagian)
        .eq("tipe_kegiatan", "LAPANGAN")
        .neq("status_kegiatan", "ARSIP");
      if (error) throw new Error(error.message);
      kegiatan.push(...((data ?? []) as BarisKegiatan[]));
    }

    // 275: beberapa kegiatan diproses bersamaan (dibatasi agar database tidak dibanjiri).
    const hitungKegiatan = async (k: BarisKegiatan) => {
      const peranSupervisi = supervisi.some((t) => t.kegiatan_id === k.kegiatan_id);
      const tugasBinaan = binaan.filter((t) => t.kegiatan_id === k.kegiatan_id && t.user_id !== userId);
      const peran: string[] = [];
      if (tugasBinaan.length > 0 || milikSaya.some((t) => t.kegiatan_id === k.kegiatan_id && t.status_tugas === "PENGAWASAN")) peran.push("PENGAWAS");
      if (peranSupervisi) peran.push("SUPERVISI");
      if (peran.length === 0) return null;

      let sampel: BarisSampel[];
      let jumlahPetugas: number;
      if (peranSupervisi) {
        sampel = await ambilSemua<BarisSampel>((a, b) =>
          sb.from("sampel_lapangan").select(KOLOM_SAMPEL).eq("kegiatan_id", k.kegiatan_id).order("sampel_id").range(a, b),
        );
        const { data, error } = await sb
          .from("penugasan_petugas")
          .select("tugas_id")
          .eq("kegiatan_id", k.kegiatan_id)
          .neq("status_tugas", "SUPERVISI");
        if (error) throw new Error(error.message);
        jumlahPetugas = data?.length ?? 0;
      } else {
        jumlahPetugas = tugasBinaan.length;
        const tugasIds = tugasBinaan.map((t) => t.tugas_id);
        const milik: BarisSampel[] = [];
        for (const bagian of potong(tugasIds, 100)) {
          milik.push(
            ...(await ambilSemua<BarisSampel>((a, b) =>
              sb.from("sampel_lapangan").select(KOLOM_SAMPEL).eq("kegiatan_id", k.kegiatan_id).in("tugas_id", bagian).order("sampel_id").range(a, b),
            )),
          );
        }
        const ada = new Set(milik.map((s) => s.sampel_id));
        const utamaIds = milik.filter((s) => s.jenis_sampel === "UTAMA").map((s) => s.sampel_id);
        const pengganti: BarisSampel[] = [];
        for (const bagian of potong(utamaIds, 100)) {
          const rows = await ambilSemua<BarisSampel>((a, b) =>
            sb.from("sampel_lapangan").select(KOLOM_SAMPEL).eq("kegiatan_id", k.kegiatan_id).in("menggantikan_sampel_id", bagian).order("sampel_id").range(a, b),
          );
          pengganti.push(...rows.filter((r) => !ada.has(r.sampel_id)));
        }
        sampel = [...milik, ...pengganti];
      }

      const a = analisisSampel(sampel);
      // Sama dengan antrean "Perlu pengalihan", dibatasi binaan sendiri (yang memang harus ditindaklanjuti).
      const idBinaan = new Set(tugasBinaan.map((t) => t.tugas_id));
      const perluAlih =
        (k as { mode_cadangan?: string }).mode_cadangan === "GLOBAL_KAB"
          ? antreanPengalihan(sampel as unknown as SampelAlih[]).filter((u) => u.tugas_id !== null && idBinaan.has(u.tugas_id)).length
          : 0;
      return {
        kegiatan_id: k.kegiatan_id,
        nama_kegiatan: String(k.nama_kegiatan ?? ""),
        tgl_mulai: k.tgl_mulai,
        tgl_selesai: k.tgl_selesai,
        status_kegiatan: String(k.status_kegiatan ?? ""),
          ada_translok: k.ada_translok !== false,
        peran,
        perlu_alih: perluAlih,
        jumlah_petugas: jumlahPetugas,
        progres: { ditangani: a.ditangani, utama: a.totalUtama, persen: persenDitangani(a.ditangani, a.totalUtama) },
      };
    };
    const items: NonNullable<Awaited<ReturnType<typeof hitungKegiatan>>>[] = [];
    for (const kelompok of potong(kegiatan, 5)) {
      for (const hasil of await Promise.all(kelompok.map(hitungKegiatan))) {
        if (hasil) items.push(hasil);
      }
    }

    items.sort((a, b) => String(b.tgl_mulai ?? "").localeCompare(String(a.tgl_mulai ?? "")) || a.nama_kegiatan.localeCompare(b.nama_kegiatan, "id"));
    return NextResponse.json({ items });
  } catch (e) {
    console.error("[pengawas/kegiatan GET]", e);
    return galat("Gagal memuat daftar kegiatan.", 500);
  }
}
