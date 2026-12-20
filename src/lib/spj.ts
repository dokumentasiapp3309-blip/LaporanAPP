/**
 * P6.2 — Aturan murni paket SPJ (tanpa server-only, tanpa Supabase/Drive): kode template, kelayakan cetak,
 * pemformatan data placeholder untuk LAP_PERJADIN & PERNYATAAN_KENDARAAN (Bagian 5 roadmap).
 * Dipakai route `api/kegiatan/[id]/spj`; P6.3/P6.4 menambah kode lain di sini.
 * P6.1b (Aturan 20): judul = nama kegiatan (juga dikirim sebagai {{nama_kegiatan}}), lokasi = "Desa X, Kecamatan Y".
 */
import { formatTanggalKegiatan } from "@/lib/format-tanggal";

export const KODE_SPJ_AKTIF = ["LAP_PERJADIN", "PERNYATAAN_KENDARAAN"] as const;
export type KodeSpj = (typeof KODE_SPJ_AKTIF)[number];
/** Kode lain di Bagian 5 yang dikerjakan task berikutnya (ditolak 422 dengan pesan jelas). */
export const KODE_SPJ_MENYUSUL: Record<string, string> = {
  SPD_DEPAN: "P6.3",
  SPD_BELAKANG: "P6.3",
  KWITANSI: "P6.4",
  DP_RIIL: "P6.4",
};
export const NAMA_SPJ: Record<KodeSpj, string> = {
  LAP_PERJADIN: "Laporan Perjalanan Dinas",
  PERNYATAAN_KENDARAAN: "Pernyataan Kendaraan",
};
/** Keputusan P6.2 (P6.5 belum ada): laporan yang sudah diajukan atau disetujui boleh dicetak. */
export const STATUS_BOLEH_CETAK = ["DIAJUKAN", "DISETUJUI"] as const;
export const MAKS_FOTO_DOK = 5;

const BULAN = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];

export function bolehCetak(status: string | null | undefined): boolean {
  return (STATUS_BOLEH_CETAK as readonly string[]).includes(String(status ?? ""));
}

/** "2026-11-25" -> "25 November 2026" ("" bila tidak valid). */
export function tglIndo(iso: string | null | undefined): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso ?? ""));
  if (!m) return "";
  const bln = Number(m[2]);
  if (bln < 1 || bln > 12) return "";
  return `${Number(m[3])} ${BULAN[bln - 1]} ${m[1]}`;
}

/** 3 karakter pertama mata anggaran (spasi dibuang), Bagian 5.1. */
export function hitungKodeAnggaran(akun: string | null | undefined): string {
  return String(akun ?? "").replace(/\s/g, "").slice(0, 3);
}

/** "08:00:00" / "8:05" -> "08.00" ; tidak valid -> "". */
export function jamTitik(jam: string | null | undefined): string {
  const m = /^(\d{1,2}):(\d{2})/.exec(String(jam ?? "").trim());
  if (!m) return "";
  return `${m[1].padStart(2, "0")}.${m[2]}`;
}
export function jamRentang(mulai: string | null | undefined, selesai: string | null | undefined): string {
  return `${jamTitik(mulai)}-${jamTitik(selesai)}`;
}

export function pangkatGolongan(pangkat: string | null | undefined, golongan: string | null | undefined): string {
  const pg = [pangkat, golongan].map((x) => String(x ?? "").trim()).filter((x) => x && x !== "-");
  return pg.length === 2 ? `${pg[0]} (${pg[1]})` : pg[0] ?? "-";
}

/** ASN -> NIP (id_pegawai); Mitra -> NIK bila terisi, kalau tidak ID Sobat. */
export function nipAtauNik(u: { status_pegawai?: string | null; id_pegawai?: string | null; nik?: string | null }): string {
  const nik = String(u.nik ?? "").trim();
  if (u.status_pegawai === "MITRA" && nik && nik !== "-") return nik;
  return String(u.id_pegawai ?? "").trim() || "-";
}

/** "Desa X, Kecamatan Y". Laporan lama P6.1 (tanpa desa) memakai teks lokasi lama sebagai pengganti "Desa X". */
export function lokasiTujuan(
  namaDesa: string | null | undefined,
  namaKec: string | null | undefined,
  lokasiLama?: string | null,
): string {
  const d = String(namaDesa ?? "").trim();
  const l = String(lokasiLama ?? "").trim();
  const k = String(namaKec ?? "").trim();
  return [d ? `Desa ${d}` : l, k ? `Kecamatan ${k}` : ""].filter(Boolean).join(", ") || "-";
}

export function namaBerkasSpj(kode: KodeSpj, namaPelaksana: string, kodeKegiatan: string, perjadinKe: number): string {
  const awal = kode === "LAP_PERJADIN" ? "Laporan Perjadin" : "Pernyataan Kendaraan";
  return `${awal} - ${namaPelaksana} - ${kodeKegiatan} - ke${perjadinKe}`;
}

/** Validasi daftar kode dari body: kosong/tidak diisi -> semua kode aktif. */
export function validasiKodeSpj(x: unknown): { kode: KodeSpj[]; galat: string | null } {
  if (x === undefined || x === null) return { kode: [...KODE_SPJ_AKTIF], galat: null };
  if (!Array.isArray(x) || x.length === 0) return { kode: [], galat: "templates harus berupa daftar kode template (tidak boleh kosong)." };
  const hasil: KodeSpj[] = [];
  for (const v of x) {
    const k = String(v ?? "").trim().toUpperCase();
    if ((KODE_SPJ_AKTIF as readonly string[]).includes(k)) {
      if (!hasil.includes(k as KodeSpj)) hasil.push(k as KodeSpj);
    } else if (KODE_SPJ_MENYUSUL[k]) {
      return { kode: [], galat: `Template ${k} belum tersedia (dikerjakan di ${KODE_SPJ_MENYUSUL[k]}).` };
    } else {
      return { kode: [], galat: `Kode template tidak dikenal: ${k || "(kosong)"}.` };
    }
  }
  return { kode: hasil, galat: null };
}

export interface HasilDokumen {
  dataMap: Record<string, string>;
  tables?: { marker: string; rows: Record<string, string>[] }[];
  photos?: { key: string; fileId: string; maxWidthPt: number; maxHeightPt: number }[];
  /** Kunci dataMap yang wajib ada di template (untuk peringatan). */
  kunciWajib: string[];
}

export function bangunDataLapPerjadin(i: {
  namaPelaksana: string;
  namaDesaTujuan: string | null;
  /** Hanya untuk laporan lama P6.1 yang belum punya desa. */
  lokasiSpesifik?: string | null;
  namaKecTujuan: string | null;
  tglBerangkat: string;
  tglKembali: string;
  akun: string | null;
  /** Aturan 20e: diisi `kegiatan.nama_kegiatan`. */
  judul: string | null;
  namaDikunjungi: string | null;
  butir: { urutan: number; jam_mulai: string; jam_selesai: string; uraian: string }[];
  foto: { urutan: number; drive_file_id: string | null }[];
}): HasilDokumen {
  const butir = [...i.butir].sort((a, b) => a.urutan - b.urutan);
  const foto = [...i.foto].filter((f) => !!f.drive_file_id).sort((a, b) => a.urutan - b.urutan).slice(0, MAKS_FOTO_DOK);
  const dataMap: Record<string, string> = {
    nama_pelaksana: i.namaPelaksana,
    lokasi_tujuan: lokasiTujuan(i.namaDesaTujuan, i.namaKecTujuan, i.lokasiSpesifik),
    jadwal: formatTanggalKegiatan(i.tglBerangkat, i.tglKembali),
    kode_anggaran: hitungKodeAnggaran(i.akun),
    judul_kegiatan: String(i.judul ?? "").trim(),
    nama_kegiatan: String(i.judul ?? "").trim(), // Aturan 20e: dikirim juga sebagai {{nama_kegiatan}} (tidak wajib di template)
    nama_dikunjungi: String(i.namaDikunjungi ?? "").trim(),
  };
  // Slot tak terpakai dikirim "" agar teks {{foto_n}} hilang (Bagian 5).
  for (let n = foto.length + 1; n <= MAKS_FOTO_DOK; n++) dataMap[`foto_${n}`] = "";
  return {
    dataMap,
    tables: [{ marker: "jam", rows: butir.map((b) => ({ jam: jamRentang(b.jam_mulai, b.jam_selesai), uraian: b.uraian })) }],
    photos: foto.map((f, idx) => ({ key: `foto_${idx + 1}`, fileId: String(f.drive_file_id), maxWidthPt: 210, maxHeightPt: 160 })),
    kunciWajib: ["nama_pelaksana", "lokasi_tujuan", "jadwal", "kode_anggaran", "judul_kegiatan", "nama_dikunjungi"],
  };
}

export function bangunDataPernyataan(i: {
  user: { nama_lengkap: string; status_pegawai?: string | null; id_pegawai?: string | null; nik?: string | null; pangkat?: string | null; golongan?: string | null; jabatan?: string | null };
  noSuratTugas: string;
  tglSuratTugas: string;
  tglBerangkat: string;
  tglKembali: string;
}): HasilDokumen {
  return {
    dataMap: {
      nama_pelaksana: i.user.nama_lengkap,
      nip_nik_pelaksana: nipAtauNik(i.user),
      pangkat_golongan: pangkatGolongan(i.user.pangkat, i.user.golongan),
      jabatan: String(i.user.jabatan ?? "").trim() || "-",
      no_surat_tugas: i.noSuratTugas,
      tgl_surat_tugas: tglIndo(i.tglSuratTugas),
      tgl_perjalanan: formatTanggalKegiatan(i.tglBerangkat, i.tglKembali),
    },
    kunciWajib: ["nama_pelaksana", "nip_nik_pelaksana", "pangkat_golongan", "jabatan", "no_surat_tugas", "tgl_surat_tugas", "tgl_perjalanan"],
  };
}
