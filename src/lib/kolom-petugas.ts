import { formatTanggalKegiatan } from "@/lib/format-tanggal";
import { NAMA_STATUS_TUGAS, type StatusTugas } from "@/lib/validators";

/**
 * Satu-satunya daftar kolom baris petugas untuk tabel template (Surat Tugas & Daftar Hadir).
 * Template bebas memakai kolom mana pun; kolom baru cukup ditambahkan di sini.
 */

export interface OrangKolom {
  nama_lengkap: string;
  id_pegawai?: string | null;
  pangkat?: string | null;
  golongan?: string | null;
  jabatan?: string | null;
  status_pegawai?: string | null;
}

export interface TugasKolom {
  status_tugas: string;
  uraian_kegiatan?: string | null;
  tgl_mulai_tugas?: string | null;
  tgl_selesai_tugas?: string | null;
  kec_id?: string | null;
  desa_id?: string | null;
}

export function kolomPetugas(
  u: OrangKolom,
  t: TugasKolom | null,
  wilayah: { kecNama: Map<string, string>; desaNama: Map<string, string> },
  /** Dipakai bila orang itu tanpa penugasan, mis. "Ketua Tim" atau "Panitia". */
  peranTanpaTugas = "",
) {
  const pg = [u.pangkat, u.golongan].filter((x) => x && x !== "-");
  const lokasi = [t?.desa_id ? wilayah.desaNama.get(t.desa_id) : null, t?.kec_id ? wilayah.kecNama.get(t.kec_id) : null]
    .filter(Boolean)
    .join(", ");
  return {
    nama: u.nama_lengkap,
    nip_id: u.id_pegawai ?? "",
    pangkat_gol: pg.length === 2 ? `${pg[0]} (${pg[1]})` : pg[0] ?? "-",
    jabatan: u.jabatan ?? "",
    status_pegawai: u.status_pegawai ?? "",
    status_tugas: t ? NAMA_STATUS_TUGAS[t.status_tugas as StatusTugas] ?? t.status_tugas : peranTanpaTugas,
    uraian_kegiatan: t?.uraian_kegiatan ?? "",
    periode: t?.tgl_mulai_tugas && t.tgl_selesai_tugas ? formatTanggalKegiatan(t.tgl_mulai_tugas, t.tgl_selesai_tugas) : "",
    lokasi: t ? lokasi || "-" : "",
  };
}
