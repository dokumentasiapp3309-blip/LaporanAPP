/** Aturan hak akses kegiatan: murni, tanpa DB, agar bisa dites. */

export interface HakKegiatan {
  bisaLihat: boolean;
  /** Ubah data kegiatan: Admin, pembuat, Ketua Tim, Operator (tidak bila ARSIP). */
  bisaUbah: boolean;
  /** Ubah Ketua Tim / Operator / status: Admin, pembuat, Ketua Tim (tidak bila ARSIP). */
  bisaKelolaTim: boolean;
  /** Arsipkan: sama dengan bisaKelolaTim. */
  bisaArsip: boolean;
  /** Hapus permanen: hanya ADMIN. */
  bisaHapus: boolean;
  /** Label peran pengguna di kegiatan ini: Admin, Ketua Tim, Pembuat, Operator, Pengawas, Petugas. */
  peranSaya: string[];
}

export interface HitungHakInput {
  isAdmin: boolean;
  /** P5.3b: role_global = VIEWER -> lihat semua kegiatan, semua hak tulis false. */
  isViewer?: boolean;
  userId: string;
  kegiatan: { created_by: string | null; ketua_tim_id: string | null; status_kegiatan: string };
  /** Peran user di tabel kegiatan_role untuk kegiatan ini. */
  peranRole: string[];
  adaTugasSebagaiPetugas: boolean;
  adaTugasSebagaiPengawas: boolean;
}

/** Murni (tanpa DB): aturan hak akses kegiatan, satu sumber kebenaran untuk daftar & detail. */
export function hitungHakKegiatan(i: HitungHakInput): HakKegiatan {
  const arsip = i.kegiatan.status_kegiatan === "ARSIP";
  const ketuaLevel =
    i.kegiatan.created_by === i.userId ||
    i.kegiatan.ketua_tim_id === i.userId ||
    i.peranRole.includes("KETUA_TIM");
  const operator = i.peranRole.includes("OPERATOR");

  const viewer = i.isViewer === true && !i.isAdmin;

  const bisaLihat =
    i.isAdmin || viewer || ketuaLevel || operator || i.peranRole.length > 0 || i.adaTugasSebagaiPetugas || i.adaTugasSebagaiPengawas;
  const bisaKelolaTim = !viewer && !arsip && (i.isAdmin || ketuaLevel);
  const bisaUbah = !viewer && !arsip && (i.isAdmin || ketuaLevel || operator);

  const peranSaya: string[] = [];
  if (i.isAdmin) peranSaya.push("Admin");
  if (i.kegiatan.ketua_tim_id === i.userId || i.peranRole.includes("KETUA_TIM")) peranSaya.push("Ketua Tim");
  else if (i.kegiatan.created_by === i.userId) peranSaya.push("Pembuat");
  if (operator) peranSaya.push("Operator");
  if (i.adaTugasSebagaiPengawas || i.peranRole.includes("PENGAWAS")) peranSaya.push("Pengawas");
  if (i.adaTugasSebagaiPetugas || i.peranRole.includes("PETUGAS")) peranSaya.push("Petugas");

  return {
    bisaLihat,
    bisaUbah,
    bisaKelolaTim,
    bisaArsip: bisaKelolaTim,
    bisaHapus: i.isAdmin,
    peranSaya: viewer ? ["Viewer"] : peranSaya,
  };
}
