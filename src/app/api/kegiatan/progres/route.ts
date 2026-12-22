import { NextRequest, NextResponse } from "next/server";
import { getKegiatanHak, requireSession, filterCakupanDesktop } from "@/lib/auth";
import { getSupabaseAdmin } from "@/lib/supabase";
import { ambilProgresKegiatan } from "@/lib/progres-data";
import { idPengguna } from "@/lib/supabase-util";
import { RE_UUID } from "@/lib/validators";

/**
 * P3.3 — GET /api/kegiatan/progres?ids=<uuid>,<uuid>,...  (maks 20 id)
 * -> { items: { [kegiatan_id]: ProgresKegiatan } }
 * Id yang tidak ada / tidak berhak dilihat dilewati begitu saja (tidak bocor keberadaannya).
 */

const MAKS_ID = 20;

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
    const cek = await Promise.all(ids.map(async (id) => ((await getKegiatanHak(userId, id)) ? id : null)));
    let boleh = cek.filter((x): x is string => !!x);
    const cakupan = await filterCakupanDesktop(userId); // RL.2
    if (cakupan !== null && boleh.length) {
      const { data, error } = await getSupabaseAdmin().from("kegiatan").select("kegiatan_id").in("kegiatan_id", boleh).or(cakupan);
      if (error) throw new Error(error.message);
      boleh = (data ?? []).map((r) => String(r.kegiatan_id));
    }
    const items = await ambilProgresKegiatan(boleh);
    return NextResponse.json({ items });
  } catch (e) {
    console.error("[kegiatan/progres]", e);
    return NextResponse.json({ ok: false, error: "Gagal menghitung progres kegiatan." }, { status: 500 });
  }
}
