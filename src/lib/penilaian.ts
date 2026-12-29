/**
 * P7.1 — Aturan penilaian & supervisi (murni; aman di client & server).
 *
 * PENILAIAN = petugas dinilai (indikator target PETUGAS) oleh Pengawas binaannya atau Ketua Tim/Admin.
 * SUPERVISI = pengawas disupervisi (indikator target PENGAWAS) oleh Supervisi atau Ketua Tim/Admin.
 */

export type KategoriNilai = "PENILAIAN" | "SUPERVISI";

export const SKOR_MIN = 1;
export const SKOR_MAKS = 10;
export const MAKS_CATATAN = 500;

export const NAMA_KATEGORI: Record<KategoriNilai, string> = {
  PENILAIAN: "Penilaian petugas",
  SUPERVISI: "Supervisi pengawas",
};

export const TARGET_PERAN: Record<KategoriNilai, "PETUGAS" | "PENGAWAS"> = {
  PENILAIAN: "PETUGAS",
  SUPERVISI: "PENGAWAS",
};

export interface IndikatorNilai {
  indikator_id: string;
  pertanyaan: string;
}

export interface NilaiSaya {
  skor: Record<string, number>;
  catatan_umum: string;
  skor_rata_rata: number;
  tgl_nilai: string;
}

export interface TargetNilai {
  dinilai_id: string;
  nama: string;
  kategori: KategoriNilai;
  /** Pemanggil boleh mengisi/mengubah nilai orang ini. */
  boleh: boolean;
  /** PN.2: hanya terjangkau lewat peran Supervisi; disembunyikan sampai dicari. */
  cari: boolean;
  pml: string | null;
  /** Kunci pengelompokan & saringan PML (nama bisa kembar). */
  pml_id: string | null;
  /** PN.3: PML binaannya sendiri sudah memberi nilai. */
  dinilai_pml: boolean;
  /** Ketua Tim kegiatan sudah memberi nilai. */
  dinilai_ketua: boolean;
  kec: string | null;
  saya: NilaiSaya | null;
  /** Rata-rata semua penilai tanpa nama; hanya untuk pengelola & Viewer. */
  rata: number | null;
}

export interface DataPenilaian {
  arsip: boolean;
  /** Pemanggil boleh memantau siapa yang sudah menilai. */
  pantau: boolean;
  /** Pemanggil Ketua Tim kegiatan ini: boleh "Nilai semua". */
  ketua: boolean;
  indikator: Record<KategoriNilai, IndikatorNilai[]>;
  target: TargetNilai[];
}

export interface InputNilai {
  dinilai_id: string;
  kategori: KategoriNilai;
  skor: { indikator_id: string; skor: number }[];
  catatan_umum: string;
}

const RE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function uuidValid(v: unknown): v is string {
  return typeof v === "string" && RE_UUID.test(v);
}

export function validatePenilaianInput(body: unknown): { data: InputNilai } | { error: string } {
  const b = (body ?? {}) as Record<string, unknown>;
  if (!uuidValid(b.dinilai_id)) return { error: "Orang yang dinilai tidak valid." };
  if (b.kategori !== "PENILAIAN" && b.kategori !== "SUPERVISI") return { error: "Kategori penilaian tidak valid." };
  if (!Array.isArray(b.skor) || b.skor.length === 0 || b.skor.length > 100) return { error: "Skor belum diisi." };

  const skor: InputNilai["skor"] = [];
  const dipakai = new Set<string>();
  for (const baris of b.skor as unknown[]) {
    const s = (baris ?? {}) as Record<string, unknown>;
    if (!uuidValid(s.indikator_id) || dipakai.has(s.indikator_id)) return { error: "Daftar indikator tidak valid." };
    if (typeof s.skor !== "number" || !Number.isInteger(s.skor) || s.skor < SKOR_MIN || s.skor > SKOR_MAKS) {
      return { error: `Setiap skor harus bilangan bulat ${SKOR_MIN} sampai ${SKOR_MAKS}.` };
    }
    dipakai.add(s.indikator_id);
    skor.push({ indikator_id: s.indikator_id, skor: s.skor });
  }

  const catatan = typeof b.catatan_umum === "string" ? b.catatan_umum.trim() : "";
  if (catatan.length > MAKS_CATATAN) return { error: `Catatan maksimal ${MAKS_CATATAN} karakter.` };
  return { data: { dinilai_id: b.dinilai_id, kategori: b.kategori, skor, catatan_umum: catatan } };
}

/** Semua indikator aktif wajib diisi, dan hanya indikator aktif. */
export function cocokIndikator(input: InputNilai, aktif: IndikatorNilai[]): boolean {
  if (input.skor.length !== aktif.length) return false;
  const ids = new Set(aktif.map((i) => i.indikator_id));
  return input.skor.every((s) => ids.has(s.indikator_id));
}

/** pml_id -> label tampilan; nama kembar diberi nomor agar tetap terbedakan. Urut nama. */
export function labelPml(target: TargetNilai[]): Map<string, string> {
  const nama = new Map<string, string>();
  for (const t of target) if (t.pml_id) nama.set(t.pml_id, t.pml ?? "(tanpa nama)");
  const ke = new Map<string, number>();
  return new Map(
    [...nama]
      .sort((a, b) => a[1].localeCompare(b[1], "id") || a[0].localeCompare(b[0]))
      .map(([id, n]) => {
        const k = (ke.get(n) ?? 0) + 1;
        ke.set(n, k);
        return [id, k > 1 ? `${n} (${k})` : n] as const;
      }),
  );
}

/** Jumlah orang per permintaan pada "Nilai semua". */
export const MAKS_SEKALI = 50;

/** Bobot sama; dibulatkan 2 desimal (kolom NUMERIC(4,2)). */
export function rataRata(skor: number[]): number {
  if (skor.length === 0) return 0;
  return Math.round((skor.reduce((a, b) => a + b, 0) / skor.length) * 100) / 100;
}
