/**
 * validators.ts — Helper validasi murni (tanpa dependensi, aman di server & client).
 * Dibuat pertama kali di P2.2 (validasi input petugas / users).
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
