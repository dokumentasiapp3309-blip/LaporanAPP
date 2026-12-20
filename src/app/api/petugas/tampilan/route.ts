import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { verifySession } from "@/lib/auth";
import { idPengguna } from "@/lib/supabase-util";
import { TAMPILAN_COOKIE, TAMPILAN_MAX_AGE, ambilPeranTampilan, pilihTampilanDefault, tampilanValid } from "@/lib/tampilan";

/**
 * P5.1b — Menetapkan tampilan awal pengguna.
 *  POST {}                                 -> hitung otomatis (login) lalu pasang cookie `app_tampilan`
 *  POST { tampilan: "petugas"|"lengkap" }  -> pasang sesuai pilihan (tombol pindah tampilan)
 * -> { ok, tampilan }. Boleh dipanggil saat wajib ganti password (hanya perlu sesi), supaya pilihan sudah terpasang sebelum /ganti-password.
 */
const galat = (error: string, status: number) => NextResponse.json({ ok: false, error }, { status });

export async function POST(req: NextRequest) {
  const sesi = await verifySession();
  const userId = idPengguna(sesi);
  if (!userId) return galat("Sesi berakhir. Silakan login ulang.", 401);

  let body: unknown = {};
  try {
    const teks = await req.text();
    body = teks.trim() ? JSON.parse(teks) : {};
  } catch {
    return galat("Isi permintaan harus JSON.", 400);
  }

  try {
    let tampilan = tampilanValid(((body ?? {}) as Record<string, unknown>).tampilan);
    if (!tampilan) {
      const peran = await ambilPeranTampilan(userId);
      if (!peran) return galat("Akun tidak aktif.", 403);
      tampilan = pilihTampilanDefault(peran);
    }
    const store = await cookies();
    store.set(TAMPILAN_COOKIE, tampilan, {
      httpOnly: false,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: TAMPILAN_MAX_AGE,
    });
    return NextResponse.json({ ok: true, tampilan });
  } catch (e) {
    console.error("[petugas/tampilan]", e);
    return galat("Gagal menetapkan tampilan.", 500);
  }
}
