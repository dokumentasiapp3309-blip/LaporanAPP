/**
 * validators.ts — Helper validasi murni (tanpa dependensi, aman di server & client).
 * Dibuat pertama kali di P2.2 (validasi input petugas / users). P2.5: jenis upload, template Docs, indikator.
 */

export const STATUS_PEGAWAI = ["ASN", "MITRA"] as const;
export const ROLE_GLOBAL = ["ADMIN", "USER"] as const;

export type StatusPegawai = (typeof STATUS_PEGAWAI)[number];
export type RoleGlobalInput = (typeof ROLE_GLOBAL)[number];

/** id_pegawai: NIP / ID Sobat. Tanpa spasi, 3-30 karakter. */
export const RE_ID_PEGAWAI = /^\S{3,30}$/;
export const RE_NIK = /^(-|\d{16})$/;

export interface UserInput {
  id_pegawai: string;
  nik: string;
  nama_lengkap: string;
  status_pegawai: StatusPegawai;
  pangkat: string;
  golongan: string;
  jabatan: string;
  role_global: RoleGlobalInput;
}

export type ValidationResult<T> =
  | { ok: true; data: T }
  | { ok: false; errors: string[] };

function teks(v: unknown): string {
  if (v === null || v === undefined) return "";
  return String(v).trim();
}

/** Validasi & normalisasi input petugas (form manual). Field opsional kosong -> "-" / "USER". */
export function validateUserInput(raw: unknown): ValidationResult<UserInput> {
  const errors: string[] = [];
  const b = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;

  const id_pegawai = teks(b.id_pegawai);
  if (!id_pegawai) errors.push("ID pegawai (NIP / ID Sobat) wajib diisi.");
  else if (!RE_ID_PEGAWAI.test(id_pegawai)) {
    errors.push("ID pegawai harus 3-30 karakter tanpa spasi.");
  }

  const nama_lengkap = teks(b.nama_lengkap);
  if (!nama_lengkap) errors.push("Nama lengkap wajib diisi.");
  else if (nama_lengkap.length > 150) errors.push("Nama lengkap maksimal 150 karakter.");

  const nik = teks(b.nik) || "-";
  if (!RE_NIK.test(nik)) errors.push("NIK harus 16 digit angka atau '-'.");

  const status = teks(b.status_pegawai).toUpperCase();
  if (!(STATUS_PEGAWAI as readonly string[]).includes(status)) {
    errors.push("Status pegawai harus ASN atau MITRA.");
  }

  const role = teks(b.role_global).toUpperCase() || "USER";
  if (!(ROLE_GLOBAL as readonly string[]).includes(role)) {
    errors.push("Role harus ADMIN atau USER.");
  }

  const pangkat = teks(b.pangkat) || "-";
  const golongan = teks(b.golongan) || "-";
  const jabatan = teks(b.jabatan) || "-";
  for (const [label, v] of [["Pangkat", pangkat], ["Golongan", golongan], ["Jabatan", jabatan]] as const) {
    if (v.length > 100) errors.push(`${label} maksimal 100 karakter.`);
  }

  if (errors.length) return { ok: false, errors };
  return {
    ok: true,
    data: {
      id_pegawai,
      nik,
      nama_lengkap,
      status_pegawai: status as StatusPegawai,
      pangkat,
      golongan,
      jabatan,
      role_global: role as RoleGlobalInput,
    },
  };
}

/** Bersihkan kata kunci pencarian agar aman dipakai di filter PostgREST `or(...ilike...)`. */
export function cleanSearchTerm(q: string): string {
  return q.replace(/[,()%*\\"']/g, " ").replace(/\s+/g, " ").trim().slice(0, 60);
}

/* ======================================================================
 * P2.5 — Master Jenis Upload, Template Dokumen (Google Docs), Indikator Nilai
 * ====================================================================== */

export const RE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function bool(v: unknown, def: boolean): boolean {
  if (v === true || v === "true" || v === 1 || v === "1") return true;
  if (v === false || v === "false" || v === 0 || v === "0") return false;
  return def;
}

/** Bilangan bulat dalam rentang; kosong -> null; bukan angka/di luar rentang -> NaN. */
function bulat(v: unknown, min: number, max: number): number | null {
  const s = teks(v);
  if (!s) return null;
  if (!/^-?\d+$/.test(s)) return NaN;
  const n = Number(s);
  return n >= min && n <= max ? n : NaN;
}

/* ---------- Jenis Upload ---------- */

export const TIPE_KEGIATAN_UPLOAD = ["RAPAT_RUTIN", "LAPANGAN", "SEMUA"] as const;
export type TipeKegiatanUpload = (typeof TIPE_KEGIATAN_UPLOAD)[number];

export const TAHAP_MIN = 1;
export const TAHAP_MAX = 5;
export const NAMA_TAHAP: Record<number, string> = {
  1: "Pelatihan / Rapat",
  2: "Persiapan",
  3: "Lapangan",
  4: "Perjadin & SPJ",
  5: "Penilaian",
};

export const FORMAT_IZIN_OPSI = ["pdf", "jpg", "jpeg", "png", "doc", "docx", "xls", "xlsx", "ppt", "pptx", "zip"] as const;
export const FORMAT_IZIN_DEFAULT = "pdf,jpg,jpeg,png";

export interface JenisUploadInput {
  tipe_kegiatan: TipeKegiatanUpload;
  tahap: number;
  nama_dokumen: string;
  is_wajib: boolean;
  /** Daftar ekstensi dipisah koma, huruf kecil, mis. "pdf,jpg,png". */
  format_izin: string;
  /** null = otomatis (paling akhir pada tipe + tahap yang sama). */
  urutan: number | null;
}

/** "PDF, .jpg;png" atau array -> "pdf,jpg,png". Kosong -> default. Ekstensi tak dikenal -> galat. */
export function normalisasiFormatIzin(v: unknown): { ok: true; value: string } | { ok: false; pesan: string } {
  const arr = Array.isArray(v) ? v.map(teks) : teks(v).split(/[\s,;|]+/);
  const out: string[] = [];
  for (const mentah of arr) {
    const x = mentah.toLowerCase().replace(/^\./, "");
    if (!x) continue;
    if (!(FORMAT_IZIN_OPSI as readonly string[]).includes(x)) {
      return { ok: false, pesan: `Format "${x}" tidak dikenal. Pilihan: ${FORMAT_IZIN_OPSI.join(", ")}.` };
    }
    if (!out.includes(x)) out.push(x);
  }
  return { ok: true, value: out.length ? out.join(",") : FORMAT_IZIN_DEFAULT };
}

export function validateJenisUploadInput(raw: unknown): ValidationResult<JenisUploadInput> {
  const errors: string[] = [];
  const b = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;

  const tipe = teks(b.tipe_kegiatan).toUpperCase();
  if (!(TIPE_KEGIATAN_UPLOAD as readonly string[]).includes(tipe)) {
    errors.push("Tipe kegiatan harus RAPAT_RUTIN, LAPANGAN, atau SEMUA.");
  }

  const tahap = bulat(b.tahap, TAHAP_MIN, TAHAP_MAX);
  if (tahap === null || Number.isNaN(tahap)) errors.push(`Tahap harus angka ${TAHAP_MIN}-${TAHAP_MAX}.`);
  else if (tipe === "RAPAT_RUTIN" && tahap !== 1) errors.push("Rapat Rutin hanya memiliki Tahap 1.");

  const nama_dokumen = teks(b.nama_dokumen);
  if (!nama_dokumen) errors.push("Nama dokumen wajib diisi.");
  else if (nama_dokumen.length > 150) errors.push("Nama dokumen maksimal 150 karakter.");

  const fmt = normalisasiFormatIzin(b.format_izin);
  if (!fmt.ok) errors.push(fmt.pesan);

  const urutan = bulat(b.urutan, 1, 9999);
  if (Number.isNaN(urutan)) errors.push("Urutan harus bilangan bulat 1-9999 atau dikosongkan.");

  if (errors.length || !fmt.ok) return { ok: false, errors };
  return {
    ok: true,
    data: {
      tipe_kegiatan: tipe as TipeKegiatanUpload,
      tahap: tahap as number,
      nama_dokumen,
      is_wajib: bool(b.is_wajib, false),
      format_izin: fmt.value,
      urutan: urutan as number | null,
    },
  };
}

/* ---------- Template Dokumen (Google Docs) ---------- */

export const RE_KODE_TEMPLATE = /^[A-Z][A-Z0-9_]{2,39}$/;

export interface KodeTemplateStandar {
  kode: string;
  nama: string;
  /** Kunci placeholder tanpa kurung {{ }} (kontrak Bagian 5 roadmap). */
  placeholder: string[];
}

export const KODE_TEMPLATE_STANDAR: KodeTemplateStandar[] = [
  {
    kode: "SPD_DEPAN",
    nama: "SPD Halaman Depan",
    placeholder: ["no_spd", "nama_instansi", "nama_pelaksana", "maksud_perjadin", "tempat_berangkat", "tempat_tujuan", "lama_perjadin", "tgl_berangkat", "tgl_kembali", "program", "kegiatan_anggaran", "komponen", "mata_anggaran"],
  },
  { kode: "SPD_BELAKANG", nama: "SPD Halaman Belakang", placeholder: ["no_surat_tugas", "tgl_surat_tugas", "nama_kegiatan"] },
  {
    kode: "KWITANSI",
    nama: "Kwitansi",
    placeholder: ["nominal_angka", "nominal_terbilang", "untuk_pembayaran", "kec_asal", "kec_tujuan", "tgl_kwitansi", "nama_bendahara", "nip_bendahara", "nama_ppk", "nip_ppk", "nama_pelaksana", "nip_nik_pelaksana"],
  },
  {
    kode: "DP_RIIL",
    nama: "Daftar Pengeluaran Riil",
    placeholder: ["nama_pelaksana", "nip_nik_pelaksana", "tgl_spd", "no_spd", "nominal_angka", "nominal_terbilang", "nama_ppk", "nip_ppk"],
  },
  {
    kode: "PERNYATAAN_KENDARAAN",
    nama: "Pernyataan Kendaraan Dinas",
    placeholder: ["nama_pelaksana", "nip_nik_pelaksana", "pangkat_golongan", "jabatan", "no_surat_tugas", "tgl_surat_tugas", "tgl_perjalanan"],
  },
  {
    kode: "REKAP_TRANSLOK",
    nama: "Rekap Transport Lokal",
    placeholder: ["program", "kegiatan_anggaran", "output", "komponen", "akun", "kabupaten", "total_biaya", "no", "nama", "nik_nip", "asal_tujuan", "tgl_berangkat", "lama", "biaya", "nama_ppk", "nip_ppk", "nama_bendahara", "nip_bendahara", "nama_pembuat_daftar", "nip_pembuat_daftar"],
  },
  {
    kode: "ST_INDIVIDU",
    nama: "Surat Tugas (Per Orang)",
    placeholder: ["no_surat_tugas", "tgl_surat_tugas", "nama_kegiatan", "nama_pejabat_ttd", "nama", "nip_id", "pangkat_gol", "jabatan", "status_tugas", "uraian_kegiatan", "periode", "lokasi"],
  },
  {
    kode: "ST_LAMPIRAN",
    nama: "Surat Tugas (Lampiran)",
    placeholder: ["no_surat_tugas", "tgl_surat_tugas", "nama_kegiatan", "nama_pejabat_ttd", "no", "nama", "nip_id", "pangkat_gol", "jabatan", "status_tugas", "uraian_kegiatan", "periode", "lokasi"],
  },
  {
    kode: "LAP_PERJADIN",
    nama: "Laporan Perjalanan Dinas",
    placeholder: ["nama_pelaksana", "lokasi_tujuan", "jadwal", "kode_anggaran", "judul_kegiatan", "jam", "uraian", "nama_dikunjungi", "foto_1", "foto_2", "foto_3", "foto_4", "foto_5"],
  },
  { kode: "DAFTAR_HADIR", nama: "Daftar Hadir", placeholder: ["nama_kegiatan", "tgl_kegiatan", "lokasi_pelatihan", "no", "nama"] },
];

const RE_DOC_ID = /^[A-Za-z0-9_-]{20,200}$/;

/**
 * Urai ID Google Docs dari link atau ID mentah.
 * Diterima: https://docs.google.com/document/d/<ID>/edit..., .../document/u/0/d/<ID>/...,
 * https://drive.google.com/open?id=<ID>, atau ID saja.
 * Ditolak (null): Sheets/Slides/Forms, link "terbit ke web" (/d/e/2PACX...), host lain, teks bebas.
 */
export function parseGoogleDocId(input: unknown): string | null {
  const s = teks(input);
  if (!s) return null;
  if (RE_DOC_ID.test(s)) return s;
  if (/\s/.test(s)) return null;

  let u: URL;
  try {
    u = new URL(/^https?:\/\//i.test(s) ? s : "https://" + s);
  } catch {
    return null;
  }
  const host = u.hostname.toLowerCase();
  if (host !== "docs.google.com" && host !== "drive.google.com") return null;
  const path = u.pathname;
  if (/\/(spreadsheets|presentation|forms|drawings)\//.test(path)) return null;
  if (/\/document\/(?:u\/\d+\/)?d\/e\//.test(path)) return null;

  const m = path.match(/\/document\/(?:u\/\d+\/)?d\/([A-Za-z0-9_-]{20,200})/);
  if (m) return m[1];

  if (host === "drive.google.com") {
    const id = u.searchParams.get("id");
    if (id && RE_DOC_ID.test(id)) return id;
  }
  return null;
}

/** Tautan untuk membuka dokumen di Google Docs. */
export function urlBukaGoogleDoc(docId: string): string {
  return `https://docs.google.com/document/d/${encodeURIComponent(docId)}/edit`;
}

/**
 * "{{a}}\nb, c" atau array -> ["a","b","c"] (tanpa kurung, unik, urutan asli).
 * null bila ada kunci tidak valid (hanya huruf/angka/underscore) atau lebih dari 100 kunci.
 */
export function parseDaftarPlaceholder(v: unknown): string[] | null {
  const arr = Array.isArray(v) ? v.map(teks) : teks(v).split(/[\n,;]+/);
  const out: string[] = [];
  for (const mentah of arr) {
    const k = mentah.replace(/^\{\{\s*/, "").replace(/\s*\}\}$/, "").trim();
    if (!k) continue;
    if (!/^[A-Za-z0-9_]{1,60}$/.test(k)) return null;
    if (!out.includes(k)) out.push(k);
  }
  return out.length <= 100 ? out : null;
}

export interface TemplateDocInput {
  kode_template: string;
  nama_template: string;
  google_doc_id: string;
  daftar_placeholder: string[];
  is_aktif: boolean;
}

/**
 * `google_doc_id` boleh berupa link atau ID (diurai di sini).
 * `daftar_placeholder` kosong + kode standar -> memakai daftar standar Bagian 5.
 */
export function validateTemplateDocInput(raw: unknown): ValidationResult<TemplateDocInput> {
  const errors: string[] = [];
  const b = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;

  const kode = teks(b.kode_template).toUpperCase();
  if (!kode) errors.push("Kode template wajib diisi.");
  else if (!RE_KODE_TEMPLATE.test(kode)) {
    errors.push("Kode template: huruf besar, angka, underscore; diawali huruf; 3-40 karakter.");
  }

  const nama = teks(b.nama_template);
  if (!nama) errors.push("Nama template wajib diisi.");
  else if (nama.length > 150) errors.push("Nama template maksimal 150 karakter.");

  const docId = parseGoogleDocId(b.google_doc_id);
  if (!teks(b.google_doc_id)) errors.push("Link atau ID Google Docs wajib diisi.");
  else if (!docId) {
    errors.push("Link/ID Google Docs tidak valid. Tempel link dokumen Google Docs (bukan Sheets/Slides/link terbit ke web).");
  }

  let placeholder = parseDaftarPlaceholder(b.daftar_placeholder);
  if (placeholder === null) {
    errors.push("Daftar placeholder tidak valid: gunakan huruf/angka/underscore, maksimal 100 kunci.");
    placeholder = [];
  } else if (placeholder.length === 0) {
    placeholder = KODE_TEMPLATE_STANDAR.find((k) => k.kode === kode)?.placeholder.slice() ?? [];
  }

  if (errors.length || !docId) return { ok: false, errors };
  return {
    ok: true,
    data: {
      kode_template: kode,
      nama_template: nama,
      google_doc_id: docId,
      daftar_placeholder: placeholder,
      is_aktif: bool(b.is_aktif, true),
    },
  };
}

/* ---------- Indikator Nilai (global) ---------- */

export const TARGET_PERAN = ["PETUGAS", "PENGAWAS"] as const;
export const KATEGORI_NILAI = ["PENILAIAN", "SUPERVISI"] as const;
export const SKALA_MIN = 1;
export const SKALA_MAX = 10;

export type TargetPeran = (typeof TARGET_PERAN)[number];
export type KategoriNilai = (typeof KATEGORI_NILAI)[number];

export interface IndikatorInput {
  target_peran: TargetPeran;
  kategori: KategoriNilai;
  pertanyaan: string;
  /** null = otomatis (paling akhir pada target_peran + kategori yang sama). */
  urutan: number | null;
  is_aktif: boolean;
}

export function validateIndikatorInput(raw: unknown): ValidationResult<IndikatorInput> {
  const errors: string[] = [];
  const b = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;

  const peran = teks(b.target_peran).toUpperCase();
  if (!(TARGET_PERAN as readonly string[]).includes(peran)) errors.push("Target peran harus PETUGAS atau PENGAWAS.");

  const kategori = teks(b.kategori).toUpperCase();
  if (!(KATEGORI_NILAI as readonly string[]).includes(kategori)) errors.push("Kategori harus PENILAIAN atau SUPERVISI.");

  const pertanyaan = teks(b.pertanyaan);
  if (!pertanyaan) errors.push("Pertanyaan wajib diisi.");
  else if (pertanyaan.length < 5) errors.push("Pertanyaan minimal 5 karakter.");
  else if (pertanyaan.length > 300) errors.push("Pertanyaan maksimal 300 karakter.");

  const urutan = bulat(b.urutan, 1, 9999);
  if (Number.isNaN(urutan)) errors.push("Urutan harus bilangan bulat 1-9999 atau dikosongkan.");

  if (errors.length) return { ok: false, errors };
  return {
    ok: true,
    data: {
      target_peran: peran as TargetPeran,
      kategori: kategori as KategoriNilai,
      pertanyaan,
      urutan: urutan as number | null,
      is_aktif: bool(b.is_aktif, true),
    },
  };
}
