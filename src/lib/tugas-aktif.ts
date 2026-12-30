import "server-only";
import { getSupabaseAdmin } from "@/lib/supabase";
import { ambilSemua } from "@/lib/supabase-util";

/** Tugas seseorang di kegiatan yang belum diarsipkan (jumlah kegiatan per peran). */
export interface TugasAktif {
  ketuaTim: number;
  operator: number;
  petugas: number;
  pengawas: number;
  /** Jumlah kegiatan unik. */
  total: number;
}

type Baris = { kegiatan_id: string };

export async function tugasAktif(userId: string): Promise<TugasAktif> {
  const db = getSupabaseAdmin();
  const [ktUtama, peran, ptg, pws] = await Promise.all([
    ambilSemua<Baris>((a, b) => db.from("kegiatan").select("kegiatan_id").eq("ketua_tim_id", userId).order("kegiatan_id").range(a, b)),
    ambilSemua<Baris & { peran: string }>((a, b) => db.from("kegiatan_role").select("kegiatan_id, peran").eq("user_id", userId).in("peran", ["KETUA_TIM", "OPERATOR"]).order("id").range(a, b)),
    ambilSemua<Baris>((a, b) => db.from("penugasan_petugas").select("kegiatan_id").eq("user_id", userId).order("tugas_id").range(a, b)),
    ambilSemua<Baris>((a, b) => db.from("penugasan_petugas").select("kegiatan_id").eq("pengawas_id", userId).order("tugas_id").range(a, b)),
  ]);
  const kt = [...ktUtama, ...peran.filter((x) => x.peran === "KETUA_TIM")];
  const op = peran.filter((x) => x.peran === "OPERATOR");

  const semua = [...new Set([...kt, ...op, ...ptg, ...pws].map((x) => x.kegiatan_id))];
  const aktif = new Set<string>();
  for (let i = 0; i < semua.length; i += 200) {
    const { data, error } = await db
      .from("kegiatan")
      .select("kegiatan_id")
      .in("kegiatan_id", semua.slice(i, i + 200))
      .neq("status_kegiatan", "ARSIP");
    if (error) throw new Error(error.message);
    for (const k of data ?? []) aktif.add(k.kegiatan_id as string);
  }

  const hitung = (rows: Baris[]) => new Set(rows.map((x) => x.kegiatan_id).filter((id) => aktif.has(id))).size;
  return { ketuaTim: hitung(kt), operator: hitung(op), petugas: hitung(ptg), pengawas: hitung(pws), total: aktif.size };
}
