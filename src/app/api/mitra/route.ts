import { NextResponse, type NextRequest } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase";
import { ambilSemua, potong } from "@/lib/supabase-util";
import { hariIni, hitungNilaiMitra, hitungUmur, type ProfilMitra, type SkorMitra } from "@/lib/mitra";
import { akunMitraApi, bolehCariMitra, galat } from "@/lib/mitra-data";

type Profil = Pick<
  ProfilMitra,
  "domisili_dalam" | "kec_nama" | "desa_nama" | "kab_nama" | "tgl_lahir" | "jenis_kelamin" | "pendidikan" | "posisi"
> & { user_id: string };

/**
 * GET /api/mitra — "Cari Mitra" (ADMIN, VIEWER, KETUA_TIM). Hanya mitra aktif.
 * SOBAT ID (id_pegawai) hanya dikirim dan dicari untuk Admin.
 * ?q= &dalam=ya|tidak &kec= &desa= &pendidikan=S1,SMA &jk=L|P &umur_min= &umur_max= &posisi=
 * &nilai=5|7|8|9 (rata-rata minimal) |belum &bebas=1 (tidak sedang bertugas) &urut=nama|nilai &page= &pageSize= &semua=1 (tanpa paging; khusus Admin, untuk unduh)
 */
export async function GET(req: NextRequest) {
  const akun = await akunMitraApi();
  if (akun instanceof NextResponse) return akun;
  if (!bolehCariMitra(akun)) return galat(403, "Akses ditolak.");

  const sp = req.nextUrl.searchParams;
  const admin = akun.role === "ADMIN";
  const semua = sp.get("semua") === "1";
  if (semua && !admin) return galat(403, "Unduh data hanya untuk Admin.");

  try {
    const db = getSupabaseAdmin();
    // Beban: kegiatan lapangan yang sedang berjalan hari ini.
    const hari = hariIni();
    const muatTugas = async () => {
      const berjalan = await ambilSemua<{ kegiatan_id: string }>((a, b) =>
        db
          .from("kegiatan")
          .select("kegiatan_id")
          .eq("tipe_kegiatan", "LAPANGAN")
          .neq("status_kegiatan", "ARSIP")
          .lte("tgl_mulai", hari)
          .gte("tgl_selesai", hari)
          .order("kegiatan_id")
          .range(a, b),
      );
      const tugas = new Map<string, Set<string>>();
      for (const ids of potong(berjalan.map((k) => k.kegiatan_id), 50)) {
        const baris = await ambilSemua<{ user_id: string; kegiatan_id: string }>((a, b) =>
          db.from("penugasan_petugas").select("user_id, kegiatan_id").in("kegiatan_id", ids).order("tugas_id").range(a, b),
        );
        for (const t of baris) tugas.set(t.user_id, (tugas.get(t.user_id) ?? new Set()).add(t.kegiatan_id));
      }
      return tugas;
    };

    // Keempatnya tidak saling bergantung: jalankan bersamaan.
    const [users, profil, skor, tugas] = await Promise.all([
      ambilSemua<{ user_id: string; id_pegawai: string; nama_lengkap: string }>((a, b) =>
        db
          .from("users")
          .select("user_id, id_pegawai, nama_lengkap")
          .eq("status_pegawai", "MITRA")
          .eq("is_aktif", true)
          .order("nama_lengkap")
          .order("user_id")
          .range(a, b),
      ),
      // Hanya profil mitra aktif.
      ambilSemua<Profil>((a, b) =>
        db
          .from("mitra_profil")
          .select("user_id, domisili_dalam, kec_nama, desa_nama, kab_nama, tgl_lahir, jenis_kelamin, pendidikan, posisi, users!inner(user_id)")
          .eq("users.status_pegawai", "MITRA")
          .eq("users.is_aktif", true)
          .order("user_id")
          .range(a, b),
      ),
      ambilSemua<SkorMitra & { dinilai_id: string }>((a, b) =>
        db.from("penilaian_header").select("kegiatan_id, dinilai_id, kategori, skor_rata_rata").order("nilai_id").range(a, b),
      ),
      muatTugas(),
    ]);

    const petaProfil = new Map(profil.map((p) => [p.user_id, p]));
    const petaSkor = new Map<string, SkorMitra[]>();
    for (const s of skor) petaSkor.set(s.dinilai_id, [...(petaSkor.get(s.dinilai_id) ?? []), s]);

    const q = (sp.get("q") ?? "").trim().toLowerCase();
    const dalam = sp.get("dalam");
    const kec = sp.get("kec")?.toUpperCase();
    const desa = sp.get("desa")?.toUpperCase();
    const didik = sp.get("pendidikan")?.split(",").filter(Boolean);
    const jk = sp.get("jk");
    const posisi = sp.get("posisi");
    const min = Number(sp.get("umur_min")) || null;
    const maks = Number(sp.get("umur_max")) || null;
    const bebas = sp.get("bebas") === "1";
    const nilai = sp.get("nilai");

    const hasil = users.flatMap((u) => {
      const p = petaProfil.get(u.user_id);
      const umur = hitungUmur(p?.tgl_lahir ?? null, hari);
      const bertugas = tugas.get(u.user_id)?.size ?? 0;
      if (q && !u.nama_lengkap.toLowerCase().includes(q) && !(admin && u.id_pegawai.toLowerCase().includes(q))) return [];
      if (dalam === "ya" && p?.domisili_dalam !== true) return [];
      if (dalam === "tidak" && p?.domisili_dalam !== false) return [];
      if (kec && p?.kec_nama !== kec) return [];
      if (desa && p?.desa_nama !== desa) return [];
      if (didik?.length && !(p?.pendidikan && didik.includes(p.pendidikan))) return [];
      if (jk && p?.jenis_kelamin !== jk) return [];
      if (posisi && !p?.posisi?.toLowerCase().includes(posisi.toLowerCase())) return [];
      if (min !== null && (umur === null || umur < min)) return [];
      if (maks !== null && (umur === null || umur > maks)) return [];
      if (bebas && bertugas > 0) return [];
      const nilaiMitra = hitungNilaiMitra(petaSkor.get(u.user_id) ?? []);
      if (nilai === "belum" && nilaiMitra.gabungan) return [];
      if (Number(nilai) > 0 && !(nilaiMitra.gabungan && nilaiMitra.gabungan.rata >= Number(nilai))) return [];
      return [{
        user_id: u.user_id,
        ...(admin ? { id_pegawai: u.id_pegawai } : {}),
        nama: u.nama_lengkap,
        umur,
        jenis_kelamin: p?.jenis_kelamin ?? null,
        pendidikan: p?.pendidikan ?? null,
        kab_nama: p?.kab_nama ?? null,
        kec_nama: p?.kec_nama ?? null,
        desa_nama: p?.desa_nama ?? null,
        posisi: p?.posisi ?? null,
        sedang_bertugas: bertugas,
        nilai: nilaiMitra,
      }];
    });

    if (sp.get("urut") === "nilai") {
      hasil.sort((a, b) => (b.nilai.gabungan?.rata ?? -1) - (a.nilai.gabungan?.rata ?? -1) || (b.nilai.gabungan?.jumlah_kegiatan ?? 0) - (a.nilai.gabungan?.jumlah_kegiatan ?? 0) || a.nama.localeCompare(b.nama, "id"));
    }

    const page = Math.max(1, Number(sp.get("page")) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(sp.get("pageSize")) || 25));
    const items = semua ? hasil : hasil.slice((page - 1) * pageSize, page * pageSize);
    return NextResponse.json({ ok: true, items, total: hasil.length, page, pageSize });
  } catch (e) {
    console.error("[api/mitra]", e);
    return galat(500, "Gagal memuat daftar mitra.");
  }
}
