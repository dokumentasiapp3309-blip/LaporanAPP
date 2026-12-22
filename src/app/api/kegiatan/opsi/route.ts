import { NextResponse } from "next/server";
import { getAkunAktif, requireSession } from "@/lib/auth";
import { getSupabaseAdmin } from "@/lib/supabase";

/**
 * P3.1 — Opsi dropdown form kegiatan (untuk semua user login).
 * GET -> {tahun_aktif, is_admin, anggaran[{anggaran_id, label_ringkas, program, akun}], users[{user_id, nama_lengkap, jabatan, status_pegawai}]}
 * Sengaja TIDAK mengirim id_pegawai (itu ID login): hanya nama & jabatan.
 */
export async function GET() {
  try {
    const s = await requireSession();
    const akun = await getAkunAktif(s.userId);
    if (!akun) return NextResponse.json({ error: "Akun tidak aktif." }, { status: 401 });

    const db = getSupabaseAdmin();
    const [inst, ang, usr] = await Promise.all([
      db.from("pengaturan_instansi").select("tahun_aktif").eq("id", 1).maybeSingle(),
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
      tahun_aktif: (inst.data?.tahun_aktif as number | undefined) ?? null,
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
