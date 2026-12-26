import { NextRequest, NextResponse } from "next/server";
import { getAkunAktif, getKegiatanHak, requireSession, filterCakupanDesktop } from "@/lib/auth";
import { getSupabaseAdmin } from "@/lib/supabase";
import { ambilProgresKegiatan } from "@/lib/progres-data";
import { idPengguna } from "@/lib/supabase-util";
import { RE_UUID } from "@/lib/validators";

/**
 * P3.3 — GET /api/kegiatan/progres?ids=<uuid>,<uuid>,...  (maks 20 id)
 * -> { items: { [kegiatan_id]: ProgresKegiatan } }
 * A3: `&menunggu=1` menambah { menunggu: { [kegiatan_id]: jumlah } } = laporan perjadin DIAJUKAN yang bisa disetujui pemanggil.
 * Id yang tidak ada / tidak berhak dilihat dilewati begitu saja (tidak bocor keberadaannya).
 */

const MAKS_ID = 20;

/** Sama dengan `aksi_verifikasi` berisi SETUJUI di GET perjadin: status DIAJUKAN, pengelola, kegiatan Lapangan aktif bertranslok. */
async function hitungMenunggu(h: Awaited<ReturnType<typeof getKegiatanHak>>): Promise<number> {
  // bisaUbah sudah false untuk Viewer dan kegiatan ARSIP.
  if (!h || !h.hak.bisaUbah || h.kegiatan.tipe_kegiatan !== "LAPANGAN" || h.kegiatan.ada_translok === false) return 0;
  const { count, error } = await getSupabaseAdmin()
    .from("laporan_perjadin")
    .select("perjadin_id", { count: "exact", head: true })
    .eq("kegiatan_id", String(h.kegiatan.kegiatan_id))
    .eq("status_laporan", "DIAJUKAN");
  if (error) throw new Error(error.message);
  return count ?? 0;
}

export async function GET(req: NextRequest) {
  let sesi;
  try {
    sesi = await requireSession();
  } catch (e) {
    const pesan = e instanceof Error ? e.message : "";
    if (pesan === "MUST_CHANGE_PASSWORD") {
      return NextResponse.json({ ok: false, error: "Anda harus mengganti password terlebih dahulu." }, { status: 403 });
    }
    return NextResponse.json({ ok: false, error: "Sesi berakhir. Silakan login ulang." }, { status: 401 });
  }
  const userId = idPengguna(sesi);
  if (!userId) return NextResponse.json({ ok: false, error: "Sesi tidak valid." }, { status: 401 });

  const mentah = (req.nextUrl.searchParams.get("ids") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  const ids = Array.from(new Set(mentah));
  if (ids.length === 0) return NextResponse.json({ ok: false, error: "Parameter ids wajib diisi." }, { status: 422 });
  if (ids.length > MAKS_ID) return NextResponse.json({ ok: false, error: `Maksimal ${MAKS_ID} kegiatan per permintaan.` }, { status: 422 });
  if (ids.some((x) => !RE_UUID.test(x))) return NextResponse.json({ ok: false, error: "Format id kegiatan tidak valid." }, { status: 422 });

  try {
    const akun = getAkunAktif(userId); // A2: dibaca sekali untuk semua id
    const [cek, cakupan] = await Promise.all([
      Promise.all(ids.map((id) => getKegiatanHak(userId, id, akun))),
      filterCakupanDesktop(userId), // RL.2
    ]);
    let boleh = ids.filter((_, i) => !!cek[i]);
    if (cakupan !== null && boleh.length) {
      const { data, error } = await getSupabaseAdmin().from("kegiatan").select("kegiatan_id").in("kegiatan_id", boleh).or(cakupan);
      if (error) throw new Error(error.message);
      boleh = (data ?? []).map((r) => String(r.kegiatan_id));
    }
    const mintaMenunggu = req.nextUrl.searchParams.get("menunggu") === "1";
    const [items, menunggu] = await Promise.all([
      ambilProgresKegiatan(boleh),
      mintaMenunggu
        ? Promise.all(boleh.map(async (id) => [id, await hitungMenunggu(cek[ids.indexOf(id)])] as const)).then(Object.fromEntries)
        : undefined,
    ]);
    return NextResponse.json({ items, menunggu });
  } catch (e) {
    console.error("[kegiatan/progres]", e);
    return NextResponse.json({ ok: false, error: "Gagal menghitung progres kegiatan." }, { status: 500 });
  }
}
