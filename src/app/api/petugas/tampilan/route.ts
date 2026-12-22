import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { verifySession } from "@/lib/auth";
import { idPengguna } from "@/lib/supabase-util";
import {
  TAMPILAN_COOKIE,
  TAMPILAN_MAX_AGE,
  ambilPeranTampilan,
  daftarPilihanTampilan,
  pilihTampilanDefault,
  tampilanValid,
} from "@/lib/tampilan";

/**
 * P5.1b/P5.3c — Menetapkan & membaca tampilan awal pengguna (Aturan 16, 19c).
 *  POST {}                                            -> otomatis (login): 1 pilihan = cookie dipasang; >1 pilihan = cookie dihapus,
 *                                                        respons `perluPilih: true` (login mengarahkan ke /tampilan)
 *  POST { tampilan: "petugas"|"pengawas"|"lengkap" }  -> pasang sesuai pilihan (pemilih / tombol ganti tampilan)
 *  GET                                                -> { ok, pilihan[], saat_ini }
 * Cookie hanya mengatur halaman awal, BUKAN hak akses (hak dicek per kegiatan di API).
 * Boleh dipanggil saat wajib ganti password (hanya perlu sesi).
 */
const galat = (error: string, status: number) => NextResponse.json({ ok: false, error }, { status });

export async function GET() {
  const sesi = await verifySession();
  const userId = idPengguna(sesi);
  if (!userId) return galat("Sesi berakhir. Silakan login ulang.", 401);
  try {
    const peran = await ambilPeranTampilan(userId);
    if (!peran) return galat("Akun tidak aktif.", 403);
    const store = await cookies();
    return NextResponse.json({
      ok: true,
      pilihan: daftarPilihanTampilan(peran),
      saat_ini: tampilanValid(store.get(TAMPILAN_COOKIE)?.value),
    });
  } catch (e) {
    console.error("[petugas/tampilan GET]", e);
    return galat("Gagal membaca pilihan tampilan.", 500);
  }
}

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
    const store = await cookies();
    const opsi = {
      httpOnly: false,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax" as const,
      path: "/",
      maxAge: TAMPILAN_MAX_AGE,
    };
    let tampilan = tampilanValid(((body ?? {}) as Record<string, unknown>).tampilan);
    if (!tampilan) {
      const peran = await ambilPeranTampilan(userId);
      if (!peran) return galat("Akun tidak aktif.", 403);
      const pilihan = daftarPilihanTampilan(peran);
      // RL.2: pemilih hanya untuk yang berhak desktop; USER biasa langsung ke mobile (ganti mode lewat menu Akun).
      if (pilihan.length > 1 && peran.pengelola) {
        store.delete(TAMPILAN_COOKIE);
        return NextResponse.json({ ok: true, tampilan: null, perluPilih: true, pilihan });
      }
      tampilan = pilihTampilanDefault(peran);
    }
    store.set(TAMPILAN_COOKIE, tampilan, opsi);
    return NextResponse.json({ ok: true, tampilan, perluPilih: false });
  } catch (e) {
    console.error("[petugas/tampilan]", e);
    return galat("Gagal menetapkan tampilan.", 500);
  }
}
