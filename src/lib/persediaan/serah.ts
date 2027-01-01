import "server-only";
import { NextResponse } from "next/server";
import type { AksesPersediaan } from "@/lib/persediaan/akses";
import { galat, wajibAkses } from "@/lib/persediaan/permintaan";
import { getSupabaseAdmin } from "@/lib/supabase";
import { ambilSemua, potong } from "@/lib/supabase-util";

/** Pembantu route /api/persediaan/serah. Hanya pengelola dan Admin. */
export async function wajibPengelola(): Promise<AksesPersediaan | NextResponse> {
  const akses = await wajibAkses();
  if (akses instanceof NextResponse) return akses;
  return akses.pengelola ? akses : galat("Khusus pengelola persediaan.", 403);
}

/** Per barang: stok siap pakai dan total yang diminta semua pengajuan DIAJUKAN. */
export async function stokDanMenunggu(barangIds: string[]) {
  const sb = getSupabaseAdmin();
  const stok = new Map<string, number>();
  const menunggu = new Map<string, number>();
  for (const ids of potong([...new Set(barangIds)], 100)) {
    const [s, m] = await Promise.all([
      ambilSemua<{ barang_id: string; sisa: number }>((a, b) =>
        sb.from("stok_masuk").select("barang_id, sisa").in("barang_id", ids).gt("sisa", 0).order("stok_id").range(a, b),
      ),
      ambilSemua<{ barang_id: string; jumlah_diminta: number }>((a, b) =>
        sb.from("permintaan_item").select("barang_id, jumlah_diminta, permintaan!inner(status)")
          .in("barang_id", ids).eq("permintaan.status", "DIAJUKAN").order("item_id").range(a, b),
      ),
    ]);
    for (const x of s) stok.set(x.barang_id, (stok.get(x.barang_id) ?? 0) + x.sisa);
    for (const x of m) menunggu.set(x.barang_id, (menunggu.get(x.barang_id) ?? 0) + x.jumlah_diminta);
  }
  return { stok, menunggu };
}

/** Per barang: total yang diminta semua pengajuan DIAJUKAN, kecuali satu pengajuan (yang sedang diubah). */
export async function jumlahDiajukan(kecuali?: string | null) {
  const sb = getSupabaseAdmin();
  const baris = await ambilSemua<{ barang_id: string; jumlah_diminta: number; permintaan_id: string }>((a, b) =>
    sb.from("permintaan_item").select("barang_id, jumlah_diminta, permintaan_id, permintaan!inner(status)")
      .eq("permintaan.status", "DIAJUKAN").order("item_id").range(a, b),
  );
  const total = new Map<string, number>();
  for (const x of baris) {
    if (x.permintaan_id !== kecuali) total.set(x.barang_id, (total.get(x.barang_id) ?? 0) + x.jumlah_diminta);
  }
  return total;
}

/** Validasi isian stok. Tanggal: YYYY-MM-DD, tidak di masa depan (WIB). */
const hariIniWib = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(new Date());

export function tanggalSah(v: unknown): v is string {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v && v >= "2000-01-01" && v <= hariIniWib();
}

export const bulat = (v: unknown, min: number, maks: number): v is number =>
  typeof v === "number" && Number.isInteger(v) && v >= min && v <= maks;

/** Nama orang yang membatalkan; null bila tidak tercatat atau tidak ditemukan. */
export async function namaPembatal(userId: string | null): Promise<string | null> {
  if (!userId) return null;
  const { data, error } = await getSupabaseAdmin().from("users").select("nama_lengkap").eq("user_id", userId).maybeSingle();
  if (error) console.error("[persediaan] nama pembatal", error);
  return data?.nama_lengkap ?? null;
}
