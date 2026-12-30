/** Aturan murni penutupan kegiatan (aman di client & server). */
export const MIN_ALASAN = 5;
export const MAKS_ALASAN = 500;

export interface TahapBelum {
  tahap: number;
  nama: string;
  persen: number | null;
  kurang: string[];
}
export interface CatatanSelesai {
  oleh: string;
  pada: string;
  persen: number | null;
  tahap: (TahapBelum & { alasan: string })[];
}
export interface InfoSelesai {
  status: string;
  persen: number | null;
  tahap: TahapBelum[];
  menunggu: number;
  catatan: CatatanSelesai | null;
}

/** Setiap tahap yang belum lengkap wajib punya alasan. */
export function periksaAlasan(tahap: TahapBelum[], mentah: unknown): { tahap: CatatanSelesai["tahap"]; galat: string | null } {
  const isi = (mentah && typeof mentah === "object" ? mentah : {}) as Record<string, unknown>;
  const hasil: CatatanSelesai["tahap"] = [];
  for (const t of tahap) {
    const v = isi[String(t.tahap)];
    const alasan = typeof v === "string" ? v.trim() : "";
    if (alasan.length < MIN_ALASAN || alasan.length > MAKS_ALASAN) {
      return { tahap: [], galat: `Alasan untuk tahap ${t.tahap} (${t.nama}) wajib diisi, ${MIN_ALASAN}–${MAKS_ALASAN} karakter.` };
    }
    hasil.push({ ...t, alasan });
  }
  return { tahap: hasil, galat: null };
}
