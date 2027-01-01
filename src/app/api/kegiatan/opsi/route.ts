import { connection, NextResponse } from "next/server";
import { bolehBuatKegiatan, filterCakupanDesktop, getAkunAktif, requireSession } from "@/lib/auth";
import { getSupabaseAdmin } from "@/lib/supabase";
import { ambilTahunAktif } from "@/lib/kegiatan-baru";

/**
 * P3.1 — Opsi dropdown form kegiatan (untuk semua user login).
 * GET -> {tahun_aktif, is_admin, anggaran[{anggaran_id, label_ringkas, program, akun}], users[{user_id, nama_lengkap, jabatan, status_pegawai}]}
 * Sengaja TIDAK mengirim id_pegawai (itu ID login): hanya nama & jabatan.
 */
export async function GET() {
  await connection(); // di luar try: penghentian prerender saat build tidak ikut dicatat sebagai galat
  try {
    const s = await requireSession();
    const akun = await getAkunAktif(s.userId);
    if (!akun) return NextResponse.json({ error: "Akun tidak aktif." }, { status: 401 });

    const db = getSupabaseAdmin();
    // Daftar pengguna & anggaran hanya untuk pengelola (Admin, Viewer, Ketua Tim, Operator).
    const cakupan = await filterCakupanDesktop(s.userId);
    let pengelola = cakupan === null || (await bolehBuatKegiatan(s.userId));
    if (!pengelola && cakupan) {
      const { count, error } = await db.from("kegiatan").select("kegiatan_id", { count: "exact", head: true }).or(cakupan);
      if (error) throw new Error(error.message);
      pengelola = !!count;
    }
    if (!pengelola) return NextResponse.json({ tahun_aktif: await ambilTahunAktif(), is_admin: false, anggaran: [], users: [] });

    const [tahunAktif, ang, usr] = await Promise.all([
      ambilTahunAktif(),
      db
        .from("master_anggaran")
        .select("anggaran_id, label_ringkas, program, akun")
        .eq("is_aktif", true)
        .order("label_ringkas", { ascending: true })
        .limit(1000),
      db
        .from("users")
        .select("user_id, nama_lengkap, jabatan, status_pegawai, role_global")
        .eq("is_aktif", true)
        .order("nama_lengkap", { ascending: true })
        .limit(5000),
    ]);
    if (ang.error || usr.error) {
      console.error("[GET /api/kegiatan/opsi]", ang.error ?? usr.error);
      return NextResponse.json({ error: "Gagal memuat pilihan form." }, { status: 500 });
    }
    return NextResponse.json({
      tahun_aktif: tahunAktif,
      is_admin: akun.isAdmin,
      anggaran: ang.data ?? [],
      // role_global tidak dikirim mentah; hanya penanda boleh dipilih sebagai Ketua Tim.
      users: (usr.data ?? []).map(({ role_global, ...u }) => ({ ...u, boleh_ketua: role_global === "KETUA_TIM" })),
    });
  } catch (e) {
    const m = e instanceof Error ? e.message : "";
    if (m === "UNAUTHORIZED") return NextResponse.json({ error: "Sesi berakhir. Silakan login ulang." }, { status: 401 });
    if (m === "MUST_CHANGE_PASSWORD") return NextResponse.json({ error: "Anda wajib mengganti password dulu." }, { status: 403 });
    console.error("[GET /api/kegiatan/opsi]", e);
    return NextResponse.json({ error: "Terjadi kesalahan server." }, { status: 500 });
  }
}
