import { namaProper } from "@/lib/nama";
/**
 * validators.ts — Helper validasi murni (tanpa dependensi, aman di server & client).
 * Dibuat pertama kali di P2.2 (validasi input petugas / users). P2.5: jenis upload, template Docs, indikator.
 * P3.1: kegiatan. P3.2: aturan upload dokumen kegiatan (ukuran, ekstensi, nama file).
 * P4.1: penugasan. P4.2: ST per orang. P4.3: ST mode LAMPIRAN (nomor beda per status tugas).
 * P4.3b: dasar surat tugas (Menimbang) + sebutan tugas pada kegiatan.
 * P5.4a: mode_cadangan kegiatan (PER_PETUGAS | GLOBAL_KAB).
 */

export const STATUS_PEGAWAI = ["ASN", "MITRA"] as const;
// P5.3b: VIEWER = hanya-lihat semua kegiatan (Aturan 18). RL.1: KETUA_TIM = boleh membuat kegiatan.
export const ROLE_GLOBAL = ["ADMIN", "KETUA_TIM", "USER", "VIEWER"] as const;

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
    errors.push("Role harus ADMIN, KETUA_TIM, USER, atau VIEWER.");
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
      nama_lengkap: status === "MITRA" ? namaProper(nama_lengkap) : nama_lengkap,
      status_pegawai: status as StatusPegawai,
      pangkat,
      golongan,
      jabatan,
      role_global: role as RoleGlobalInput,
    },
  };
}

/** Bersihkan kata kunci pencarian agar aman dipakai di filter PostgREST `or(...ilike...)`. */
/** Batas panjang teks master anggaran (form dan impor Excel). */
export const MAKS_PANJANG_ANGGARAN = {
  program: 300,
  kegiatan_anggaran: 300,
  output: 300,
  komponen: 300,
  akun: 50,
  label_ringkas: 150,
} as const;

export function cleanSearchTerm(q: string): string {
  return q.replace(/[,()%*\\"]/g, " ").replace(/\s+/g, " ").trim().slice(0, 60);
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
  4: "Perjadin & Adm.",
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
    placeholder: ["no_spd", "nama_instansi", "nama_pelaksana", "maksud_perjadin", "tempat_berangkat", "tempat_tujuan", "lama_perjadin", "tgl_berangkat", "tgl_kembali", "program", "kegiatan_anggaran", "komponen", "mata_anggaran", "nama", "nip_id", "pangkat_gol", "jabatan", "status_pegawai", "status_tugas", "uraian_kegiatan", "periode", "lokasi"],
  },
  { kode: "SPD_BELAKANG", nama: "SPD Halaman Belakang", placeholder: ["no_surat_tugas", "tgl_surat_tugas", "nama_kegiatan", "nama", "nip_id", "pangkat_gol", "jabatan", "status_pegawai", "status_tugas", "uraian_kegiatan", "periode", "lokasi"] },
  {
    kode: "KWITANSI",
    nama: "Kwitansi",
    placeholder: ["nominal_angka", "nominal_terbilang", "untuk_pembayaran", "kec_asal", "kec_tujuan", "tgl_kwitansi", "nama_bendahara", "nip_bendahara", "nama_ppk", "nip_ppk", "nama_pelaksana", "nip_nik_pelaksana", "nama", "nip_id", "pangkat_gol", "jabatan", "status_pegawai", "status_tugas", "uraian_kegiatan", "periode", "lokasi"],
  },
  {
    kode: "DP_RIIL",
    nama: "Daftar Pengeluaran Riil",
    placeholder: ["nama_pelaksana", "nip_nik_pelaksana", "tgl_spd", "no_spd", "nominal_angka", "nominal_terbilang", "nama_ppk", "nip_ppk", "nama", "nip_id", "pangkat_gol", "jabatan", "status_pegawai", "status_tugas", "uraian_kegiatan", "periode", "lokasi"],
  },
  {
    kode: "PERNYATAAN_KENDARAAN",
    nama: "Pernyataan Kendaraan Dinas",
    placeholder: ["nama_pelaksana", "nip_nik_pelaksana", "pangkat_golongan", "jabatan", "no_surat_tugas", "tgl_surat_tugas", "tgl_perjalanan", "nama", "nip_id", "pangkat_gol", "status_pegawai", "status_tugas", "uraian_kegiatan", "periode", "lokasi"],
  },
  {
    kode: "REKAP_TRANSLOK",
    nama: "Rekap Transport Lokal",
    placeholder: ["program", "kegiatan_anggaran", "output", "komponen", "akun", "kabupaten", "total_biaya", "no", "nama", "nik_nip", "asal_tujuan", "tgl_berangkat", "lama", "biaya", "nama_ppk", "nip_ppk", "nama_bendahara", "nip_bendahara", "nama_pembuat_daftar", "nip_pembuat_daftar", "nip_id", "pangkat_gol", "jabatan", "status_pegawai", "status_tugas", "uraian_kegiatan", "periode", "lokasi"],
  },
  {
    kode: "ST_INDIVIDU",
    nama: "Surat Tugas (Per Orang)",
    placeholder: ["no_surat_tugas", "tgl_surat_tugas", "nama_kegiatan", "nama_pejabat_ttd", "dasar_surat_pengirim", "dasar_surat_nomor", "dasar_surat_tanggal", "dasar_surat_perihal", "sebutan_tugas", "nama", "nip_id", "pangkat_gol", "jabatan", "status_tugas", "uraian_kegiatan", "periode", "lokasi"],
  },
  {
    kode: "ST_LAMPIRAN",
    nama: "Surat Tugas (Lampiran)",
    placeholder: ["no_surat_tugas", "tgl_surat_tugas", "nama_kegiatan", "nama_pejabat_ttd", "dasar_surat_pengirim", "dasar_surat_nomor", "dasar_surat_tanggal", "dasar_surat_perihal", "sebutan_tugas", "no", "nama", "nip_id", "pangkat_gol", "jabatan", "status_tugas", "uraian_kegiatan", "periode", "lokasi"],
  },
  {
    kode: "LAP_PERJADIN",
    nama: "Laporan Perjalanan Dinas",
    placeholder: ["nama_pelaksana", "lokasi_tujuan", "jadwal", "kode_anggaran", "judul_kegiatan", "jam", "uraian", "nama_dikunjungi", "foto_1", "foto_2", "foto_3", "foto_4", "foto_5", "nama", "nip_id", "pangkat_gol", "jabatan", "status_pegawai", "status_tugas", "uraian_kegiatan", "periode", "lokasi"],
  },
  { kode: "DAFTAR_HADIR", nama: "Daftar Hadir", placeholder: ["nama_kegiatan", "tgl_kegiatan", "lokasi_pelatihan", "no", "nama", "nip_id", "pangkat_gol", "jabatan", "status_pegawai", "status_tugas", "uraian_kegiatan", "periode", "lokasi", "ttd_kiri", "ttd_kanan"] },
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

/* ======================================================================
 * P3.1 — Kegiatan (Pelatihan / Brifing / Rapat & Lapangan)
 * ====================================================================== */

export const TIPE_KEGIATAN = ["RAPAT_RUTIN", "LAPANGAN"] as const;
export const STATUS_KEGIATAN_FORM = ["DRAFT", "AKTIF", "SELESAI"] as const;

export type TipeKegiatan = (typeof TIPE_KEGIATAN)[number];

/** P5.4a (Aturan 15) — cara cadangan sampel: tiap petugas punya cadangan sendiri, atau target total kabupaten dialihkan antar petugas. */
export const MODE_CADANGAN = ["PER_PETUGAS", "GLOBAL_KAB"] as const;
export type ModeCadangan = (typeof MODE_CADANGAN)[number];
export type StatusKegiatanForm = (typeof STATUS_KEGIATAN_FORM)[number];

export const RE_TANGGAL = /^\d{4}-\d{2}-\d{2}$/;
export const RE_KODE_KEGIATAN = /^[A-Za-z0-9][A-Za-z0-9._\/-]{1,39}$/;

export function tanggalValid(s: string): boolean {
  if (!RE_TANGGAL.test(s)) return false;
  const d = new Date(s + "T00:00:00Z");
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

export interface KegiatanInput {
  /** null = dibuat otomatis oleh server (mis. LP-2026-001). */
  kode_kegiatan: string | null;
  nama_kegiatan: string;
  tipe_kegiatan: TipeKegiatan;
  /** null = tidak dipilih (khusus Admin; non-Admin selalu dirinya sendiri di server). */
  ketua_tim_id: string | null;
  anggaran_id: string | null;
  tgl_mulai: string;
  tgl_selesai: string;
  lokasi_pelatihan: string;
  wajib_foto_sampel: boolean;
  status_kegiatan: StatusKegiatanForm;
  operator_ids: string[];
  /** P4.3b — Dasar Surat Tugas (hanya LAPANGAN; RAPAT_RUTIN selalu null). 4 field dasar_surat_* diisi semua atau kosong semua. */
  dasar_surat_pengirim: string | null;
  dasar_surat_nomor: string | null;
  dasar_surat_tanggal: string | null;
  dasar_surat_perihal: string | null;
  sebutan_tugas: string | null;
  /** P5.4a — hanya LAPANGAN; RAPAT_RUTIN selalu PER_PETUGAS; kosong = PER_PETUGAS. */
  mode_cadangan: ModeCadangan;
  /** PL.1 — bukti pulsa per termin (default mati). */
  pulsa_pelatihan: boolean;
  pulsa_pelatihan_tugas: string[];
  pulsa_pelatihan_pegawai: string[];
  pulsa_lapangan: boolean;
  pulsa_lapangan_tugas: string[];
  pulsa_lapangan_pegawai: string[];
  /** 10.1 — tahap opsional (hanya LAPANGAN; RAPAT_RUTIN selalu nilai default). */
  ada_pelatihan: boolean;
  ada_translok: boolean;
  ada_updating: boolean;
}

/**
 * Validasi form kegiatan (POST & PUT, data lama digabung dulu oleh pemanggil).
 * `tahun_anggaran` TIDAK diterima dari form: selalu = tahun_aktif saat dibuat, tidak bisa diubah.
 * `RAPAT_RUTIN` tidak memakai `wajib_foto_sampel` (dipaksa false).
 */
export function validateKegiatanInput(raw: unknown): ValidationResult<KegiatanInput> {
  const errors: string[] = [];
  const b = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;

  const kodeMentah = teks(b.kode_kegiatan);
  if (kodeMentah && !RE_KODE_KEGIATAN.test(kodeMentah)) {
    errors.push("Kode kegiatan 2-40 karakter (huruf, angka, titik, strip, garis miring) tanpa spasi, atau kosongkan agar dibuat otomatis.");
  }

  const nama = teks(b.nama_kegiatan);
  if (!nama) errors.push("Nama kegiatan wajib diisi.");
  else if (nama.length < 3) errors.push("Nama kegiatan minimal 3 karakter.");
  else if (nama.length > 200) errors.push("Nama kegiatan maksimal 200 karakter.");

  const tipe = teks(b.tipe_kegiatan).toUpperCase();
  if (!(TIPE_KEGIATAN as readonly string[]).includes(tipe)) {
    errors.push("Tipe kegiatan harus RAPAT_RUTIN atau LAPANGAN.");
  }

  const ketua = teks(b.ketua_tim_id);
  if (ketua && !RE_UUID.test(ketua)) errors.push("Ketua Tim tidak valid.");

  const anggaran = teks(b.anggaran_id);
  if (anggaran && !RE_UUID.test(anggaran)) errors.push("Anggaran tidak valid.");

  const tglMulai = teks(b.tgl_mulai);
  const tglSelesai = teks(b.tgl_selesai);
  if (!tglMulai) errors.push("Tanggal mulai wajib diisi.");
  else if (!tanggalValid(tglMulai)) errors.push("Tanggal mulai tidak valid (format YYYY-MM-DD).");
  if (!tglSelesai) errors.push("Tanggal selesai wajib diisi.");
  else if (!tanggalValid(tglSelesai)) errors.push("Tanggal selesai tidak valid (format YYYY-MM-DD).");
  if (tanggalValid(tglMulai) && tanggalValid(tglSelesai) && tglSelesai < tglMulai) {
    errors.push("Tanggal selesai tidak boleh sebelum tanggal mulai.");
  }

  const lokasi = teks(b.lokasi_pelatihan);
  // 10.2b: Lapangan tanpa pelatihan boleh tanpa lokasi.
  const tanpaPelatihan = tipe === "LAPANGAN" && !bool(b.ada_pelatihan, true);
  if (!lokasi && !tanpaPelatihan) errors.push("Lokasi pelatihan / rapat wajib diisi.");
  else if (lokasi.length > 200) errors.push("Lokasi maksimal 200 karakter.");

  const status = teks(b.status_kegiatan).toUpperCase() || "AKTIF";
  if (!(STATUS_KEGIATAN_FORM as readonly string[]).includes(status)) {
    errors.push("Status harus DRAFT, AKTIF, atau SELESAI (arsip lewat tombol Arsipkan).");
  }

  const opsRaw = Array.isArray(b.operator_ids) ? b.operator_ids : b.operator_ids ? [b.operator_ids] : [];
  const operator_ids: string[] = [];
  for (const o of opsRaw) {
    const id = teks(o);
    if (!id) continue;
    if (!RE_UUID.test(id)) {
      errors.push("Ada Operator yang tidak valid.");
      break;
    }
    if (!operator_ids.includes(id)) operator_ids.push(id);
  }
  if (operator_ids.length > 20) errors.push("Operator maksimal 20 orang.");
  if (ketua && operator_ids.includes(ketua)) errors.push("Ketua Tim tidak perlu dipilih lagi sebagai Operator.");

  // P4.3b — Dasar Surat Tugas (hanya LAPANGAN).
  const lapangan = tipe === "LAPANGAN";
  const dPengirim = lapangan ? teks(b.dasar_surat_pengirim) : "";
  const dNomor = lapangan ? teks(b.dasar_surat_nomor) : "";
  const dTanggal = lapangan ? teks(b.dasar_surat_tanggal) : "";
  const dPerihal = lapangan ? teks(b.dasar_surat_perihal) : "";
  const sebutan = lapangan ? teks(b.sebutan_tugas) : "";
  const terisi = [dPengirim, dNomor, dTanggal, dPerihal].filter(Boolean).length;
  if (terisi > 0 && terisi < 4) errors.push("Dasar Surat Tugas: pengirim, nomor, tanggal, dan perihal harus diisi semua atau dikosongkan semua.");
  if (dTanggal && !tanggalValid(dTanggal)) errors.push("Tanggal surat dasar tidak valid (format YYYY-MM-DD).");
  if (dPengirim.length > 300) errors.push("Pengirim surat dasar maksimal 300 karakter.");
  if (dPerihal.length > 300) errors.push("Perihal surat dasar maksimal 300 karakter.");
  if (dNomor.length > 100) errors.push("Nomor surat dasar maksimal 100 karakter.");
  if (sebutan.length > 300) errors.push("Sebutan tugas maksimal 300 karakter.");

  // P5.4a — mode cadangan (hanya LAPANGAN; kosong = PER_PETUGAS).
  const modeMentah = teks(b.mode_cadangan).toUpperCase();
  if (modeMentah && !(MODE_CADANGAN as readonly string[]).includes(modeMentah)) {
    errors.push("Cara cadangan harus PER_PETUGAS atau GLOBAL_KAB.");
  }
  const modeCadangan: ModeCadangan = lapangan && modeMentah === "GLOBAL_KAB" ? "GLOBAL_KAB" : "PER_PETUGAS";

  // PL.1 — pulsa: termin lapangan hanya untuk LAPANGAN.
  const pilih = (x: unknown, sah: readonly string[], def: string) =>
    Array.isArray(x) ? sah.filter((s) => x.includes(s)) : [def];
  const pulsa = {
    pulsa_pelatihan: bool(b.pulsa_pelatihan, false),
    pulsa_pelatihan_tugas: pilih(b.pulsa_pelatihan_tugas, ["PENDATAAN", "PENGAWASAN", "SUPERVISI"], "PENDATAAN"),
    pulsa_pelatihan_pegawai: pilih(b.pulsa_pelatihan_pegawai, STATUS_PEGAWAI, "MITRA"),
    pulsa_lapangan: lapangan && bool(b.pulsa_lapangan, false),
    pulsa_lapangan_tugas: pilih(b.pulsa_lapangan_tugas, ["PENDATAAN", "PENGAWASAN", "SUPERVISI"], "PENDATAAN"),
    pulsa_lapangan_pegawai: pilih(b.pulsa_lapangan_pegawai, STATUS_PEGAWAI, "MITRA"),
  };
  if (pulsa.pulsa_pelatihan && (!pulsa.pulsa_pelatihan_tugas.length || !pulsa.pulsa_pelatihan_pegawai.length)) {
    errors.push("Pulsa pelatihan: pilih minimal satu tugas dan satu jenis pegawai.");
  }
  if (pulsa.pulsa_lapangan && (!pulsa.pulsa_lapangan_tugas.length || !pulsa.pulsa_lapangan_pegawai.length)) {
    errors.push("Pulsa lapangan: pilih minimal satu tugas dan satu jenis pegawai.");
  }

  if (errors.length) return { ok: false, errors };
  return {
    ok: true,
    data: {
      ...pulsa,
      ada_pelatihan: lapangan ? bool(b.ada_pelatihan, true) : true,
      ada_translok: lapangan ? bool(b.ada_translok, true) : true,
      ada_updating: lapangan ? bool(b.ada_updating, false) : false,
      dasar_surat_pengirim: dPengirim || null,
      dasar_surat_nomor: dNomor || null,
      dasar_surat_tanggal: dTanggal || null,
      dasar_surat_perihal: dPerihal || null,
      sebutan_tugas: sebutan || null,
      mode_cadangan: modeCadangan,
      kode_kegiatan: kodeMentah || null,
      nama_kegiatan: nama,
      tipe_kegiatan: tipe as TipeKegiatan,
      ketua_tim_id: ketua || null,
      anggaran_id: anggaran || null,
      tgl_mulai: tglMulai,
      tgl_selesai: tglSelesai,
      lokasi_pelatihan: lokasi,
      wajib_foto_sampel: tipe === "LAPANGAN" ? bool(b.wajib_foto_sampel, false) : false,
      status_kegiatan: status as StatusKegiatanForm,
      operator_ids,
    },
  };
}

/* ======================================================================
 * P3.2 — Upload dokumen kegiatan (dokumen_kegiatan)
 * Murni & aman di client: dipakai server (route) dan client (pra-cek sebelum kirim).
 * ====================================================================== */

/**
 * Batas ukuran satu file. Vercel membatasi body request Route Handler ±4,5 MB
 * (termasuk overhead multipart), jadi 4 MB adalah batas aman.
 */
export const DOKUMEN_MAX_BYTES = 4 * 1024 * 1024;
/** Maksimum jumlah file per jenis dokumen per kegiatan (pagar anti-salah-pakai). */
export const DOKUMEN_MAX_PER_JENIS = 20;

/** MIME ditetapkan server dari ekstensi (tipe kiriman browser tidak dipercaya). */
export const MIME_BY_EXT: Record<string, string> = {
  pdf: "application/pdf",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ppt: "application/vnd.ms-powerpoint",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  zip: "application/zip",
};

/** Ekstensi huruf kecil tanpa titik ("Surat.PDF" -> "pdf"); tanpa ekstensi -> "". */
export function ekstensiFile(namaFile: string): string {
  const nama = String(namaFile ?? "").trim();
  const i = nama.lastIndexOf(".");
  if (i <= 0 || i === nama.length - 1) return "";
  return nama.slice(i + 1).toLowerCase();
}

/** MIME dari ekstensi; tak dikenal -> "application/octet-stream". */
export function mimeDariEkstensi(ext: string): string {
  return MIME_BY_EXT[String(ext ?? "").toLowerCase()] ?? "application/octet-stream";
}

/**
 * Nama file aman untuk disimpan: buang path, karakter kontrol & pemisah path,
 * rapikan spasi, maksimal 150 karakter dengan ekstensi tetap dipertahankan.
 */
export function bersihkanNamaFile(nama: string, fallback = "dokumen"): string {
  const dasar = String(nama ?? "").split(/[\\/]/).pop() ?? "";
  // eslint-disable-next-line no-control-regex
  const bersih = dasar.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
  if (!bersih) return fallback;
  if (bersih.length <= 150) return bersih;
  const ext = ekstensiFile(bersih);
  if (!ext || ext.length > 10) return bersih.slice(0, 150).trim();
  return `${bersih.slice(0, 150 - ext.length - 1).trim()}.${ext}`;
}

export const PESAN_ISI_TIDAK_COCOK = "Isi file tidak sesuai dengan jenisnya. Pilih file asli, jangan hanya mengganti nama ekstensinya.";

/** Cocokkan byte awal file dengan ekstensinya (JPG/PNG saling diterima). */
export async function isiBerkasCocok(berkas: Blob, namaFile: string): Promise<boolean> {
  const b = new Uint8Array(await berkas.slice(0, 1024).arrayBuffer());
  const awal = (...x: number[]) => x.every((v, i) => b[i] === v);
  const zip = awal(0x50, 0x4b);
  const ext = ekstensiFile(namaFile);
  if (["jpg", "jpeg", "png"].includes(ext)) return awal(0xff, 0xd8, 0xff) || awal(0x89, 0x50, 0x4e, 0x47);
  if (ext === "pdf") return String.fromCharCode(...b).includes("%PDF");
  if (["docx", "xlsx", "pptx", "zip"].includes(ext)) return zip;
  if (["doc", "xls", "ppt"].includes(ext)) return zip || awal(0xd0, 0xcf, 0x11, 0xe0);
  return true;
}

/**
 * Periksa satu file terhadap aturan jenis upload. Mengembalikan pesan galat
 * (bahasa Indonesia) atau null bila lolos. `formatIzin` = "pdf,jpg,png".
 */
export function periksaFileUpload(i: { namaFile: string; ukuranByte: number; formatIzin: string }): string | null {
  if (!Number.isFinite(i.ukuranByte) || i.ukuranByte <= 0) return "File kosong.";
  if (i.ukuranByte > DOKUMEN_MAX_BYTES) {
    const mb = (i.ukuranByte / (1024 * 1024)).toFixed(1).replace(".", ",");
    return `Ukuran file ${mb} MB melebihi batas ${DOKUMEN_MAX_BYTES / (1024 * 1024)} MB.`;
  }
  const ext = ekstensiFile(i.namaFile);
  const izin = String(i.formatIzin ?? "")
    .split(",")
    .map((x) => x.trim().toLowerCase())
    .filter(Boolean);
  if (!ext) return "File harus memiliki ekstensi (mis. .pdf).";
  if (!izin.includes(ext)) {
    return `Format .${ext} tidak diizinkan untuk dokumen ini. Format yang diizinkan: ${izin.join(", ")}.`;
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* P4.1 — Penugasan petugas (tabel penugasan_petugas)                  */
/* ------------------------------------------------------------------ */

export const STATUS_TUGAS = ["PENDATAAN", "PENGAWASAN", "SUPERVISI"] as const;
export type StatusTugas = (typeof STATUS_TUGAS)[number];
export const NAMA_STATUS_TUGAS: Record<StatusTugas, string> = {
  PENDATAAN: "Pencacah",
  PENGAWASAN: "Pengawas",
  SUPERVISI: "Supervisor",
};
/** Batas jumlah perjadin per petugas dan jumlah petugas yang ditambahkan sekali kirim. */
export const MAKS_PERJADIN = 50;
export const MAKS_PETUGAS_SEKALI = 100;

export interface PenugasanInput {
  status_tugas: StatusTugas;
  uraian_kegiatan: string;
  tgl_mulai_tugas: string;
  tgl_selesai_tugas: string;
  kec_id: string | null;
  desa_id: string | null;
  pengawas_id: string | null;
  max_perjadin: number;
}

/** Validasi bidang penugasan (tanpa petugas). `desa_id` hanya boleh bila `kec_id` terisi. Keberadaan rujukan dicek server. */
export function validatePenugasanInput(raw: unknown): ValidationResult<PenugasanInput> {
  const errors: string[] = [];
  const b = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;

  const status = teks(b.status_tugas).toUpperCase();
  if (!(STATUS_TUGAS as readonly string[]).includes(status)) errors.push("Status tugas harus PENDATAAN, PENGAWASAN, atau SUPERVISI.");

  const uraian = teks(b.uraian_kegiatan);
  if (uraian.length < 3) errors.push("Uraian kegiatan wajib diisi (minimal 3 karakter).");
  else if (uraian.length > 500) errors.push("Uraian kegiatan maksimal 500 karakter.");

  const mulai = teks(b.tgl_mulai_tugas);
  const selesai = teks(b.tgl_selesai_tugas);
  if (!tanggalValid(mulai)) errors.push("Tanggal mulai tugas tidak valid (format YYYY-MM-DD).");
  if (!tanggalValid(selesai)) errors.push("Tanggal selesai tugas tidak valid (format YYYY-MM-DD).");
  if (tanggalValid(mulai) && tanggalValid(selesai) && selesai < mulai) errors.push("Tanggal selesai tugas tidak boleh sebelum tanggal mulai.");

  const idOpsional = (v: unknown, nama: string): string | null => {
    const s = teks(v);
    if (!s) return null;
    if (!RE_UUID.test(s)) {
      errors.push(`${nama} tidak valid.`);
      return null;
    }
    return s;
  };
  const kec = idOpsional(b.kec_id, "Kecamatan");
  const desa = idOpsional(b.desa_id, "Desa");
  if (desa && !kec) errors.push("Pilih kecamatan sebelum memilih desa.");
  const pengawas = idOpsional(b.pengawas_id, "Pengawas");

  let maks = 0;
  const m = teks(b.max_perjadin);
  if (m !== "") {
    const n = Number(m);
    if (!Number.isInteger(n) || n < 0 || n > MAKS_PERJADIN) errors.push(`Maksimal perjadin harus bilangan bulat 0–${MAKS_PERJADIN}.`);
    else maks = n;
  }

  if (errors.length) return { ok: false, errors };
  return {
    ok: true,
    data: {
      status_tugas: status as StatusTugas,
      uraian_kegiatan: uraian,
      tgl_mulai_tugas: mulai,
      tgl_selesai_tugas: selesai,
      kec_id: kec,
      desa_id: desa,
      pengawas_id: pengawas,
      max_perjadin: maks,
    },
  };
}

/** Daftar id (UUID) unik, 1..maks. Dipakai untuk `user_ids` (tambah) dan `tugas_ids` (set pengawas massal). */
export function validateDaftarId(raw: unknown, nama: string, maks: number): ValidationResult<string[]> {
  const arr = Array.isArray(raw) ? raw : [];
  const unik = Array.from(new Set(arr.map((x) => teks(x))));
  if (unik.length === 0) return { ok: false, errors: [`Pilih minimal 1 ${nama}.`] };
  if (unik.length > maks) return { ok: false, errors: [`Maksimal ${maks} ${nama} sekali proses.`] };
  if (unik.some((x) => !RE_UUID.test(x))) return { ok: false, errors: [`Ada ${nama} yang tidak valid.`] };
  return { ok: true, data: unik };
}

/* ------------------------------------------------------------------ */
/* P4.2 — Surat Tugas mode PER_ORANG                                   */
/* ------------------------------------------------------------------ */

/** Maks. ST yang dibuat per permintaan (tiap ST = 1 render Docs + 2 export; hindari batas waktu Vercel). Klien memanggil berulang. */
export const MAKS_ST_SEKALI = 3;
export const MAKS_NO_SURAT = 100;

export interface SuratTugasPerOrangInput {
  tgl_surat: string; // YYYY-MM-DD
  pejabat_ttd_id: string | null; // null = pakai default pengaturan_instansi
  items: { tugas_id: string; no_surat: string }[];
}

export function validateSuratTugasPerOrang(raw: unknown): ValidationResult<SuratTugasPerOrangInput> {
  const r = (raw ?? {}) as Record<string, unknown>;
  const errors: string[] = [];

  const tgl = teks(r.tgl_surat);
  if (!tanggalValid(tgl)) errors.push("Tanggal surat tidak valid (format YYYY-MM-DD).");

  const pj = teks(r.pejabat_ttd_id);
  if (pj && !RE_UUID.test(pj)) errors.push("Pejabat penandatangan tidak valid.");

  const arr = Array.isArray(r.items) ? (r.items as unknown[]) : [];
  if (arr.length === 0) errors.push("Pilih minimal 1 petugas.");
  if (arr.length > MAKS_ST_SEKALI) errors.push(`Maksimal ${MAKS_ST_SEKALI} surat tugas per permintaan.`);

  const items: { tugas_id: string; no_surat: string }[] = [];
  const idSet = new Set<string>();
  const noSet = new Set<string>();
  arr.slice(0, MAKS_ST_SEKALI).forEach((x, i) => {
    const o = (x ?? {}) as Record<string, unknown>;
    const tugas_id = teks(o.tugas_id);
    const no_surat = teks(o.no_surat).replace(/\s+/g, " ");
    if (!RE_UUID.test(tugas_id)) return void errors.push(`Baris ${i + 1}: penugasan tidak valid.`);
    if (!no_surat) return void errors.push(`Baris ${i + 1}: nomor surat wajib diisi.`);
    if (no_surat.length > MAKS_NO_SURAT) return void errors.push(`Baris ${i + 1}: nomor surat maks. ${MAKS_NO_SURAT} karakter.`);
    if (idSet.has(tugas_id)) return void errors.push(`Baris ${i + 1}: petugas dobel.`);
    if (noSet.has(no_surat.toLowerCase())) return void errors.push(`Baris ${i + 1}: nomor surat "${no_surat}" dobel (nomor ST harus beda per orang).`);
    idSet.add(tugas_id);
    noSet.add(no_surat.toLowerCase());
    items.push({ tugas_id, no_surat });
  });

  if (errors.length) return { ok: false, errors };
  return { ok: true, data: { tgl_surat: tgl, pejabat_ttd_id: pj || null, items } };
}

/* ------------------------------------------------------------------ */
/* P4.3 — Surat Tugas mode LAMPIRAN (nomor ST beda per status tugas)   */
/* ------------------------------------------------------------------ */

/**
 * T1a — default: satu ST per status tugas DAN per jenis pegawai (MITRA / ASN) => maks. 6 per permintaan.
 * gabung=true: satu ST per status tugas (jenis "SEMUA", Mitra+ASN dalam satu surat) => maks. 3.
 */
export const JENIS_LAMPIRAN = ["MITRA", "ASN", "SEMUA"] as const;
export type JenisLampiran = (typeof JENIS_LAMPIRAN)[number];
export const MAKS_ST_LAMPIRAN_SEKALI = STATUS_TUGAS.length * 2;

export interface SuratTugasLampiranInput {
  tgl_surat: string; // YYYY-MM-DD
  pejabat_ttd_id: string | null; // null = pakai default pengaturan_instansi
  gabung: boolean; // true = Mitra+ASN satu surat per status tugas
  items: { status_tugas: StatusTugas; jenis: JenisLampiran; no_surat: string }[];
}

export function validateSuratTugasLampiran(raw: unknown): ValidationResult<SuratTugasLampiranInput> {
  const r = (raw ?? {}) as Record<string, unknown>;
  const errors: string[] = [];

  const tgl = teks(r.tgl_surat);
  if (!tanggalValid(tgl)) errors.push("Tanggal surat tidak valid (format YYYY-MM-DD).");

  const pj = teks(r.pejabat_ttd_id);
  if (pj && !RE_UUID.test(pj)) errors.push("Pejabat penandatangan tidak valid.");

  const gabung = r.gabung === true || r.gabung === "true";
  const maks = gabung ? STATUS_TUGAS.length : MAKS_ST_LAMPIRAN_SEKALI;

  const arr = Array.isArray(r.items) ? (r.items as unknown[]) : [];
  if (arr.length === 0) errors.push("Pilih minimal 1 kelompok tugas.");
  if (arr.length > maks) errors.push(`Maksimal ${maks} surat tugas per permintaan.`);

  const items: { status_tugas: StatusTugas; jenis: JenisLampiran; no_surat: string }[] = [];
  const kunciSet = new Set<string>();
  const noSet = new Set<string>();
  arr.slice(0, maks).forEach((x, i) => {
    const o = (x ?? {}) as Record<string, unknown>;
    const status = teks(o.status_tugas).toUpperCase();
    const no_surat = teks(o.no_surat).replace(/\s+/g, " ");
    const jenis = (gabung ? "SEMUA" : teks(o.jenis).toUpperCase()) as JenisLampiran;
    if (!(STATUS_TUGAS as readonly string[]).includes(status)) return void errors.push(`Baris ${i + 1}: status tugas tidak valid.`);
    if (!gabung && jenis !== "MITRA" && jenis !== "ASN") return void errors.push(`Baris ${i + 1}: jenis harus MITRA atau ASN.`);
    if (!no_surat) return void errors.push(`Baris ${i + 1}: nomor surat wajib diisi.`);
    if (no_surat.length > MAKS_NO_SURAT) return void errors.push(`Baris ${i + 1}: nomor surat maks. ${MAKS_NO_SURAT} karakter.`);
    const kunci = `${status}:${jenis}`;
    if (kunciSet.has(kunci)) return void errors.push(`Baris ${i + 1}: kelompok ${status} (${jenis}) dobel.`);
    if (noSet.has(no_surat.toLowerCase())) return void errors.push(`Baris ${i + 1}: nomor surat "${no_surat}" dobel (tiap surat harus bernomor sendiri).`);
    kunciSet.add(kunci);
    noSet.add(no_surat.toLowerCase());
    items.push({ status_tugas: status as StatusTugas, jenis, no_surat });
  });

  if (errors.length) return { ok: false, errors };
  return { ok: true, data: { tgl_surat: tgl, pejabat_ttd_id: pj || null, gabung, items } };
}
