import "server-only";
import { getSupabaseAdmin } from "@/lib/supabase";
import { formatKode, nomorBerikutKode } from "@/lib/kegiatan-duplikasi";

/**
 * P3.4 — Logika pembuatan kegiatan baru yang dipakai bersama `POST /api/kegiatan`
 * dan `POST /api/kegiatan/[id]/duplikasi` (dipindahkan dari api/kegiatan/route.ts, tanpa perubahan perilaku).
 */

/** Tahun Aktif dari pengaturan_instansi; bila belum valid, tahun berjalan (WIB). */
export async function ambilTahunAktif(): Promise<number> {
  const { data } = await getSupabaseAdmin().from("pengaturan_instansi").select("tahun_aktif").eq("id", 1).maybeSingle();
  const t = Number(data?.tahun_aktif);
  if (Number.isInteger(t) && t >= 2000 && t <= 2100) return t;
  return Number(new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta", year: "numeric" }).format(new Date()));
}

export function prefixKode(tipe: string): string {
  return tipe === "LAPANGAN" ? "LP" : "RR";
}

/** Kode otomatis `LP|RR-<tahun>-NNN` (nomor berikutnya). Bentrok unik ditangani pemanggil (coba ulang). */
export async function buatKodeOtomatis(tipe: string, tahun: number): Promise<string> {
  const awal = `${prefixKode(tipe)}-${tahun}-`;
  const { data } = await getSupabaseAdmin().from("kegiatan").select("kode_kegiatan").like("kode_kegiatan", `${awal}%`);
  return formatKode(awal, nomorBerikutKode((data ?? []).map((r) => String(r.kode_kegiatan)), awal));
}
