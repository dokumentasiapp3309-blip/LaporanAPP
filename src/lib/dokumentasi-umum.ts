/** Backlog 21: aturan dokumentasi foto umum. Aman diimpor Client Component. */
export const DOK_UMUM_MAKS_PER_ORANG = 20;
export const DOK_UMUM_MAKS_KETERANGAN = 150;

export const rapikanTeks = (v: unknown): string => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "");

/** "Kantor Desa, Ketua RT" -> ["Kantor Desa", "Ketua RT"] */
export const daftarContoh = (teks: string | null | undefined): string[] =>
  (teks ?? "").split(",").map((s) => s.trim()).filter(Boolean);
