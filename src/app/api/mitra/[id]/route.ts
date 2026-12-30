import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase";
import { ambilSemua, potong } from "@/lib/supabase-util";
import { RE_UUID } from "@/lib/validators";
import { hariIni, hitungNilaiMitra, hitungUmur, KOLOM_PRIBADI, susunRiwayatTahun, validasiProfil, type SkorMitra } from "@/lib/mitra";
import { akunMitraApi, ambilProfil, bolehCariMitra, galat, simpanProfil } from "@/lib/mitra-data";
import { catatAudit } from "@/lib/audit";
import { verifySession } from "@/lib/auth";

type Ctx = { params: Promise<{ id: string }> };

async function ambilMitra(id: string) {
  if (!RE_UUID.test(id)) return null;
  const { data, error } = await getSupabaseAdmin()
    .from("users")
    .select("user_id, id_pegawai, nama_lengkap, status_pegawai, is_aktif")
    .eq("user_id", id)
    .eq("status_pegawai", "MITRA")
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data;
}

/**
 * GET: biodata + nilai + riwayat per tahun (ADMIN, VIEWER, KETUA_TIM). Viewer tanpa data pribadi.
 * Mitra nonaktif dan SOBAT ID hanya untuk Admin.
 */
export async function GET(_req: Request, { params }: Ctx) {
  const akun = await akunMitraApi();
  if (akun instanceof NextResponse) return akun;
  if (!bolehCariMitra(akun)) return galat(403, "Akses ditolak.");

  try {
    const { id } = await params;
    const mitra = await ambilMitra(id);
    const admin = akun.role === "ADMIN";
    if (!mitra || (!mitra.is_aktif && !admin)) return galat(404, "Mitra tidak ditemukan.");
    const db = getSupabaseAdmin();

    const profil = await ambilProfil(id);
    const umur = hitungUmur(profil?.tgl_lahir ?? null);
    const tampil: Record<string, unknown> | null = profil ? { ...profil } : null;
    if (tampil && akun.role === "VIEWER") for (const k of KOLOM_PRIBADI) delete tampil[k];

    const tugas = await ambilSemua<{ kegiatan_id: string; status_tugas: string }>((a, b) =>
      db.from("penugasan_petugas").select("kegiatan_id, status_tugas").eq("user_id", id).order("tugas_id").range(a, b),
    );
    const skor = await ambilSemua<SkorMitra>((a, b) =>
      db.from("penilaian_header").select("kegiatan_id, kategori, skor_rata_rata").eq("dinilai_id", id).order("nilai_id").range(a, b),
    );

    const kegiatan: { kegiatan_id: string; nama_kegiatan: string; tahun_anggaran: number; tgl_mulai: string | null; tgl_selesai: string | null; tipe_kegiatan: string; status_kegiatan: string }[] = [];
    for (const ids of potong([...new Set(tugas.map((t) => t.kegiatan_id))], 50)) {
      const { data, error } = await db
        .from("kegiatan")
        .select("kegiatan_id, nama_kegiatan, tahun_anggaran, tgl_mulai, tgl_selesai, tipe_kegiatan, status_kegiatan")
        .in("kegiatan_id", ids);
      if (error) throw new Error(error.message);
      kegiatan.push(...(data ?? []));
    }
    const hari = hariIni();
    const riwayat = kegiatan
      .map((k) => ({
        ...k,
        berjalan: k.tipe_kegiatan === "LAPANGAN" && k.status_kegiatan !== "ARSIP" && !!k.tgl_mulai && !!k.tgl_selesai && k.tgl_mulai <= hari && k.tgl_selesai >= hari,
        status_tugas: [...new Set(tugas.filter((t) => t.kegiatan_id === k.kegiatan_id).map((t) => t.status_tugas))],
        nilai: hitungNilaiMitra(skor.filter((s) => s.kegiatan_id === k.kegiatan_id)),
      }))
      .sort((a, b) => b.tahun_anggaran - a.tahun_anggaran || (b.tgl_mulai ?? "").localeCompare(a.tgl_mulai ?? ""));

    const th = await db.from("mitra_tahun").select("tahun").eq("user_id", id).order("tahun");
    if (th.error) throw new Error(th.error.message);

    return NextResponse.json({
      ok: true,
      mitra: { user_id: mitra.user_id, ...(admin ? { id_pegawai: mitra.id_pegawai } : {}), nama: mitra.nama_lengkap, is_aktif: mitra.is_aktif },
      profil: tampil,
      umur,
      nilai: hitungNilaiMitra(skor),
      riwayat: susunRiwayatTahun((th.data ?? []).map((t) => Number(t.tahun)), riwayat),
    });
  } catch (e) {
    console.error("[api/mitra/id]", e);
    return galat(500, "Gagal memuat data mitra.");
  }
}

/** PUT: Admin mengubah profil mitra mana pun. */
export async function PUT(req: Request, { params }: Ctx) {
  const akun = await akunMitraApi();
  if (akun instanceof NextResponse) return akun;
  if (akun.role !== "ADMIN") return galat(403, "Khusus Admin.");

  try {
    const { id } = await params;
    if (!(await ambilMitra(id))) return galat(404, "Mitra tidak ditemukan.");
    const v = validasiProfil(await req.json().catch(() => null));
    if (!v.ok) return galat(400, v.errors.join(" "));
    const sebelum = await ambilProfil(id);
    const salah = await simpanProfil(id, v.data);
    if (salah) return galat(400, salah);
    // Hanya nama kolom yang berubah; isinya data pribadi.
    const sesudah = await ambilProfil(id).catch(() => null);
    const kolom = Object.entries(sesudah ?? {}).filter(([k, x]) => x !== (sebelum?.[k as keyof typeof sebelum] ?? null)).map(([k]) => k);
    catatAudit(req, { userId: (await verifySession())?.userId, aksi: "MITRA_UBAH", entitas: "users", entitasId: id, kegiatanId: null, ringkasan: "Ubah data mitra", metadata: { kolom } });
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("[api/mitra/id PUT]", e);
    return galat(500, "Gagal menyimpan profil.");
  }
}
