import { NextResponse } from "next/server";
import { kolomBelumLengkap, validasiProfil } from "@/lib/mitra";
import { akunMitraApi, ambilProfil, galat, simpanProfil, type Akun } from "@/lib/mitra-data";

/** "Profil Saya": user_id SELALU dari sesi, hanya status_pegawai MITRA. */
async function akunMitra(): Promise<Akun | NextResponse> {
  const a = await akunMitraApi();
  if (a instanceof NextResponse) return a;
  return a.status_pegawai === "MITRA" ? a : galat(403, "Profil hanya untuk Mitra.");
}

export async function GET() {
  const akun = await akunMitra();
  if (akun instanceof NextResponse) return akun;
  try {
    const profil = await ambilProfil(akun.userId);
    return NextResponse.json({ ok: true, profil, belum_lengkap: kolomBelumLengkap(profil) });
  } catch (e) {
    console.error("[api/mitra/profil]", e);
    return galat(500, "Gagal memuat profil.");
  }
}

export async function PUT(req: Request) {
  const akun = await akunMitra();
  if (akun instanceof NextResponse) return akun;
  try {
    const v = validasiProfil(await req.json().catch(() => null));
    if (!v.ok) return galat(400, v.errors.join(" "));
    const salah = await simpanProfil(akun.userId, v.data, true);
    if (salah) return galat(400, salah);
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("[api/mitra/profil PUT]", e);
    return galat(500, "Gagal menyimpan profil.");
  }
}
