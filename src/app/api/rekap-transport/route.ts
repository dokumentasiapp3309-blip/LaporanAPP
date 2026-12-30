import { NextRequest, NextResponse } from "next/server";
import { getAkunAktif, requireSession } from "@/lib/auth";
import { exportRekapTransportExcel } from "@/lib/excel";
import { STATUS_DIHITUNG, type DataRekapTransport } from "@/lib/rekap-transport";
import { getSupabaseAdmin } from "@/lib/supabase";
import { ambilSemua, idPengguna, potong } from "@/lib/supabase-util";

const galat = (status: number, error: string) => NextResponse.json({ ok: false, error }, { status });

/** GET ?tahun=2026[&format=xlsx] — hanya Admin & Viewer. Tidak memuat nominal. */
export async function GET(req: NextRequest) {
  let userId: string | null;
  try {
    userId = idPengguna(await requireSession());
  } catch (e) {
    const pesan = e instanceof Error ? e.message : "";
    if (pesan === "MUST_CHANGE_PASSWORD") return galat(403, "Anda harus mengganti password terlebih dahulu.");
    return galat(401, "Sesi berakhir. Silakan login ulang.");
  }
  try {
    const akun = userId ? await getAkunAktif(userId) : null;
    if (!akun || (!akun.isAdmin && !akun.isViewer)) return galat(403, "Akses ditolak.");

    const tahun = Number(req.nextUrl.searchParams.get("tahun"));
    if (!Number.isInteger(tahun) || tahun < 2000 || tahun > 2100) return galat(422, "Tahun tidak valid.");

    const sb = getSupabaseAdmin();
    const laporan = await ambilSemua<{ user_id: string; kegiatan_id: string; tgl_berangkat: string; status_laporan: string }>((a, b) =>
      sb
        .from("laporan_perjadin")
        .select("user_id, kegiatan_id, tgl_berangkat, status_laporan")
        .in("status_laporan", [...STATUS_DIHITUNG])
        .gte("tgl_berangkat", `${tahun}-01-01`)
        .lt("tgl_berangkat", `${tahun + 1}-01-01`)
        .order("tgl_berangkat")
        .order("perjadin_id")
        .range(a, b),
    );

    const data: DataRekapTransport = {
      tahun,
      item: laporan.map((l) => ({ user_id: l.user_id, kegiatan_id: l.kegiatan_id, tgl_berangkat: String(l.tgl_berangkat).slice(0, 10), status: l.status_laporan })),
      petugas: {},
      kegiatan: {},
    };
    for (const ids of potong(Array.from(new Set(laporan.map((l) => l.user_id))), 100)) {
      const { data: rows, error } = await sb.from("users").select("user_id, nama_lengkap, status_pegawai").in("user_id", ids);
      if (error) throw new Error(error.message);
      for (const u of rows ?? []) data.petugas[String(u.user_id)] = { nama: String(u.nama_lengkap ?? ""), mitra: u.status_pegawai === "MITRA" };
    }
    for (const ids of potong(Array.from(new Set(laporan.map((l) => l.kegiatan_id))), 100)) {
      const { data: rows, error } = await sb.from("kegiatan").select("kegiatan_id, nama_kegiatan").in("kegiatan_id", ids);
      if (error) throw new Error(error.message);
      for (const k of rows ?? []) data.kegiatan[String(k.kegiatan_id)] = String(k.nama_kegiatan ?? "");
    }

    if (req.nextUrl.searchParams.get("format") === "xlsx") {
      return new NextResponse(new Uint8Array(exportRekapTransportExcel(data)), {
        headers: {
          "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "Content-Disposition": `attachment; filename="Rekap Transport ${tahun}.xlsx"`,
          "Cache-Control": "no-store",
        },
      });
    }
    return NextResponse.json({ ok: true, data });
  } catch (e) {
    console.error("[rekap-transport]", e);
    return galat(500, "Gagal memuat rekap transport.");
  }
}
