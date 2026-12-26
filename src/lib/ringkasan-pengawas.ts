/** Hitungan ringkasan Pengawas (murni): penilaian, laporan, dan status "lengkap" per kegiatan. */
import { hitungRekapPerjalanan } from "./perjadin";
import { daftarPetugasDinilai } from "./progres";

export interface TugasRingkas {
  tugas_id: string;
  user_id: string;
  pengawas_id: string | null;
  status_tugas: string;
  max_perjadin: number | null;
  sisa_ditutup_at: string | null;
}

export interface Hitung {
  selesai: number;
  total: number;
}
export interface RingkasanKegiatan {
  kegiatan_id: string;
  nama_kegiatan: string;
  tgl_mulai: string | null;
  tgl_selesai: string | null;
  peran: ("PENGAWAS" | "SUPERVISI")[];
  nilai: Hitung;
  /** null = translok nonaktif atau tidak ada jatah. */
  laporan_saya: (Hitung & { revisi: number }) | null;
  laporan_binaan: Hitung | null;
  perlu_nilai: number;
  perlu_alih: number;
}

/** Orang yang memang harus dinilai pemanggil: petugas binaan, ditambah pengawas bila ia Supervisor. Kunci "KATEGORI:user_id". */
export function sasaranWajib(uid: string, tugas: TugasRingkas[], asn: Set<string>, aktif: Set<string>): string[] {
  const hasil: string[] = [];
  if (aktif.has("PENILAIAN")) {
    const binaan = new Set(tugas.filter((t) => t.pengawas_id === uid).map((t) => t.user_id));
    for (const id of daftarPetugasDinilai(tugas.map((t) => ({ ...t, asn: asn.has(t.user_id) })))) {
      if (id !== uid && binaan.has(id)) hasil.push(`PENILAIAN:${id}`);
    }
  }
  if (aktif.has("SUPERVISI") && tugas.some((t) => t.user_id === uid && t.status_tugas === "SUPERVISI")) {
    const pengawas = new Set(tugas.map((t) => t.pengawas_id).filter((x): x is string => !!x && x !== uid && !asn.has(x)));
    for (const id of pengawas) hasil.push(`SUPERVISI:${id}`);
  }
  return hasil;
}

/** Jatah dikurangi yang ditandai tidak terealisasi; selesai = DISETUJUI. */
export function hitungLaporan(tugas: TugasRingkas[], status: Map<string, string[]>): (Hitung & { revisi: number }) | null {
  let total = 0;
  let selesai = 0;
  let revisi = 0;
  for (const t of tugas) {
    const milik = status.get(t.tugas_id) ?? [];
    const r = hitungRekapPerjalanan(Number(t.max_perjadin ?? 0), milik, !!t.sisa_ditutup_at);
    total += r.jatah - r.tidak;
    selesai += milik.filter((s) => s === "DISETUJUI").length;
    revisi += milik.filter((s) => s === "REVISI").length;
  }
  return total > 0 || revisi > 0 ? { selesai, total, revisi } : null;
}
