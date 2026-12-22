// PL.2 — Kegiatan berpulsa tempat saya punya penugasan (penerima dicek lagi per kegiatan).
import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth";
import { getSupabaseAdmin } from "@/lib/supabase";
import { ambilSemua, potong } from "@/lib/supabase-util";

export async function GET() {
  let userId: string;
  try {
    userId = (await requireSession()).userId;
  } catch {
    return NextResponse.json({ error: "Sesi berakhir. Silakan login ulang." }, { status: 401 });
  }
  try {
    const db = getSupabaseAdmin();
    const tugas = await ambilSemua<{ kegiatan_id: string }>((a, b) =>
      db.from("penugasan_petugas").select("tugas_id, kegiatan_id").eq("user_id", userId).order("tugas_id").range(a, b),
    );
    const items: { kegiatan_id: string; nama_kegiatan: string }[] = [];
    for (const bagian of potong(Array.from(new Set(tugas.map((t) => t.kegiatan_id))), 100)) {
      const { data, error } = await db
        .from("kegiatan")
        .select("kegiatan_id, nama_kegiatan")
        .in("kegiatan_id", bagian)
        .neq("status_kegiatan", "ARSIP")
        .or("pulsa_pelatihan.eq.true,pulsa_lapangan.eq.true");
      if (error) throw error;
      items.push(...(data ?? []));
    }
    return NextResponse.json({ items });
  } catch (e) {
    console.error("[petugas/pulsa]", e);
    return NextResponse.json({ error: "Gagal memuat data pulsa." }, { status: 500 });
  }
}
