/**
 * P5.4b — Aturan pengalihan slot sampel antar petugas (Aturan 15, mode `GLOBAL_KAB`).
 * MURNI, tanpa dependensi DB; aman di client & server. Dipakai `api/kegiatan/[id]/sampel/route.ts`
 * (PATCH ALIHKAN / HABIS_CADANGAN, GET ?lihat=antrean) dan UI P5.4c.
 *
 * Inti: utama petugas A (NON_RESPON) diganti cadangan BELUM milik petugas B (atau tanpa pemilik).
 * Cadangan tetap milik B (`tugas_id` TIDAK ditimpa); relasi lewat `menggantikan_sampel_id`
 * (sehingga `analisisSampel`/progres tidak berubah); jejak audit di `dialihkan_dari_tugas_id`.
 */
import { RE_UUID, type ValidationResult } from "@/lib/validators";
import { MAKS_CATATAN, urutkanCadangan, type SampelRingkas } from "@/lib/sampel-status";

export const MODE_GLOBAL_KAB = "GLOBAL_KAB";
/** Penanda "cadangan saya habis" di awal `catatan_petugas` baris utama NON_RESPON milik petugas (tanpa kolom baru). */
export const PENANDA_HABIS_CADANGAN = "[CADANGAN HABIS]";
export const MAKS_REKOMENDASI = 5;
export const MAKS_ANTREAN = 200;

export type Pelaksana = "PENGELOLA" | "PENGAWAS" | "PETUGAS" | "LAIN";

export interface SampelAlih extends SampelRingkas {
  tugas_id: string | null;
  nama_responden: string;
  kec_id: string;
  desa_id: string;
  catatan_petugas: string | null;
  dialihkan_dari_tugas_id: string | null;
}

function teks(v: unknown): string {
  return v === null || v === undefined ? "" : String(v).trim();
}

/* ----------------------------- validasi input ----------------------------- */

export interface AlihkanInput {
  utama_id: string;
  cadangan_id: string;
}

export function validateAlihkanInput(raw: unknown): ValidationResult<AlihkanInput> {
  const o = (raw ?? {}) as Record<string, unknown>;
  const errors: string[] = [];
  const utama_id = teks(o.utama_id);
  const cadangan_id = teks(o.cadangan_id);
  if (!RE_UUID.test(utama_id)) errors.push("Sampel utama tidak valid.");
  if (!RE_UUID.test(cadangan_id)) errors.push("Sampel cadangan tidak valid.");
  if (utama_id && utama_id === cadangan_id) errors.push("Sampel utama dan cadangan tidak boleh sama.");
  if (errors.length) return { ok: false, errors };
  return { ok: true, data: { utama_id, cadangan_id } };
}

/** `HABIS_CADANGAN` tidak punya parameter (`aksi` saja); hanya memastikan isi permintaan berupa objek. */
export function validateHabisCadanganInput(raw: unknown): ValidationResult<Record<string, never>> {
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) return { ok: false, errors: ["Isi permintaan tidak valid."] };
  return { ok: true, data: {} };
}

/* ------------------------------ aturan bisnis ------------------------------ */

/** null = boleh. Aksi pengalihan hanya aktif pada kegiatan `GLOBAL_KAB`. */
export function periksaMode(mode: unknown): string | null {
  return mode === MODE_GLOBAL_KAB ? null : "Pengalihan sampel hanya tersedia pada kegiatan dengan cara cadangan GLOBAL_KAB.";
}

/** Siapa pelaksana untuk satu sampel utama: pengelola > Pengawas (binaan sampel itu) > Petugas pemilik > lainnya. */
export function tentukanPelaksana(i: {
  pengelola: boolean;
  tugasSaya: ReadonlySet<string>;
  tugasBinaan: ReadonlySet<string>;
  tugasIdUtama: string | null;
}): Pelaksana {
  if (i.pengelola) return "PENGELOLA";
  if (i.tugasIdUtama !== null && i.tugasBinaan.has(i.tugasIdUtama)) return "PENGAWAS";
  if (i.tugasIdUtama !== null && i.tugasSaya.has(i.tugasIdUtama)) return "PETUGAS";
  return "LAIN";
}

/** null = boleh. Pelaksana hanya pengelola atau Pengawas (binaan); Petugas cukup menandai "cadangan habis". */
export function periksaAlihkan(
  utama: Pick<SampelAlih, "sampel_id" | "jenis_sampel" | "status_sampel" | "tugas_id">,
  cadangan: Pick<SampelAlih, "sampel_id" | "jenis_sampel" | "status_sampel" | "menggantikan_sampel_id" | "tugas_id">,
  o: { mode: unknown; pelaksana: Pelaksana; /** Aturan 19a: true bila pemanggil adalah pemilik sampel utama itu. */ pemilikUtama?: boolean },
): string | null {
  const m = periksaMode(o.mode);
  if (m) return m;
  if (o.pelaksana !== "PENGELOLA" && o.pelaksana !== "PENGAWAS") return "Hanya pengelola atau Pengawas pencacah tersebut yang dapat mengalihkan sampel.";
  if (o.pemilikUtama) return "Anda tidak dapat mengalihkan sampel milik Anda sendiri.";
  if (utama.sampel_id === cadangan.sampel_id) return "Sampel utama dan cadangan tidak boleh sama.";
  if (utama.jenis_sampel !== "UTAMA") return "Hanya sampel utama yang dapat dialihkan.";
  if (utama.status_sampel === "DIGANTI") return "Sampel utama ini sudah diganti.";
  if (utama.status_sampel !== "NON_RESPON") return "Hanya sampel utama berstatus non-respon yang dapat dialihkan.";
  if (utama.tugas_id === null) return "Sampel utama ini belum punya petugas.";
  if (cadangan.jenis_sampel !== "CADANGAN") return "Pengganti harus sampel cadangan.";
  if (cadangan.status_sampel !== "BELUM" || cadangan.menggantikan_sampel_id) return "Sampel cadangan ini sudah dipakai.";
  if (cadangan.tugas_id === null) return "Cadangan ini belum punya petugas. Alokasikan dulu ke Pencacah.";
  if (cadangan.tugas_id === utama.tugas_id) return "Cadangan milik petugas yang sama: gunakan Ganti biasa.";
  return null;
}

/** Cadangan BELUM yang belum dipakai milik salah satu `tugasIds`. */
export function cadanganBelumDipakai<T extends Pick<SampelAlih, "jenis_sampel" | "status_sampel" | "menggantikan_sampel_id" | "tugas_id">>(
  sampel: T[],
  tugasIds: ReadonlySet<string>,
): T[] {
  return sampel.filter(
    (s) =>
      s.jenis_sampel === "CADANGAN" &&
      s.status_sampel === "BELUM" &&
      !s.menggantikan_sampel_id &&
      s.tugas_id !== null &&
      tugasIds.has(s.tugas_id),
  );
}

/** Seluruh cadangan BELUM yang belum dipakai (termasuk tanpa pemilik): kolam pengalihan. */
export function kolamCadanganBebas<T extends Pick<SampelAlih, "jenis_sampel" | "status_sampel" | "menggantikan_sampel_id">>(sampel: T[]): T[] {
  return sampel.filter((s) => s.jenis_sampel === "CADANGAN" && s.status_sampel === "BELUM" && !s.menggantikan_sampel_id);
}

/** null = boleh. Petugas hanya boleh menandai bila benar-benar tak punya cadangan lagi dan ada utama NON_RESPON. */
export function periksaHabisCadangan(i: { mode: unknown; jumlahCadanganBelum: number; jumlahNonRespon: number }): string | null {
  const m = periksaMode(i.mode);
  if (m) return m;
  if (i.jumlahCadanganBelum > 0) return `Anda masih punya ${i.jumlahCadanganBelum} sampel cadangan yang belum dipakai. Pakai itu dulu.`;
  if (i.jumlahNonRespon === 0) return "Tidak ada sampel utama non-respon yang perlu dialihkan.";
  return null;
}

/* -------------------------------- penanda -------------------------------- */

export function punyaPenandaHabis(catatan: string | null | undefined): boolean {
  return teks(catatan).startsWith(PENANDA_HABIS_CADANGAN);
}

/** Menambah penanda di awal catatan (catatan lama dipertahankan, dipotong bila melebihi batas). */
export function bubuhiPenandaHabis(catatan: string | null | undefined): string {
  if (punyaPenandaHabis(catatan)) return teks(catatan);
  const dasar = teks(catatan);
  return (dasar ? `${PENANDA_HABIS_CADANGAN} ${dasar}` : PENANDA_HABIS_CADANGAN).slice(0, MAKS_CATATAN);
}

/** Menghapus penanda; catatan kosong -> null. */
export function hapusPenandaHabis(catatan: string | null | undefined): string | null {
  const c = teks(catatan);
  if (!c.startsWith(PENANDA_HABIS_CADANGAN)) return c === "" ? null : c;
  const sisa = c.slice(PENANDA_HABIS_CADANGAN.length).trim();
  return sisa === "" ? null : sisa;
}

/** Cadangan titipan: dipakai mengganti utama petugas lain (pemilik tetap). */
export function adalahTitipan(s: Pick<SampelAlih, "jenis_sampel" | "tugas_id" | "menggantikan_sampel_id" | "dialihkan_dari_tugas_id">): boolean {
  return s.jenis_sampel === "CADANGAN" && !!s.menggantikan_sampel_id && !!s.dialihkan_dari_tugas_id && s.dialihkan_dari_tugas_id !== s.tugas_id;
}

export function labelTitipan(namaAsal: string | null | undefined): string {
  const n = teks(namaAsal);
  return n ? `Titipan dari ${n}` : "Titipan";
}

/* ------------------------- antrean & rekomendasi ------------------------- */

/**
 * Antrean "Perlu pengalihan": utama NON_RESPON (berpetugas) yang petugasnya tidak punya cadangan BELUM tersisa.
 * Urut: yang sudah ditandai "cadangan habis" dulu, lalu nama.
 */
export function antreanPengalihan<T extends SampelAlih>(sampel: T[]): (T & { ditandai_habis: boolean })[] {
  const sisa = new Map<string, number>();
  for (const s of sampel) {
    if (s.jenis_sampel === "CADANGAN" && s.status_sampel === "BELUM" && !s.menggantikan_sampel_id && s.tugas_id) {
      sisa.set(s.tugas_id, (sisa.get(s.tugas_id) ?? 0) + 1);
    }
  }
  return sampel
    .filter((s) => s.jenis_sampel === "UTAMA" && s.status_sampel === "NON_RESPON" && s.tugas_id !== null && (sisa.get(s.tugas_id) ?? 0) === 0)
    .map((s) => ({ ...s, ditandai_habis: punyaPenandaHabis(s.catatan_petugas) }))
    .sort((a, b) => {
      if (a.ditandai_habis !== b.ditandai_habis) return a.ditandai_habis ? -1 : 1;
      return String(a.nama_responden ?? "").localeCompare(String(b.nama_responden ?? ""), "id") || a.sampel_id.localeCompare(b.sampel_id);
    });
}

export interface RekomendasiTujuan<C> {
  /** null = cadangan tanpa pemilik. */
  tugas_id: string | null;
  sisa: number;
  sama_desa: number;
  sama_kec: number;
  /** Cadangan yang bisa dipilih (satu desa -> satu kecamatan -> nama), maks `maks`. */
  cadangan: (C & { sama_desa: boolean; sama_kec: boolean })[];
}

/**
 * Petugas tujuan (pemilik cadangan bebas): yang punya cadangan satu desa dulu, lalu sisa cadangan terbanyak,
 * lalu yang sekecamatan. `cadanganBebas` = hasil `kolamCadanganBebas`; cadangan milik petugas asal diabaikan.
 */
export function rekomendasiPetugasTujuan<C extends SampelAlih>(
  utama: Pick<SampelAlih, "tugas_id" | "kec_id" | "desa_id">,
  cadanganBebas: C[],
  maks: number = MAKS_REKOMENDASI,
): RekomendasiTujuan<C>[] {
  const grup = new Map<string, C[]>();
  for (const c of cadanganBebas) {
    if (c.tugas_id === null || c.tugas_id === utama.tugas_id) continue;
    const kunci = c.tugas_id ?? "";
    const arr = grup.get(kunci) ?? [];
    arr.push(c);
    grup.set(kunci, arr);
  }
  const hasil: (RekomendasiTujuan<C> & { kunci: string })[] = [];
  for (const [kunci, daftar] of grup) {
    const urut = urutkanCadangan(utama, daftar);
    hasil.push({
      kunci,
      tugas_id: kunci === "" ? null : kunci,
      sisa: daftar.length,
      sama_desa: urut.filter((x) => x.sama_desa).length,
      sama_kec: urut.filter((x) => x.sama_kec).length,
      cadangan: urut.slice(0, 5),
    });
  }
  hasil.sort((a, b) => {
    if (a.sama_desa > 0 !== b.sama_desa > 0) return a.sama_desa > 0 ? -1 : 1;
    if (a.sisa !== b.sisa) return b.sisa - a.sisa;
    if (a.sama_kec !== b.sama_kec) return b.sama_kec - a.sama_kec;
    return a.kunci.localeCompare(b.kunci);
  });
  return hasil.slice(0, Math.max(1, maks)).map(({ kunci: _k, ...r }) => r);
}
