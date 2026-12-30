/** Aturan murni ringkasan dashboard (aman di client & server). */
export interface KegiatanRingkas {
  kegiatan_id: string;
  nama_kegiatan: string;
  ketua_tim_id: string | null;
  tgl_mulai: string;
  tgl_selesai: string;
  status_kegiatan: string;
}
export interface BarisKetua {
  id: string;
  nama: string;
  aktif: number;
  lewat: number;
  persen: number | null;
}
export interface Ringkasan {
  aktif: number;
  lewat: number;
  segera: number;
  totalMenunggu: number;
  menunggu: Record<string, number>;
  ketua: BarisKetua[];
}

export const BATAS_SEGERA_HARI = 7;

const hari = (t: string) => Date.parse(t.slice(0, 10)) / 86_400_000;

/**
 * "Berjalan" = status AKTIF dan hari ini di dalam periodenya; hanya ini yang masuk jumlah berjalan & rata progres.
 * "Lewat tenggat" = periode habis, belum SELESAI/ARSIP, dan progres belum 100%.
 */
export function susunRingkasan(
  kegiatan: KegiatanRingkas[],
  persen: Record<string, number | null>,
  menunggu: Record<string, number>,
  namaKetua: Record<string, string>,
  hariIni: string,
): Ringkasan {
  const hasil: Ringkasan = { aktif: 0, lewat: 0, segera: 0, totalMenunggu: 0, menunggu, ketua: [] };
  const perKetua = new Map<string, BarisKetua & { jumlah: number; n: number }>();
  for (const k of kegiatan) {
    const tunggu = menunggu[k.kegiatan_id] ?? 0;
    hasil.totalMenunggu += tunggu;
    const terbuka = k.status_kegiatan !== "SELESAI" && k.status_kegiatan !== "ARSIP";
    const sisa = hari(k.tgl_selesai) - hari(hariIni);
    const p = persen[k.kegiatan_id] ?? null;
    const nama = (k.ketua_tim_id && namaKetua[k.ketua_tim_id]) || "-";
    const lewat = terbuka && sisa < 0 && p !== 100;
    const berjalan = k.status_kegiatan === "AKTIF" && sisa >= 0 && hari(k.tgl_mulai) <= hari(hariIni);
    const segera = terbuka && sisa >= 0 && sisa <= BATAS_SEGERA_HARI;
    if (berjalan) hasil.aktif++;
    if (lewat) hasil.lewat++;
    if (segera) hasil.segera++;
    if ((berjalan || lewat) && k.ketua_tim_id) {
      const b = perKetua.get(k.ketua_tim_id) ?? { id: k.ketua_tim_id, nama, aktif: 0, lewat: 0, persen: null, jumlah: 0, n: 0 };
      if (berjalan) b.aktif++;
      if (lewat) b.lewat++;
      if (berjalan && p !== null) {
        b.jumlah += p;
        b.n++;
      }
      perKetua.set(k.ketua_tim_id, b);
    }
  }
  hasil.ketua = Array.from(perKetua.values())
    .map(({ jumlah, n, ...b }) => ({ ...b, persen: n ? Math.round(jumlah / n) : null }))
    .sort((a, b) => b.lewat - a.lewat || a.nama.localeCompare(b.nama, "id"));
  return hasil;
}
