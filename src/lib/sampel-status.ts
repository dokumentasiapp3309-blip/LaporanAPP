/**
 * P5.1 — Aturan status sampel & penggantian UTAMA -> CADANGAN (murni, tanpa dependensi DB; aman di client & server).
 * Dipakai `api/kegiatan/[id]/sampel/route.ts` (GET ?lihat=, PATCH) dan `SampelTugasPanel.tsx`.
 */
import { RE_UUID, type ValidationResult } from "@/lib/validators";

export const STATUS_SAMPEL = ["BELUM", "BERHASIL", "NON_RESPON", "DIGANTI", "TIDAK_DIGUNAKAN"] as const;
export type StatusSampel = (typeof STATUS_SAMPEL)[number];

/** Status yang boleh dipilih langsung (DIGANTI hanya lewat penggantian; TIDAK_DIGUNAKAN bukan untuk petugas). */
export const STATUS_DIUBAH_PETUGAS = ["BELUM", "BERHASIL", "NON_RESPON"] as const;
export type StatusDiubah = (typeof STATUS_DIUBAH_PETUGAS)[number];

export const NAMA_STATUS_SAMPEL: Record<string, string> = {
  BELUM: "Belum",
  BERHASIL: "Berhasil",
  NON_RESPON: "Non-respon",
  DIGANTI: "Diganti",
  TIDAK_DIGUNAKAN: "Tidak digunakan",
};

export const MAKS_ALASAN = 300;
export const MAKS_CATATAN = 500;
export const UKURAN_HALAMAN_DEFAULT = 25;
export const UKURAN_HALAMAN_MAKS = 100;

export interface SampelRingkas {
  sampel_id: string;
  jenis_sampel: string;
  status_sampel: string;
  menggantikan_sampel_id: string | null;
}

function teks(v: unknown): string {
  return v === null || v === undefined ? "" : String(v).trim();
}

/* ----------------------------- validasi input ----------------------------- */

export interface StatusInput {
  sampel_id: string;
  status: StatusDiubah;
  /** Hanya terisi bila status NON_RESPON; selain itu null (alasan lama dihapus). */
  alasan_non_respon: string | null;
  /** undefined = jangan ubah; null = kosongkan. */
  catatan_petugas: string | null | undefined;
}

export function validateStatusInput(raw: unknown): ValidationResult<StatusInput> {
  const o = (raw ?? {}) as Record<string, unknown>;
  const errors: string[] = [];
  const sampel_id = teks(o.sampel_id);
  if (!RE_UUID.test(sampel_id)) errors.push("Sampel tidak valid.");
  const status = teks(o.status).toUpperCase();
  if (!(STATUS_DIUBAH_PETUGAS as readonly string[]).includes(status)) errors.push("Status harus BELUM, BERHASIL, atau NON_RESPON.");

  let alasan: string | null = null;
  if (status === "NON_RESPON") {
    const a = teks(o.alasan_non_respon);
    if (!a) errors.push("Alasan non-respon wajib diisi.");
    else if (a.length > MAKS_ALASAN) errors.push(`Alasan maksimal ${MAKS_ALASAN} karakter.`);
    else alasan = a;
  }

  let catatan: string | null | undefined;
  if (o.catatan_petugas !== undefined) {
    const c = teks(o.catatan_petugas);
    if (c.length > MAKS_CATATAN) errors.push(`Catatan maksimal ${MAKS_CATATAN} karakter.`);
    catatan = c === "" ? null : c;
  }
  if (errors.length) return { ok: false, errors };
  return { ok: true, data: { sampel_id, status: status as StatusDiubah, alasan_non_respon: alasan, catatan_petugas: catatan } };
}

export interface GantiInput {
  utama_id: string;
  cadangan_id: string;
  alasan: string;
}

export function validateGantiInput(raw: unknown): ValidationResult<GantiInput> {
  const o = (raw ?? {}) as Record<string, unknown>;
  const errors: string[] = [];
  const utama_id = teks(o.utama_id);
  const cadangan_id = teks(o.cadangan_id);
  if (!RE_UUID.test(utama_id)) errors.push("Sampel utama tidak valid.");
  if (!RE_UUID.test(cadangan_id)) errors.push("Sampel cadangan tidak valid.");
  if (utama_id && utama_id === cadangan_id) errors.push("Sampel utama dan cadangan tidak boleh sama.");
  const alasan = teks(o.alasan);
  if (!alasan) errors.push("Alasan penggantian wajib diisi.");
  else if (alasan.length > MAKS_ALASAN) errors.push(`Alasan maksimal ${MAKS_ALASAN} karakter.`);
  if (errors.length) return { ok: false, errors };
  return { ok: true, data: { utama_id, cadangan_id, alasan } };
}

export function validateBatalGantiInput(raw: unknown): ValidationResult<{ utama_id: string }> {
  const utama_id = teks(((raw ?? {}) as Record<string, unknown>).utama_id);
  if (!RE_UUID.test(utama_id)) return { ok: false, errors: ["Sampel utama tidak valid."] };
  return { ok: true, data: { utama_id } };
}

/* ------------------------------ aturan bisnis ------------------------------ */

/** Hak ubah satu sampel: pengelola (bisaUbah, tidak ARSIP) atau petugas pemilik `tugas_id`. */
export function bolehUbahSampel(i: {
  arsip: boolean;
  pengelola: boolean;
  tugasSaya: ReadonlySet<string>;
  tugasIdSampel: string | null;
}): boolean {
  if (i.arsip) return false;
  return i.pengelola || (i.tugasIdSampel !== null && i.tugasSaya.has(i.tugasIdSampel));
}

/** null = boleh. Mengubah ke status yang sama diizinkan (memperbarui alasan/catatan). */
export function periksaUbahStatus(s: Pick<SampelRingkas, "jenis_sampel" | "status_sampel" | "menggantikan_sampel_id">): string | null {
  if (s.status_sampel === "DIGANTI") return "Sampel ini sudah diganti. Batalkan penggantian dulu bila ingin mengubahnya.";
  if (s.status_sampel === "TIDAK_DIGUNAKAN") return "Sampel ini berstatus tidak digunakan.";
  if (s.jenis_sampel === "CADANGAN" && !s.menggantikan_sampel_id) {
    return "Sampel cadangan baru bisa diisi setelah dipakai untuk mengganti sampel utama.";
  }
  return null;
}

/** UTAMA yang boleh diganti: masih BELUM atau NON_RESPON. */
export function bisaDiganti(s: Pick<SampelRingkas, "jenis_sampel" | "status_sampel">): boolean {
  return s.jenis_sampel === "UTAMA" && (s.status_sampel === "BELUM" || s.status_sampel === "NON_RESPON");
}

export function bisaBatalGanti(s: Pick<SampelRingkas, "jenis_sampel" | "status_sampel">): boolean {
  return s.jenis_sampel === "UTAMA" && s.status_sampel === "DIGANTI";
}

/** null = boleh. */
export function periksaGanti(
  utama: Pick<SampelRingkas, "sampel_id" | "jenis_sampel" | "status_sampel">,
  cadangan: Pick<SampelRingkas, "sampel_id" | "jenis_sampel" | "status_sampel" | "menggantikan_sampel_id">,
): string | null {
  if (utama.sampel_id === cadangan.sampel_id) return "Sampel utama dan cadangan tidak boleh sama.";
  if (utama.jenis_sampel !== "UTAMA") return "Hanya sampel utama yang dapat diganti.";
  if (utama.status_sampel === "BERHASIL") return "Sampel utama sudah berhasil didata, tidak perlu diganti.";
  if (utama.status_sampel === "DIGANTI") return "Sampel utama ini sudah diganti.";
  if (!bisaDiganti(utama)) return "Sampel utama ini tidak dapat diganti.";
  if (cadangan.jenis_sampel !== "CADANGAN") return "Pengganti harus sampel cadangan.";
  if (cadangan.status_sampel !== "BELUM" || cadangan.menggantikan_sampel_id) return "Sampel cadangan ini sudah dipakai.";
  return null;
}

/** Pengganti yang sudah diproses (BERHASIL/NON_RESPON) menghalangi pembatalan. */
export function periksaBatalGanti(pengganti: Pick<SampelRingkas, "status_sampel">[]): string | null {
  if (pengganti.some((p) => p.status_sampel === "BERHASIL" || p.status_sampel === "NON_RESPON")) {
    return "Sampel pengganti sudah diproses, penggantian tidak dapat dibatalkan.";
  }
  return null;
}

/* ------------------------------ daftar & urutan ------------------------------ */

export interface BarisDaftar extends SampelRingkas {
  nama_responden: string;
  alamat: string | null;
  nks: string | null;
  no_urut_ruta: string | null;
}

/** Filter status/jenis/kata kunci (nama, alamat, NKS) lalu urut: UTAMA dulu, lalu nama. */
export function saringSampel<T extends BarisDaftar>(rows: T[], f: { status?: string; jenis?: string; q?: string }): T[] {
  const q = (f.q ?? "").trim().toLowerCase();
  const hasil = rows.filter((r) => {
    if (f.status && r.status_sampel !== f.status) return false;
    if (f.jenis && r.jenis_sampel !== f.jenis) return false;
    if (q) {
      const gudang = `${r.nama_responden ?? ""} ${r.alamat ?? ""} ${r.nks ?? ""} ${r.no_urut_ruta ?? ""}`.toLowerCase();
      if (!gudang.includes(q)) return false;
    }
    return true;
  });
  return hasil.sort((a, b) => {
    if (a.jenis_sampel !== b.jenis_sampel) return a.jenis_sampel === "UTAMA" ? -1 : 1;
    return String(a.nama_responden ?? "").localeCompare(String(b.nama_responden ?? ""), "id") || a.sampel_id.localeCompare(b.sampel_id);
  });
}

/** Cadangan satu desa dulu, lalu satu kecamatan, lalu sisanya (urut nama). */
export function urutkanCadangan<T extends { sampel_id: string; nama_responden: string; kec_id: string; desa_id: string }>(
  utama: { kec_id: string; desa_id: string },
  daftar: T[],
): (T & { sama_desa: boolean; sama_kec: boolean })[] {
  return daftar
    .map((c) => ({ ...c, sama_desa: c.desa_id === utama.desa_id, sama_kec: c.kec_id === utama.kec_id }))
    .sort((a, b) => {
      if (a.sama_desa !== b.sama_desa) return a.sama_desa ? -1 : 1;
      if (a.sama_kec !== b.sama_kec) return a.sama_kec ? -1 : 1;
      return String(a.nama_responden ?? "").localeCompare(String(b.nama_responden ?? ""), "id") || a.sampel_id.localeCompare(b.sampel_id);
    });
}
