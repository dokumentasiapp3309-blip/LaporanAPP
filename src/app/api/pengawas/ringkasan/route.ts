import { NextResponse } from "next/server";
import { getAkunAktif, requireSession } from "@/lib/auth";
import { getSupabaseAdmin } from "@/lib/supabase";
import { ambilSemua, idPengguna, potong } from "@/lib/supabase-util";
import { antreanPengalihan, type SampelAlih } from "@/lib/sampel-alih";
import { hitungLaporan, sasaranWajib, type RingkasanKegiatan, type TugasRingkas } from "@/lib/ringkasan-pengawas";

/**
 * Ringkasan hanya-baca untuk Pengawas/Supervisor: daftar bertingkat Laporan & Penilaian serta angka merah menu.
 * Sengaja hanya mengambil kolom ID/status agar hemat egress; rincian dimuat saat satu kegiatan dibuka.
 */
const galat = (error: string, status: number) => NextResponse.json({ ok: false, error }, { status });

type Tugas = TugasRingkas & { kegiatan_id: string };
interface Keg {
  kegiatan_id: string;
  nama_kegiatan: string;
  tgl_mulai: string | null;
  tgl_selesai: string | null;
  ada_translok: boolean | null;
  mode_cadangan: string | null;
}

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
  const uid = userId;

  try {
    if (!(await getAkunAktif(uid))) return galat("Akun tidak aktif.", 403);
    const sb = getSupabaseAdmin();

    const [binaan, milikSaya] = await Promise.all([
      ambilSemua<{ kegiatan_id: string }>((a, b) => sb.from("penugasan_petugas").select("kegiatan_id").eq("pengawas_id", uid).neq("user_id", uid).order("tugas_id").range(a, b)),
      ambilSemua<{ kegiatan_id: string }>((a, b) => sb.from("penugasan_petugas").select("kegiatan_id").eq("user_id", uid).in("status_tugas", ["SUPERVISI", "PENGAWASAN"]).order("tugas_id").range(a, b)),
    ]);
    const idSemua = Array.from(new Set([...binaan, ...milikSaya].map((t) => t.kegiatan_id)));

    const kegiatan: Keg[] = (
      await Promise.all(
        potong(idSemua, 100).map(async (bagian) => {
          const { data, error } = await sb
            .from("kegiatan")
            .select("kegiatan_id, nama_kegiatan, tgl_mulai, tgl_selesai, ada_translok, mode_cadangan")
            .in("kegiatan_id", bagian)
            .eq("tipe_kegiatan", "LAPANGAN")
            .neq("status_kegiatan", "ARSIP");
          if (error) throw new Error(error.message);
          return (data ?? []) as Keg[];
        }),
      )
    ).flat();
    if (kegiatan.length === 0) return NextResponse.json({ items: [] });
    const idKeg = kegiatan.map((k) => k.kegiatan_id);

    type Laporan = { tugas_id: string; status_laporan: string };
    type Nilai = { kegiatan_id: string; dinilai_id: string; kategori: string };
    const bagianKeg = potong(idKeg, 50);
    // A3: penugasan, laporan, nilai, dan indikator diambil bersamaan.
    const [tugasBagian, laporanBagian, nilaiBagian, ind] = await Promise.all([
      Promise.all(
        bagianKeg.map((bagian) =>
          ambilSemua<Tugas>((a, b) =>
            sb.from("penugasan_petugas").select("tugas_id, kegiatan_id, user_id, pengawas_id, status_tugas, max_perjadin, sisa_ditutup_at").in("kegiatan_id", bagian).order("tugas_id").range(a, b),
          ),
        ),
      ),
      Promise.all(
        bagianKeg.map((bagian) =>
          ambilSemua<Laporan>((a, b) => sb.from("laporan_perjadin").select("tugas_id, status_laporan").in("kegiatan_id", bagian).order("perjadin_id").range(a, b)),
        ),
      ),
      Promise.all(
        bagianKeg.map((bagian) =>
          ambilSemua<Nilai>((a, b) => sb.from("penilaian_header").select("kegiatan_id, dinilai_id, kategori").eq("penilai_id", uid).in("kegiatan_id", bagian).order("nilai_id").range(a, b)),
        ),
      ),
      sb.from("master_indikator_nilai").select("kategori, target_peran").is("kegiatan_id", null).eq("is_aktif", true),
    ]);
    const tugas = tugasBagian.flat();
    const laporan = laporanBagian.flat();
    const nilai = nilaiBagian.flat();

    // Sama dengan panel Penilaian: tanpa indikator aktif belum bisa dinilai; ASN tidak dinilai.
    if (ind.error) throw new Error(ind.error.message);
    const aktif = new Set(
      (ind.data ?? [])
        .filter((x) => x.target_peran === (x.kategori === "SUPERVISI" ? "PENGAWAS" : "PETUGAS"))
        .map((x) => String(x.kategori)),
    );
    const asn = new Set<string>();
    const idOrang = Array.from(new Set(tugas.flatMap((t) => [t.user_id, t.pengawas_id]).filter((x): x is string => !!x)));
    for (const bagian of potong(idOrang, 100)) {
      const { data, error } = await sb.from("users").select("user_id").eq("status_pegawai", "ASN").in("user_id", bagian);
      if (error) throw new Error(error.message);
      for (const u of data ?? []) asn.add(String(u.user_id));
    }

    const status = new Map<string, string[]>();
    for (const l of laporan) status.set(l.tugas_id, [...(status.get(l.tugas_id) ?? []), l.status_laporan]);
    const sudah = new Set(nilai.map((n) => `${n.kegiatan_id}:${n.kategori}:${n.dinilai_id}`));
    const hariIni = new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);

    const items: RingkasanKegiatan[] = [];
    for (const k of kegiatan) {
      const milikKeg = tugas.filter((t) => t.kegiatan_id === k.kegiatan_id);
      const tugasBinaan = milikKeg.filter((t) => t.pengawas_id === uid && t.user_id !== uid);
      const peran: RingkasanKegiatan["peran"] = [];
      if (tugasBinaan.length || milikKeg.some((t) => t.user_id === uid && t.status_tugas === "PENGAWASAN")) peran.push("PENGAWAS");
      if (milikKeg.some((t) => t.user_id === uid && t.status_tugas === "SUPERVISI")) peran.push("SUPERVISI");
      if (!peran.length) continue;

      const wajib = sasaranWajib(uid, milikKeg, asn, aktif);
      const dinilai = wajib.filter((x) => sudah.has(`${k.kegiatan_id}:${x}`)).length;
      const selesaiKegiatan = !!k.tgl_selesai && hariIni > k.tgl_selesai.slice(0, 10);
      const translok = k.ada_translok !== false;
      const punyaSaya = translok ? hitungLaporan(milikKeg.filter((t) => t.user_id === uid), status) : null;
      const punyaBinaan = translok ? hitungLaporan(tugasBinaan, status) : null;

      // Antrean pengalihan hanya ada pada mode cadangan global; cukup sampel binaan sendiri.
      let perluAlih = 0;
      if (k.mode_cadangan === "GLOBAL_KAB" && tugasBinaan.length) {
        const sampel: SampelAlih[] = [];
        for (const bagian of potong(tugasBinaan.map((t) => t.tugas_id), 100)) {
          sampel.push(
            ...((await ambilSemua((a, b) =>
              sb.from("sampel_lapangan").select("sampel_id, tugas_id, jenis_sampel, status_sampel, menggantikan_sampel_id").eq("kegiatan_id", k.kegiatan_id).in("tugas_id", bagian).order("sampel_id").range(a, b),
            )) as unknown as SampelAlih[]),
          );
        }
        perluAlih = antreanPengalihan(sampel).length;
      }

      items.push({
        kegiatan_id: k.kegiatan_id,
        nama_kegiatan: String(k.nama_kegiatan ?? ""),
        tgl_mulai: k.tgl_mulai,
        tgl_selesai: k.tgl_selesai,
        peran,
        nilai: { selesai: dinilai, total: wajib.length },
        laporan_saya: punyaSaya,
        laporan_binaan: punyaBinaan,
        perlu_nilai: selesaiKegiatan ? wajib.length - dinilai : 0,
        perlu_alih: perluAlih,
      });
    }
    return NextResponse.json({ items });
  } catch (e) {
    console.error("[pengawas/ringkasan GET]", e);
    return galat("Gagal memuat ringkasan.", 500);
  }
}
