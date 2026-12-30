import { NextResponse } from "next/server";
import { filterCakupanDesktop, getAkunAktif, getKegiatanHakBanyak, requireSession } from "@/lib/auth";
import { susunRingkasan, type KegiatanRingkas } from "@/lib/dashboard-ringkasan";
import { ambilProgresKegiatan } from "@/lib/progres-data";
import { getSupabaseAdmin } from "@/lib/supabase";
import { ambilSemua, idPengguna, potong } from "@/lib/supabase-util";
import { hariIniWIB } from "@/lib/tanggal";

/**
 * GET (baca saja) -> Ringkasan seluruh kegiatan Tahun Aktif (bukan arsip) sesuai cakupan desktop.
 * Jumlah "menunggu verifikasi": pengelola kegiatan DAN Viewer (hanya angka, tanpa aksi).
 */
export async function GET() {
  let userId: string | null;
  try {
    userId = idPengguna(await requireSession());
  } catch {
    return NextResponse.json({ error: "Sesi berakhir. Silakan login ulang." }, { status: 401 });
  }
  try {
    const akun = userId ? await getAkunAktif(userId) : null;
    if (!userId || !akun) return NextResponse.json({ error: "Akun tidak aktif." }, { status: 401 });

    const sb = getSupabaseAdmin();
    const [{ data: instansi, error: galatInstansi }, scope] = await Promise.all([
      sb.from("pengaturan_instansi").select("tahun_aktif").eq("id", 1).maybeSingle(),
      filterCakupanDesktop(userId),
    ]);
    if (galatInstansi) throw new Error(galatInstansi.message);

    type Baris = KegiatanRingkas & { tipe_kegiatan: string; ada_translok: boolean | null };
    const kegiatan = await ambilSemua<Baris>((a, b) => {
      let q = sb
        .from("kegiatan")
        .select("kegiatan_id, nama_kegiatan, ketua_tim_id, tgl_mulai, tgl_selesai, status_kegiatan, tipe_kegiatan, ada_translok")
        .eq("tahun_anggaran", Number(instansi?.tahun_aktif))
        .neq("status_kegiatan", "ARSIP");
      if (scope) q = q.or(scope);
      return q.order("kegiatan_id").range(a, b);
    });

    const persen: Record<string, number | null> = {};
    for (const ids of potong(kegiatan.map((k) => k.kegiatan_id), 50)) {
      for (const [id, p] of Object.entries(await ambilProgresKegiatan(ids))) persen[id] = p.persen_total;
    }

    const bertranslok = kegiatan.filter((k) => k.tipe_kegiatan === "LAPANGAN" && k.ada_translok !== false).map((k) => k.kegiatan_id);
    const menunggu: Record<string, number> = {};
    for (const ids of potong(bertranslok, 100)) {
      const hak = akun.isViewer ? null : await getKegiatanHakBanyak(userId, ids);
      const boleh = hak ? ids.filter((id) => hak.get(id)?.hak.bisaUbah) : ids;
      if (!boleh.length) continue;
      const laporan = await ambilSemua<{ kegiatan_id: string }>((a, b) =>
        sb.from("laporan_perjadin").select("kegiatan_id").in("kegiatan_id", boleh).eq("status_laporan", "DIAJUKAN").order("perjadin_id").range(a, b),
      );
      for (const l of laporan) menunggu[l.kegiatan_id] = (menunggu[l.kegiatan_id] ?? 0) + 1;
    }

    const namaKetua: Record<string, string> = {};
    for (const ids of potong(Array.from(new Set(kegiatan.map((k) => k.ketua_tim_id).filter((x): x is string => !!x))), 100)) {
      const { data, error } = await sb.from("users").select("user_id, nama_lengkap").in("user_id", ids);
      if (error) throw new Error(error.message);
      for (const u of data ?? []) namaKetua[String(u.user_id)] = String(u.nama_lengkap ?? "-");
    }

    return NextResponse.json(susunRingkasan(kegiatan, persen, menunggu, namaKetua, hariIniWIB()));
  } catch (e) {
    console.error("[kegiatan/ringkasan]", e);
    return NextResponse.json({ error: "Gagal memuat ringkasan." }, { status: 500 });
  }
}
