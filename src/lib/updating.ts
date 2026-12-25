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
