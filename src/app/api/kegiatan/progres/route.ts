import { NextRequest, NextResponse } from "next/server";
import { getKegiatanHakBanyak, requireSession, filterCakupanDesktop } from "@/lib/auth";
import { getSupabaseAdmin } from "@/lib/supabase";
import { ambilProgresKegiatan } from "@/lib/progres-data";
import { ambilSemua, idPengguna } from "@/lib/supabase-util";
import { RE_UUID } from "@/lib/validators";

/**
 * P3.3 — GET /api/kegiatan/progres?ids=<uuid>,<uuid>,...  (maks 20 id)
 * -> { items: { [kegiatan_id]: ProgresKegiatan } }
 * A3: `&menunggu=1` menambah { menunggu: { [kegiatan_id]: jumlah } } = laporan perjadin DIAJUKAN yang bisa disetujui pemanggil.
 * Id yang tidak ada / tidak berhak dilihat dilewati begitu saja (tidak bocor keberadaannya).
 */

const MAKS_ID = 20;

/** Sama dengan `aksi_verifikasi` berisi SETUJUI di GET perjadin: status DIAJUKAN, pengelola, kegiatan Lapangan aktif bertranslok. */
async function hitungMenunggu(boleh: string[], cek: Awaited<ReturnType<typeof getKegiatanHakBanyak>>): Promise<Record<string, number>> {
  const hasil: Record<string, number> = Object.fromEntries(boleh.map((id) => [id, 0]));
  // bisaUbah sudah false untuk Viewer dan kegiatan ARSIP.
  const ids = boleh.filter((id) => {
    const h = cek.get(id);
    return !!h && h.hak.bisaUbah && h.kegiatan.tipe_kegiatan === "LAPANGAN" && h.kegiatan.ada_translok !== false;
  });
  if (ids.length === 0) return hasil;
  const baris = await ambilSemua<{ kegiatan_id: string }>((a, b) =>
    getSupabaseAdmin().from("laporan_perjadin").select("kegiatan_id").in("kegiatan_id", ids).eq("status_laporan", "DIAJUKAN").order("perjadin_id").range(a, b),
  );
  for (const r of baris) hasil[r.kegiatan_id]++;
  return hasil;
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
    const [cek, cakupan] = await Promise.all([
      getKegiatanHakBanyak(userId, ids),
      filterCakupanDesktop(userId), // RL.2
    ]);
    let boleh = ids.filter((id) => cek.has(id));
    if (cakupan !== null && boleh.length) {
      const { data, error } = await getSupabaseAdmin().from("kegiatan").select("kegiatan_id").in("kegiatan_id", boleh).or(cakupan);
      if (error) throw new Error(error.message);
      boleh = (data ?? []).map((r) => String(r.kegiatan_id));
    }
    const mintaMenunggu = req.nextUrl.searchParams.get("menunggu") === "1";
    const [items, menunggu] = await Promise.all([
      ambilProgresKegiatan(boleh),
      mintaMenunggu ? hitungMenunggu(boleh, cek) : undefined,
    ]);
    return NextResponse.json({ items, menunggu });
  } catch (e) {
    console.error("[kegiatan/progres]", e);
    return NextResponse.json({ ok: false, error: "Gagal menghitung progres kegiatan." }, { status: 500 });
  }
}
