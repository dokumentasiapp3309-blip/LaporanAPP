// 12.x — Penjaga akses & pembacaan bersama untuk route Updating SLS (server-only).
import "server-only";
import { NextResponse } from "next/server";
import { getKegiatanHak } from "@/lib/auth";
import { ambilSesi, galat } from "@/lib/perjadin-akses";
import { getSupabaseAdmin } from "@/lib/supabase";
import { ambilSemua, potong } from "@/lib/supabase-util";
import { RE_UUID } from "@/lib/validators";

const PERAN_PENGELOLA = ["Admin", "Ketua Tim", "Pembuat", "Operator"];

export type CtxUpdating = { params: Promise<{ id: string }> };

export interface KonteksUpdating {
  id: string;
  uid: string;
  arsip: boolean;
  pengelola: boolean;
  lihatSemua: boolean;
}

export interface BarisTugas {
  tugas_id: string;
  user_id: string;
  pengawas_id: string | null;
  status_tugas: string | null;
}

/** Sesi -> UUID -> hak lihat (404) -> Lapangan & updating aktif (409). */
export async function periksaUpdating(ctx: CtxUpdating): Promise<{ res: NextResponse } | { c: KonteksUpdating }> {
  const sesi = await ambilSesi();
  if ("res" in sesi) return sesi;
  const { id } = await ctx.params;
  if (!RE_UUID.test(id)) return { res: galat(404, "Kegiatan tidak ditemukan.") };
  const k = await getKegiatanHak(sesi.uid, id);
  if (!k) return { res: galat(404, "Kegiatan tidak ditemukan.") };
  if (k.kegiatan.tipe_kegiatan !== "LAPANGAN") return { res: galat(409, "Updating SLS hanya untuk kegiatan Lapangan.") };
  if (k.kegiatan.ada_updating !== true) return { res: galat(409, "Updating tidak diaktifkan untuk kegiatan ini.") };
  const viewer = k.isViewer && !k.isAdmin;
  const pengelola = !viewer && (k.isAdmin || k.hak.peranSaya.some((p) => PERAN_PENGELOLA.includes(p)));
  return { c: { id, uid: sesi.uid, arsip: k.kegiatan.status_kegiatan === "ARSIP", pengelola, lihatSemua: pengelola || viewer } };
}

/** Penolakan bersama untuk tindakan membagi SLS. */
export function tolakKelola(c: KonteksUpdating): NextResponse | null {
  if (!c.pengelola) return galat(403, "Hanya pengelola kegiatan yang dapat membagi SLS.");
  if (c.arsip) return galat(409, "Kegiatan sudah diarsipkan.");
  return null;
}

export async function ambilTugas(kegiatanId: string): Promise<BarisTugas[]> {
  const sb = getSupabaseAdmin();
  return ambilSemua<BarisTugas>((a, b) =>
    sb.from("penugasan_petugas").select("tugas_id, user_id, pengawas_id, status_tugas").eq("kegiatan_id", kegiatanId).order("tugas_id").range(a, b),
  );
}

/** Baca tabel rujukan per potongan id -> Map(id, baris). */
export async function petaBaris(tabel: string, kunci: string, kolom: string, ids: (string | null | undefined)[]) {
  const sb = getSupabaseAdmin();
  const hasil = new Map<string, Record<string, string | null>>();
  const unik = Array.from(new Set(ids.filter((x): x is string => !!x)));
  // Paling banyak 5 permintaan bersamaan.
  for (const kelompok of potong(potong(unik, 100), 5)) {
    await Promise.all(
      kelompok.map(async (bagian) => {
        const { data, error } = await sb.from(tabel).select(`${kunci}, ${kolom}`).in(kunci, bagian);
        if (error) throw new Error(`${tabel}: ${error.message}`);
        for (const x of (data ?? []) as unknown as Record<string, string | null>[]) hasil.set(String(x[kunci]), x);
      }),
    );
  }
  return hasil;
}

/** SLS yang sudah punya sampel pada kegiatan ini: tidak boleh dipindah atau dibatalkan pembagiannya. */
export async function slsBersampel(kegiatanId: string, ids: string[]): Promise<Set<string>> {
  const sb = getSupabaseAdmin();
  const hasil = new Set<string>();
  for (const bagian of potong(ids, 100)) {
    const rows = await ambilSemua<{ id_sub_sls: string }>((a, b) =>
      sb.from("sampel_lapangan").select("id_sub_sls").eq("kegiatan_id", kegiatanId).in("id_sub_sls", bagian).order("sampel_id").range(a, b),
    );
    for (const x of rows) hasil.add(x.id_sub_sls);
  }
  return hasil;
}
