/**
 * P6.2 — Aturan murni paket SPJ (tanpa server-only, tanpa Supabase/Drive): kode template, kelayakan cetak,
 * pemformatan data placeholder untuk LAP_PERJADIN & PERNYATAAN_KENDARAAN (Bagian 5 roadmap).
 * Dipakai route `api/kegiatan/[id]/spj`; P6.3 menambah SPD_DEPAN & SPD_BELAKANG, P6.4 menambah kode lain di sini.
 * P6.1b (Aturan 20): judul = nama kegiatan (juga dikirim sebagai {{nama_kegiatan}}), lokasi = "Desa X, Kecamatan Y".
 * P6.4: KWITANSI & DP_RIIL (+ formatRupiah/terbilangRupiah murni, galatNomorKwitansi, bangunDataKwitansi, bangunDataDpRiil).
 */
import { formatTanggalKegiatan } from "@/lib/format-tanggal";

export const KODE_SPJ_AKTIF = ["LAP_PERJADIN", "PERNYATAAN_KENDARAAN", "SPD_DEPAN", "SPD_BELAKANG", "KWITANSI", "DP_RIIL"] as const;
export type KodeSpj = (typeof KODE_SPJ_AKTIF)[number];
/** Kode lain di Bagian 5 yang dikerjakan task berikutnya (ditolak 422 dengan pesan jelas). Kosong sejak P6.5. */
export const KODE_SPJ_MENYUSUL: Record<string, string> = {};
/**
 * P6.5: kode yang TIDAK dibuat lewat `POST .../spj` karena bersifat kumulatif per kegiatan (bukan per perjadin_id);
 * ditolak 422 dengan pesan yang menunjuk route yang benar.
 */
export const KODE_SPJ_TERPISAH: Record<string, string> = {
  REKAP_TRANSLOK: "Rekap Translok bersifat kumulatif per kegiatan: buat lewat menu Rekap Translok (api/kegiatan/[id]/rekap-translok), bukan lewat paket SPJ per laporan.",
};
export const NAMA_SPJ: Record<KodeSpj, string> = {
  LAP_PERJADIN: "Laporan Perjalanan Dinas",
  PERNYATAAN_KENDARAAN: "Pernyataan Kendaraan",
  SPD_DEPAN: "SPD Halaman Depan",
  SPD_BELAKANG: "SPD Halaman Belakang",
  KWITANSI: "Kwitansi",
  DP_RIIL: "Daftar Pengeluaran Riil",
};
/** P6.3: kode yang membutuhkan no_spd & tgl_spd (diisi Ketua Tim/Operator lewat SpdPanel, Aturan 20c). */
export const KODE_BUTUH_NOMOR_SPD: readonly KodeSpj[] = ["SPD_DEPAN", "SPD_BELAKANG"];

/** Isian SPD yang masih kosong ("nomor SPD", "tanggal SPD"); dipakai bersama oleh galatNomorSpd & galatNomorKwitansi. */
function kurangNomorSpd(l: { no_spd?: string | null; tgl_spd?: string | null }): string[] {
  const kurang: string[] = [];
  if (!String(l.no_spd ?? "").trim()) kurang.push("nomor SPD");
  if (!tglIndo(l.tgl_spd)) kurang.push("tanggal SPD");
  return kurang;
}

/** Pesan 409 bila no_spd/tgl_spd belum diisi; null = lengkap. */
export function galatNomorSpd(l: { no_spd?: string | null; tgl_spd?: string | null }): string | null {
  const kurang = kurangNomorSpd(l);
  if (!kurang.length) return null;
  return `Dokumen SPD belum dapat dibuat: ${kurang.join(" dan ")} belum diisi. Ketua Tim/Operator mengisinya di tab Tahap 4 (panel Nomor SPD) kegiatan ini.`;
}

/** P6.4: kode yang membutuhkan no_spd, tgl_spd DAN tgl_kwitansi (Aturan 20c; diisi lewat SpdPanel). */
export const KODE_BUTUH_NOMOR_KWITANSI: readonly KodeSpj[] = ["KWITANSI", "DP_RIIL"];
/** P6.4: kode yang memuat nominal biaya -> hanya pengelola (Ketua Tim/Operator/Admin) yang boleh mencetak (Aturan 20f). */
export const KODE_HANYA_PENGELOLA: readonly KodeSpj[] = ["KWITANSI", "DP_RIIL"];

/** Pesan 409 bila no_spd/tgl_spd/tgl_kwitansi belum diisi; null = lengkap. */
export function galatNomorKwitansi(l: { no_spd?: string | null; tgl_spd?: string | null; tgl_kwitansi?: string | null }): string | null {
  const kurang = kurangNomorSpd(l);
  if (!tglIndo(l.tgl_kwitansi)) kurang.push("tanggal kwitansi");
  if (!kurang.length) return null;
  return `Kwitansi dan Daftar Pengeluaran Riil belum dapat dibuat: ${kurang.join(", ").replace(/, ([^,]*)$/, " dan $1")} belum diisi. Ketua Tim/Operator mengisinya di tab Tahap 4 (panel Nomor SPD) kegiatan ini.`;
}

/** Syarat isian nomor/tanggal per kode (SPD -> galatNomorSpd; KWITANSI/DP_RIIL -> galatNomorKwitansi; lainnya tanpa syarat). */
export function galatSyaratNomor(kode: KodeSpj, l: { no_spd?: string | null; tgl_spd?: string | null; tgl_kwitansi?: string | null }): string | null {
  if (KODE_BUTUH_NOMOR_SPD.includes(kode)) return galatNomorSpd(l);
  if (KODE_BUTUH_NOMOR_KWITANSI.includes(kode)) return galatNomorKwitansi(l);
  return null;
}
/** Keputusan P6.2 (P6.5 belum ada): laporan yang sudah diajukan atau disetujui boleh dicetak. */
export const STATUS_BOLEH_CETAK = ["DIAJUKAN", "DISETUJUI"] as const;
export const MAKS_FOTO_DOK = 5;

const BULAN = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];

export function bolehCetak(status: string | null | undefined): boolean {
  return (STATUS_BOLEH_CETAK as readonly string[]).includes(String(status ?? ""));
}

// ==== Rupiah (murni; hasil identik dengan formatRupiah/terbilangRupiah di lib/docgen.ts yang server-only)
const SATUAN = ["", "satu", "dua", "tiga", "empat", "lima", "enam", "tujuh", "delapan", "sembilan", "sepuluh", "sebelas"];
const SKALA_BESAR: { nilai: number; nama: string }[] = [
  { nilai: 1e12, nama: "triliun" },
  { nilai: 1e9, nama: "miliar" },
  { nilai: 1e6, nama: "juta" },
];

function terbilangPositif(n: number): string {
  if (n < 12) return SATUAN[n];
  if (n < 20) return `${terbilangPositif(n - 10)} belas`;
  if (n < 100) {
    const sisa = n % 10;
    return `${terbilangPositif(Math.floor(n / 10))} puluh${sisa ? " " + terbilangPositif(sisa) : ""}`;
  }
  if (n < 200) {
    const sisa = n - 100;
    return `seratus${sisa ? " " + terbilangPositif(sisa) : ""}`;
  }
  if (n < 1000) {
    const sisa = n % 100;
    return `${terbilangPositif(Math.floor(n / 100))} ratus${sisa ? " " + terbilangPositif(sisa) : ""}`;
  }
  if (n < 2000) {
    const sisa = n - 1000;
    return `seribu${sisa ? " " + terbilangPositif(sisa) : ""}`;
  }
  if (n < 1e6) {
    const sisa = n % 1000;
    return `${terbilangPositif(Math.floor(n / 1000))} ribu${sisa ? " " + terbilangPositif(sisa) : ""}`;
  }
  for (const { nilai, nama } of SKALA_BESAR) {
    if (n >= nilai) {
      const sisa = n % nilai;
      return `${terbilangPositif(Math.floor(n / nilai))} ${nama}${sisa ? " " + terbilangPositif(sisa) : ""}`;
    }
  }
  return "";
}

function keBulat(value: number | string): number {
  const n = typeof value === "string" ? Number(value.trim()) : value;
  if (!Number.isFinite(n)) throw new Error(`Nominal tidak valid: ${value}`);
  const r = Math.round(n);
  if (Math.abs(r) > Number.MAX_SAFE_INTEGER) throw new Error(`Nominal terlalu besar: ${value}`);
  return r;
}

/** formatRupiah(100000) -> "100.000"; { prefix: true } -> "Rp 100.000". Melempar Error bila bukan angka. */
export function formatRupiah(value: number | string, options: { prefix?: boolean } = {}): string {
  const n = keBulat(value);
  const digits = String(Math.abs(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  const body = n < 0 ? `-${digits}` : digits;
  return options.prefix ? `Rp ${body}` : body;
}

/** terbilangRupiah(100000) -> "Seratus Ribu Rupiah"; 0 -> "Nol Rupiah". Melempar Error bila bukan angka. */
export function terbilangRupiah(value: number | string): string {
  const n = keBulat(value);
  const teks = n === 0 ? "nol" : terbilangPositif(Math.abs(n));
  return `${n < 0 ? "minus " : ""}${teks} rupiah`.replace(/\b\p{L}/gu, (c) => c.toUpperCase());
}

/** Nominal kwitansi dari `laporan_perjadin.total_biaya` (NUMERIC bisa berupa string): bilangan bulat > 0, selain itu null. */
export function nominalKwitansi(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  if (!Number.isFinite(n)) return null;
  const r = Math.round(n);
  return r > 0 && r <= Number.MAX_SAFE_INTEGER ? r : null;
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
  const awalKode: Record<KodeSpj, string> = {
    LAP_PERJADIN: "Laporan Perjadin",
    PERNYATAAN_KENDARAAN: "Pernyataan Kendaraan",
    SPD_DEPAN: "SPD Depan",
    SPD_BELAKANG: "SPD Belakang",
    KWITANSI: "Kwitansi",
    DP_RIIL: "DP Riil",
  };
  return `${awalKode[kode]} - ${namaPelaksana} - ${kodeKegiatan} - ke${perjadinKe}`;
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
    } else if (KODE_SPJ_TERPISAH[k]) {
      return { kode: [], galat: KODE_SPJ_TERPISAH[k] };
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

/** P6.3 — SPD halaman depan (kontrak placeholder Bagian 5). Nilai kosong -> "" (placeholder dihapus). */
export function bangunDataSpdDepan(i: {
  noSpd: string;
  tglSpd: string | null;
  namaInstansi: string | null;
  namaPelaksana: string;
  /** Maksud perjalanan = nama kegiatan (asumsi P6.3). */
  maksud: string | null;
  namaKecAsal: string | null;
  namaDesaTujuan: string | null;
  lokasiSpesifik?: string | null;
  namaKecTujuan: string | null;
  tglBerangkat: string;
  tglKembali: string;
  lamaHari: number | null;
  anggaran: { program?: string | null; kegiatan_anggaran?: string | null; komponen?: string | null; akun?: string | null } | null;
}): HasilDokumen {
  const a = i.anggaran;
  const kec = String(i.namaKecAsal ?? "").trim();
  return {
    dataMap: {
      no_spd: i.noSpd.trim(),
      tgl_spd: tglIndo(i.tglSpd),
      nama_instansi: String(i.namaInstansi ?? "").trim(),
      nama_pelaksana: i.namaPelaksana,
      maksud_perjadin: String(i.maksud ?? "").trim(),
      tempat_berangkat: kec ? `Kecamatan ${kec}` : "",
      tempat_tujuan: lokasiTujuan(i.namaDesaTujuan, i.namaKecTujuan, i.lokasiSpesifik),
      lama_perjadin: i.lamaHari && i.lamaHari > 0 ? `${i.lamaHari} hari` : "",
      tgl_berangkat: tglIndo(i.tglBerangkat),
      tgl_kembali: tglIndo(i.tglKembali),
      program: String(a?.program ?? "").trim(),
      kegiatan_anggaran: String(a?.kegiatan_anggaran ?? "").trim(),
      komponen: String(a?.komponen ?? "").trim(),
      mata_anggaran: String(a?.akun ?? "").trim(),
    },
    kunciWajib: ["no_spd", "nama_instansi", "nama_pelaksana", "maksud_perjadin", "tempat_berangkat", "tempat_tujuan", "lama_perjadin", "tgl_berangkat", "tgl_kembali", "program", "kegiatan_anggaran", "komponen", "mata_anggaran"],
  };
}

/** P6.3 — SPD halaman belakang. */
export function bangunDataSpdBelakang(i: { noSuratTugas: string; tglSuratTugas: string; namaKegiatan: string }): HasilDokumen {
  return {
    dataMap: {
      no_surat_tugas: i.noSuratTugas,
      tgl_surat_tugas: tglIndo(i.tglSuratTugas),
      nama_kegiatan: i.namaKegiatan.trim(),
    },
    kunciWajib: ["no_surat_tugas", "tgl_surat_tugas", "nama_kegiatan"],
  };
}

type OrangDok = { nama_lengkap: string; status_pegawai?: string | null; id_pegawai?: string | null; nik?: string | null };

/** P6.4 — KWITANSI (kontrak placeholder Bagian 5). Nilai kosong -> "" (placeholder dihapus). `nominal` = total_biaya laporan (bilangan bulat > 0). */
export function bangunDataKwitansi(i: {
  nominal: number;
  /** lama_hari laporan; dipakai pada kalimat `untuk_pembayaran`. */
  lamaHari: number | null;
  namaKegiatan: string;
  namaKecAsal: string | null;
  namaKecTujuan: string | null;
  tglKwitansi: string | null;
  bendahara: OrangDok;
  ppk: OrangDok;
  pelaksana: OrangDok;
}): HasilDokumen {
  const lama = i.lamaHari && i.lamaHari > 0 ? ` ${i.lamaHari} hari` : "";
  return {
    dataMap: {
      nominal_angka: formatRupiah(i.nominal),
      nominal_terbilang: terbilangRupiah(i.nominal),
      untuk_pembayaran: `Biaya transport lokal${lama} dalam rangka ${i.namaKegiatan.trim()}`.replace(/\s+/g, " ").trim(),
      kec_asal: String(i.namaKecAsal ?? "").trim(),
      kec_tujuan: String(i.namaKecTujuan ?? "").trim(),
      tgl_kwitansi: tglIndo(i.tglKwitansi),
      nama_bendahara: i.bendahara.nama_lengkap,
      nip_bendahara: nipAtauNik(i.bendahara),
      nama_ppk: i.ppk.nama_lengkap,
      nip_ppk: nipAtauNik(i.ppk),
      nama_pelaksana: i.pelaksana.nama_lengkap,
      nip_nik_pelaksana: nipAtauNik(i.pelaksana),
    },
    kunciWajib: ["nominal_angka", "nominal_terbilang", "untuk_pembayaran", "kec_asal", "kec_tujuan", "tgl_kwitansi", "nama_bendahara", "nip_bendahara", "nama_ppk", "nip_ppk", "nama_pelaksana", "nip_nik_pelaksana"],
  };
}

/** P6.4 — DP_RIIL (Daftar Pengeluaran Riil; kontrak placeholder Bagian 5). */
export function bangunDataDpRiil(i: {
  nominal: number;
  noSpd: string;
  tglSpd: string | null;
  ppk: OrangDok;
  pelaksana: OrangDok;
}): HasilDokumen {
  return {
    dataMap: {
      nama_pelaksana: i.pelaksana.nama_lengkap,
      nip_nik_pelaksana: nipAtauNik(i.pelaksana),
      tgl_spd: tglIndo(i.tglSpd),
      no_spd: i.noSpd.trim(),
      nominal_angka: formatRupiah(i.nominal),
      nominal_terbilang: terbilangRupiah(i.nominal),
      nama_ppk: i.ppk.nama_lengkap,
      nip_ppk: nipAtauNik(i.ppk),
    },
    kunciWajib: ["nama_pelaksana", "nip_nik_pelaksana", "tgl_spd", "no_spd", "nominal_angka", "nominal_terbilang", "nama_ppk", "nip_ppk"],
  };
}
