// PL.5 — Ringkasan pulsa milik sendiri: {items: [{kegiatan_id, nama_kegiatan, termin, sudah}], perlu}.
// Item = termin yang sudah ditandai dikirim dan saya penerimanya, atau saya sudah punya foto. ARSIP dilewati.
import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth";
import { getSupabaseAdmin } from "@/lib/supabase";
import { ambilSemua, potong } from "@/lib/supabase-util";
import { TERMIN_PULSA, dikirimPada, hitungWajib, pengaturanTermin } from "@/lib/pulsa";

export async function GET() {
  let userId: string;
  try {
    userId = (await requireSession()).userId;
  } catch {
    return NextResponse.json({ error: "Sesi berakhir. Silakan login ulang." }, { status: 401 });
  }
  try {
    const db = getSupabaseAdmin();
    const [tugas, { data: saya, error: eSaya }] = await Promise.all([
      ambilSemua<{ kegiatan_id: string; user_id: string; status_tugas: string | null }>((a, b) =>
        db.from("penugasan_petugas").select("tugas_id, kegiatan_id, user_id, status_tugas").eq("user_id", userId).order("tugas_id").range(a, b),
      ),
      db.from("users").select("status_pegawai").eq("user_id", userId).single(),
    ]);
    if (eSaya) throw eSaya;
    const pegawai = new Map([[userId, String(saya.status_pegawai)]]);

    const items: { kegiatan_id: string; nama_kegiatan: string; termin: string; sudah: boolean }[] = [];
    for (const bagian of potong(Array.from(new Set(tugas.map((t) => t.kegiatan_id))), 100)) {
      const [kg, manual, bukti] = await Promise.all([
        db.from("kegiatan").select("*").in("kegiatan_id", bagian).neq("status_kegiatan", "ARSIP").or("pulsa_pelatihan.eq.true,pulsa_lapangan.eq.true"),
        db.from("pulsa_peserta").select("kegiatan_id, termin, ikut").eq("user_id", userId).in("kegiatan_id", bagian),
        db.from("pulsa_bukti").select("kegiatan_id, termin").eq("user_id", userId).in("kegiatan_id", bagian),
      ]);
      const error = kg.error ?? manual.error ?? bukti.error;
      if (error) throw error;
      for (const k of kg.data ?? []) {
        for (const termin of TERMIN_PULSA) {
          const set = pengaturanTermin(k, termin);
          if (!set.aktif) continue;
          const id = String(k.kegiatan_id);
          const sudah = !!bukti.data?.some((f) => f.kegiatan_id === id && f.termin === termin);
          const m = manual.data?.find((x) => x.kegiatan_id === id && x.termin === termin);
          const wajib = hitungWajib(set, tugas.filter((t) => t.kegiatan_id === id), pegawai, new Map(m ? [[userId, m.ikut === true]] : []));
          if (sudah || (dikirimPada(k, termin) && wajib.has(userId))) {
            items.push({ kegiatan_id: id, nama_kegiatan: String(k.nama_kegiatan), termin, sudah });
          }
        }
      }
    }
    return NextResponse.json({ items, perlu: items.filter((i) => !i.sudah).length });
  } catch (e) {
    console.error("[petugas/pulsa]", e);
    return NextResponse.json({ error: "Gagal memuat data pulsa." }, { status: 500 });
  }
}
