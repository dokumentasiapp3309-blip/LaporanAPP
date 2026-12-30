/**
 * Rekap Transport: jumlah translok per petugas / per kegiatan, per bulan. Tanpa nominal.
 * Aturan murni (aman di client & server). 1 laporan perjalanan = 1 translok; bulan = tgl berangkat.
 */
export const STATUS_DIHITUNG = ["DIAJUKAN", "REVISI", "DISETUJUI"] as const;
export const NAMA_BULAN = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];

export interface ItemTranslok {
  user_id: string;
  kegiatan_id: string;
  tgl_berangkat: string; // YYYY-MM-DD
  status: string;
}
export interface DataRekapTransport {
  tahun: number;
  item: ItemTranslok[];
  petugas: Record<string, { nama: string; mitra: boolean }>;
  kegiatan: Record<string, string>;
}
export interface BarisMatriks {
  id: string;
  nama: string;
  mitra: boolean;
  bulan: number[]; // 12 angka
  total: number;
}

export const bulanDari = (tgl: string) => Number(tgl.slice(5, 7)) - 1;

/** Baris = petugas (ASN dulu, lalu mitra) atau kegiatan; urut nama. */
export function susunMatriks(d: DataRekapTransport, per: "petugas" | "kegiatan"): BarisMatriks[] {
  const peta = new Map<string, BarisMatriks>();
  for (const it of d.item) {
    const id = per === "petugas" ? it.user_id : it.kegiatan_id;
    let b = peta.get(id);
    if (!b) {
      const p = per === "petugas" ? d.petugas[id] : undefined;
      const nama = (per === "petugas" ? p?.nama : d.kegiatan[id]) || "(nama tidak ditemukan)";
      b = { id, nama, mitra: p?.mitra ?? false, bulan: Array<number>(12).fill(0), total: 0 };
      peta.set(id, b);
    }
    b.bulan[bulanDari(it.tgl_berangkat)]++;
    b.total++;
  }
  return Array.from(peta.values()).sort((a, b) => Number(a.mitra) - Number(b.mitra) || a.nama.localeCompare(b.nama, "id"));
}
