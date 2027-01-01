import { connection, NextResponse } from "next/server";
import { requireSession } from "@/lib/auth";
import { getSupabaseAdmin } from "@/lib/supabase";
import { adalahMitra } from "@/lib/mitra-data";

/** Tautan aktif untuk menu "Aplikasi lain". Hanya ASN; mitra mendapat daftar kosong. */
export async function GET() {
  await connection(); // di luar try: penghentian prerender saat build tidak ikut dicatat sebagai galat
  try {
    const s = await requireSession();
    if (await adalahMitra(s.userId)) return NextResponse.json({ items: [] });
    const { data, error } = await getSupabaseAdmin().from("tautan_aplikasi").select("tautan_id, nama, url, keterangan").eq("is_aktif", true).order("urutan").order("nama");
    if (error) throw error;
    return NextResponse.json({ items: data ?? [] });
  } catch (e) {
    const m = e instanceof Error ? e.message : "";
    if (m === "UNAUTHORIZED" || m === "MUST_CHANGE_PASSWORD") return NextResponse.json({ items: [] }, { status: 401 });
    console.error("[tautan-aplikasi]", e);
    return NextResponse.json({ items: [] }, { status: 500 });
  }
}
