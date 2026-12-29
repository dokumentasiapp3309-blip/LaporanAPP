/** 12.1 — Konstanta & validasi Updating SLS (MURNI, aman di client & server). */

export const STATUS_UPDATING = ["BELUM", "SEDANG", "SELESAI"] as const;
export type StatusUpdating = (typeof STATUS_UPDATING)[number];

export const LABEL_STATUS_UPDATING: Record<StatusUpdating, string> = {
  BELUM: "Belum",
  SEDANG: "Sedang didata",
  SELESAI: "Selesai",
};

export const MAKS_SLS_SEKALI = 500;

export function statusUpdatingSah(v: unknown): v is StatusUpdating {
  return (STATUS_UPDATING as readonly unknown[]).includes(v);
}

/** Daftar id_sub_sls dari body: dirapikan & unik. null = bentuk tidak sah, kosong, atau terlalu banyak. */
export function bacaDaftarSls(v: unknown): string[] | null {
  if (!Array.isArray(v) || v.length === 0 || v.length > MAKS_SLS_SEKALI) return null;
  const hasil = new Set<string>();
  for (const x of v) {
    const t = typeof x === "string" ? x.trim() : "";
    if (!t || t.length > 50) return null;
    hasil.add(t);
  }
  return Array.from(hasil);
}

/* ---------- 12.2b — pembagian massal (ketik/tempel & template) ---------- */

export const MAKS_MASSAL = 3000;

export interface EntriBagi {
  tugas_id: string;
  /** Daftar ID SLS apa adanya: dipisah baris, spasi, koma, atau titik koma. */
  teks: string;
}

export type KetBagi = "BARU" | "SAMA" | "PINDAH" | "TERKUNCI" | "FORMAT" | "TIDAK_ADA" | "GANDA";

export const LABEL_KET_BAGI: Record<KetBagi, string> = {
  BARU: "Baru",
  SAMA: "Sudah miliknya",
  PINDAH: "Dipegang orang lain",
  TERKUNCI: "Sudah ada sampel, tidak bisa dipindah",
  FORMAT: "Bukan 16 digit",
  TIDAK_ADA: "Tidak ada di master / nonaktif",
  GANDA: "Ditulis untuk dua petugas",
};

export const ketGalat = (k: KetBagi) => k === "FORMAT" || k === "TIDAK_ADA" || k === "GANDA";

export interface BarisBagi {
  id_sub_sls: string;
  tugas_id: string;
  ket: KetBagi;
}

export const pecahSls = (teks: string): string[] => teks.split(/[\s,;]+/).filter(Boolean);

/**
 * Menilai tiap pasangan (petugas, SLS). `sah` = ID aktif di master; `pemilik` = id_sub_sls -> tugas_id saat ini.
 * ID yang sama untuk petugas yang sama cukup muncul sekali. `bersampel` = SLS yang sudah punya sampel.
 */
export function nilaiBagi(entri: EntriBagi[], sah: Set<string>, pemilik: Map<string, string | null>, bersampel: Set<string> = new Set()): BarisBagi[] {
  const tujuan = new Map<string, Set<string>>();
  for (const e of entri) {
    for (const id of pecahSls(e.teks)) {
      const s = tujuan.get(id) ?? new Set<string>();
      tujuan.set(id, s.add(e.tugas_id));
    }
  }
  const hasil: BarisBagi[] = [];
  for (const [id, daftar] of tujuan) {
    for (const tugas_id of daftar) {
      const lama = pemilik.get(id);
      const ket: KetBagi = !/^\d{16}$/.test(id)
        ? "FORMAT"
        : !sah.has(id)
          ? "TIDAK_ADA"
          : daftar.size > 1
            ? "GANDA"
            : lama === tugas_id
              ? "SAMA"
              : lama
                ? bersampel.has(id)
                  ? "TERKUNCI"
                  : "PINDAH"
                : "BARU"; // termasuk SLS yang petugasnya sudah dihapus
      hasil.push({ id_sub_sls: id, tugas_id, ket });
    }
  }
  return hasil;
}
