import { NextResponse, type NextRequest } from "next/server";
import { getAkunAktif, requireSession } from "@/lib/auth";
import { getSupabaseAdmin } from "@/lib/supabase";
import { ambilSemua, idPengguna, potong } from "@/lib/supabase-util";
import { susunRekapNilai, type HeaderNilai } from "@/lib/rekap-nilai";

/**
 * P7.2 — GET ?tab=aktif|arsip[&tahun=] : rekap nilai kegiatan LAPANGAN.
 * Admin/Viewer: semua kegiatan. Ketua Tim/Operator/pembuat: hanya miliknya. Selain itu 403
 * (orang yang dinilai tidak melihat nilainya, sama dengan P7.1).
 */

interface Keg {
  kegiatan_id: string;
  nama_kegiatan: string;
  tahun_anggaran: number;
  status_kegiatan: string;
  created_by: string | null;
  ketua_tim_id: string | null;
}

function galat(status: number, error: string) {
  return NextResponse.json({ ok: false, error }, { status });
}

export async function GET(req: NextRequest) {
  let uid: string | null;
  try {
    uid = idPengguna(await requireSession());
  } catch (e) {
    const pesan = e instanceof Error ? e.message : "";
    if (pesan === "FORBIDDEN" || pesan === "MUST_CHANGE_PASSWORD") return galat(403, "Akses ditolak.");
    return galat(401, "Silakan login kembali.");
  }
  if (!uid) return galat(401, "Silakan login kembali.");

  try {
    const akun = await getAkunAktif(uid);
    if (!akun) return galat(403, "Akses ditolak.");
    const sb = getSupabaseAdmin();
    const semua = akun.isAdmin || akun.isViewer;

    let keg = await ambilSemua<Keg>((a, b) =>
      sb
        .from("kegiatan")
        .select("kegiatan_id, nama_kegiatan, tahun_anggaran, status_kegiatan, created_by, ketua_tim_id")
        .eq("tipe_kegiatan", "LAPANGAN")
        .order("kegiatan_id")
        .range(a, b),
    );

    if (!semua) {
      const peran = await ambilSemua<{ kegiatan_id: string }>((a, b) =>
        sb
          .from("kegiatan_role")
          .select("kegiatan_id")
          .eq("user_id", uid as string)
          .in("peran", ["KETUA_TIM", "OPERATOR"])
          .order("id")
          .range(a, b),
      );
      const milik = new Set(peran.map((p) => p.kegiatan_id));
      keg = keg.filter((k) => k.created_by === uid || k.ketua_tim_id === uid || milik.has(k.kegiatan_id));
      if (keg.length === 0) return galat(403, "Rekap nilai hanya untuk pengelola kegiatan.");
    }

    const tab = req.nextUrl.searchParams.get("tab") === "arsip" ? "arsip" : "aktif";
    if (tab === "arsip") {
      const tahun = Number(req.nextUrl.searchParams.get("tahun") || 0);
      keg = keg.filter((k) => k.status_kegiatan === "ARSIP" && (!tahun || Number(k.tahun_anggaran) === tahun));
    } else {
      const { data, error } = await sb.from("pengaturan_instansi").select("tahun_aktif").eq("id", 1).maybeSingle();
      if (error) throw new Error(error.message);
      const aktif = Number(data?.tahun_aktif);
      keg = keg.filter((k) => k.status_kegiatan !== "ARSIP" && Number(k.tahun_anggaran) === aktif);
    }
    keg.sort((a, b) => a.nama_kegiatan.localeCompare(b.nama_kegiatan, "id"));

    const header: HeaderNilai[] = [];
    for (const ids of potong(keg.map((k) => k.kegiatan_id), 50)) {
      header.push(
        ...(await ambilSemua<HeaderNilai>((a, b) =>
          sb
            .from("penilaian_header")
            .select("kegiatan_id, dinilai_id, kategori, skor_rata_rata")
            .in("kegiatan_id", ids)
            .order("nilai_id")
            .range(a, b),
        )),
      );
    }

    const nama = new Map<string, string>();
    for (const ids of potong([...new Set(header.map((h) => h.dinilai_id))], 100)) {
      const { data, error } = await sb.from("users").select("user_id, nama_lengkap").in("user_id", ids);
      if (error) throw new Error(error.message);
      for (const u of (data ?? []) as { user_id: string; nama_lengkap: string }[]) nama.set(u.user_id, u.nama_lengkap);
    }

    return NextResponse.json({ ok: true, tab, ...susunRekapNilai(keg, header, nama) });
  } catch (e) {
    console.error("rekap nilai:", e);
    return galat(500, "Gagal memuat rekap nilai.");
  }
}
