/**
 * P6.5 — Aturan murni Rekap Translok (tanpa server-only, tanpa Supabase/Drive; aman di client & server).
 * Dipakai route `api/kegiatan/[id]/rekap-translok`. Kontrak placeholder: Bagian 5 roadmap (`REKAP_TRANSLOK`).
 *
 *  - Rekap bersifat KUMULATIF per kegiatan (bukan per laporan) dan memuat nominal -> hanya pengelola (Aturan 20f).
 *  - Hanya laporan berstatus DISETUJUI yang masuk (laporan DIAJUKAN/REVISI/DRAFT belum diverifikasi).
 *  - Format angka saja ("100.000", tanpa "Rp"); TTD 3 pihak: PPK, Bendahara, Pembuat Daftar (Ketua Tim/Operator).
 *  - Satu sumber data untuk tiga keluaran: PDF & DOCX (template Google Docs, marker tabel `nama`) dan Excel (`exportRekapTranslokExcel`).
 */
import { formatRupiah, nipAtauNik, nominalKwitansi, tglIndo } from "@/lib/spj";
import { hitungLamaHari } from "@/lib/perjadin";
import type { RekapTranslokExcelInput } from "@/lib/excel";

export const KODE_REKAP = "REKAP_TRANSLOK" as const;
export const NAMA_REKAP = "Rekap Translok";
/** Status laporan yang ikut direkap. */
export const STATUS_MASUK_REKAP = ["DISETUJUI"] as const;
/** Batas baris per rekap (tabel dinamis Google Docs dikirim berkelompok; di atas ini dianggap salah pakai). */
export const MAKS_BARIS_REKAP = 500;

export function masukRekap(status: string | null | undefined): boolean {
  return (STATUS_MASUK_REKAP as readonly string[]).includes(String(status ?? ""));
}

// ---------------------------------------------------------------- format keluaran

export type FormatRekap = "DOKUMEN" | "XLSX";

/** undefined/kosong/PDF/DOCX/DOKUMEN -> "DOKUMEN" (PDF + DOCX dibuat bersamaan); XLSX/EXCEL -> "XLSX". */
export function validasiFormatRekap(x: unknown): { format: FormatRekap; galat: string | null } {
  if (x === undefined || x === null || String(x).trim() === "") return { format: "DOKUMEN", galat: null };
  const k = String(x).trim().toUpperCase();
  if (k === "DOKUMEN" || k === "PDF" || k === "DOCX") return { format: "DOKUMEN", galat: null };
  if (k === "XLSX" || k === "EXCEL") return { format: "XLSX", galat: null };
  return { format: "DOKUMEN", galat: `Format tidak dikenal: ${k}. Pilih PDF, DOCX, atau XLSX.` };
}

export function namaBerkasRekap(kodeKegiatan: string): string {
  return `Rekap Translok - ${kodeKegiatan}`;
}
export function namaBerkasRekapXlsx(kodeKegiatan: string): string {
  return `${namaBerkasRekap(kodeKegiatan)}.xlsx`;
}

// ---------------------------------------------------------------- baris rekap

export interface LaporanRekap {
  perjadin_id: string;
  perjadin_ke: number;
  user_id: string;
  tugas_id: string;
  tgl_berangkat: string;
  tgl_kembali?: string | null;
  lama_hari: number | string | null;
  kec_asal_id: string | null;
  kec_tujuan_id: string | null;
  total_biaya: number | string | null;
  status_laporan: string;
}

export interface PelaksanaRekap {
  nama_lengkap: string;
  id_pegawai?: string | null;
  nik?: string | null;
  status_pegawai?: string | null;
}

export interface BarisRekap {
  tugas_id: string;
  user_id: string;
  nama: string;
  nik_nip: string;
  asal_tujuan: string;
  /** "25 November 2026" */
  tgl_berangkat: string;
  lama: number;
  /** Angka murni (bilangan bulat). */
  biaya: number;
}

export interface HasilBarisRekap {
  baris: BarisRekap[];
  /** Laporan DISETUJUI yang tidak bisa direkap (nominal/lama kosong) beserta alasannya. */
  dilewati: { perjadin_ke: number; nama: string; alasan: string }[];
  /** Laporan non-DISETUJUI (belum diverifikasi) yang tidak ikut. */
  belumDisetujui: number;
  total: number;
}

const tgl10 = (x: unknown) => String(x ?? "").slice(0, 10);

/**
 * Susun baris rekap dari laporan satu kegiatan. Urutan: nama petugas (A-Z, locale id), tgl berangkat, perjadin_ke.
 * Laporan DISETUJUI tanpa nominal (null/0/bukan angka) atau tanpa lama hari yang valid dilewati dan dilaporkan.
 */
export function susunBarisRekap(
  laporan: LaporanRekap[],
  ref: { pelaksana: Map<string, PelaksanaRekap>; namaKec: Map<string, string>; kecAsalDefaultId?: string | null },
): HasilBarisRekap {
  const baris: (BarisRekap & { _iso: string; _ke: number })[] = [];
  const dilewati: HasilBarisRekap["dilewati"] = [];
  let belumDisetujui = 0;
  let total = 0;
  for (const l of laporan) {
    if (!masukRekap(l.status_laporan)) {
      belumDisetujui++;
      continue;
    }
    const p = ref.pelaksana.get(l.user_id);
    const nama = String(p?.nama_lengkap ?? "").trim() || "(nama tidak ditemukan)";
    const nominal = nominalKwitansi(l.total_biaya);
    if (nominal === null) {
      dilewati.push({ perjadin_ke: l.perjadin_ke, nama, alasan: "nominal biaya kosong atau nol" });
      continue;
    }
    let lama = Number(l.lama_hari);
    if (!Number.isFinite(lama) || lama < 1) {
      const hitung = hitungLamaHari(tgl10(l.tgl_berangkat), tgl10(l.tgl_kembali));
      if (hitung === null) {
        dilewati.push({ perjadin_ke: l.perjadin_ke, nama, alasan: "lama perjalanan tidak valid" });
        continue;
      }
      lama = hitung;
    }
    lama = Math.round(lama);
    const asalId = l.kec_asal_id ?? ref.kecAsalDefaultId ?? null;
    const asal = (asalId && ref.namaKec.get(asalId)) || "-";
    const tujuan = (l.kec_tujuan_id && ref.namaKec.get(l.kec_tujuan_id)) || "-";
    total += nominal;
    baris.push({
      tugas_id: l.tugas_id,
      user_id: l.user_id,
      nama,
      nik_nip: p ? nipAtauNik(p) : "-",
      asal_tujuan: `${asal} - ${tujuan}`,
      tgl_berangkat: tglIndo(tgl10(l.tgl_berangkat)) || "-",
      lama,
      biaya: nominal,
      _iso: tgl10(l.tgl_berangkat),
      _ke: Number(l.perjadin_ke) || 0,
    });
  }
  baris.sort((a, b) => a.nama.localeCompare(b.nama, "id") || a._iso.localeCompare(b._iso) || a._ke - b._ke);
  return {
    baris: baris.map(({ _iso, _ke, ...b }) => {
      void _iso;
      void _ke;
      return b;
    }),
    dilewati,
    belumDisetujui,
    total,
  };
}

// ---------------------------------------------------------------- pembuat daftar

export interface KandidatPembuat {
  user_id: string;
  nama_lengkap: string;
  peran: "KETUA_TIM" | "OPERATOR";
}

/** Default Pembuat Daftar: pemanggil bila ia Ketua Tim/Operator kegiatan ini, kalau tidak Ketua Tim kegiatan, kalau tidak kandidat pertama. */
export function pilihPembuatDefault(i: { pemanggilId: string; ketuaTimId: string | null; kandidat: KandidatPembuat[] }): string | null {
  const ada = (id: string | null) => !!id && i.kandidat.some((k) => k.user_id === id);
  if (ada(i.pemanggilId)) return i.pemanggilId;
  if (ada(i.ketuaTimId)) return i.ketuaTimId;
  return i.kandidat[0]?.user_id ?? null;
}

/** Pembuat Daftar yang dipilih harus Ketua Tim/Operator kegiatan ini (aktif). null = lolos. */
export function periksaPembuat(id: string, kandidat: KandidatPembuat[]): string | null {
  return kandidat.some((k) => k.user_id === id) ? null : "Pembuat Daftar harus Ketua Tim atau Operator kegiatan ini.";
}

// ---------------------------------------------------------------- syarat & data

export interface PejabatRekap {
  nama_lengkap: string;
  id_pegawai?: string | null;
  nik?: string | null;
  status_pegawai?: string | null;
}

export interface AnggaranRekap {
  program: string | null;
  kegiatan_anggaran: string | null;
  output: string | null;
  komponen: string | null;
  akun: string | null;
}

/** Pesan 409 bila rekap belum dapat dibuat; null = siap. */
export function galatSyaratRekap(i: { jumlahBaris: number; ppk: PejabatRekap | null; bendahara: PejabatRekap | null; pembuat: PejabatRekap | null }): string | null {
  if (i.jumlahBaris === 0) return "Belum ada laporan perjalanan dinas berstatus Disetujui. Setujui laporan petugas terlebih dahulu.";
  if (i.jumlahBaris > MAKS_BARIS_REKAP) return `Rekap memuat ${i.jumlahBaris} baris (maksimal ${MAKS_BARIS_REKAP}).`;
  if (!i.ppk) return "PPK belum diatur di Pengaturan Instansi (menu Admin > Instansi).";
  if (!i.bendahara) return "Bendahara belum diatur di Pengaturan Instansi (menu Admin > Instansi).";
  if (!i.pembuat) return "Pembuat Daftar belum ada: kegiatan ini belum memiliki Ketua Tim atau Operator aktif.";
  return null;
}

/** Peringatan (bukan galat) untuk hasil susunan baris. */
export function peringatanRekap(h: HasilBarisRekap): string[] {
  const p: string[] = [];
  if (h.belumDisetujui > 0) p.push(`${h.belumDisetujui} laporan belum berstatus Disetujui sehingga tidak ikut direkap.`);
  if (h.dilewati.length > 0) {
    const daftar = h.dilewati
      .slice(0, 5)
      .map((d) => `${d.nama} (ke-${d.perjadin_ke}: ${d.alasan})`)
      .join("; ");
    const sisa = h.dilewati.length > 5 ? `; dan ${h.dilewati.length - 5} lainnya` : "";
    p.push(`${h.dilewati.length} laporan Disetujui dilewati: ${daftar}${sisa}.`);
  }
  return p;
}

export interface HasilRekap {
  dataMap: Record<string, string>;
  tables: { marker: string; rows: Record<string, string>[] }[];
  /** Kunci dataMap yang wajib ada di template (untuk peringatan). */
  kunciWajib: string[];
  excel: RekapTranslokExcelInput;
}

const s = (v: string | null | undefined) => String(v ?? "").trim();

export const KUNCI_WAJIB_REKAP = [
  "program",
  "kegiatan_anggaran",
  "output",
  "komponen",
  "akun",
  "kabupaten",
  "total_biaya",
  "nama_ppk",
  "nip_ppk",
  "nama_bendahara",
  "nip_bendahara",
  "nama_pembuat_daftar",
  "nip_pembuat_daftar",
] as const;

/** Satu pembangun untuk PDF/DOCX (dataMap + tabel `nama`) dan Excel (kunci sama, `biaya`/`lama` angka murni). */
export function bangunDataRekap(i: {
  namaKegiatan: string;
  anggaran: AnggaranRekap | null;
  kabupaten: string | null;
  baris: BarisRekap[];
  total: number;
  ppk: PejabatRekap;
  bendahara: PejabatRekap;
  pembuat: PejabatRekap;
  /** Kolom petugas global per tugas_id untuk baris tabel; kolom rekap menang bila namanya sama. */
  kolom?: Map<string, Record<string, string>>;
}): HasilRekap {
  const a = i.anggaran;
  const kepala = {
    program: s(a?.program),
    kegiatan_anggaran: s(a?.kegiatan_anggaran),
    output: s(a?.output),
    komponen: s(a?.komponen),
    akun: s(a?.akun),
    kabupaten: s(i.kabupaten),
  };
  const ttd = {
    nama_ppk: s(i.ppk.nama_lengkap),
    nip_ppk: nipAtauNik(i.ppk),
    nama_bendahara: s(i.bendahara.nama_lengkap),
    nip_bendahara: nipAtauNik(i.bendahara),
    nama_pembuat_daftar: s(i.pembuat.nama_lengkap),
    nip_pembuat_daftar: nipAtauNik(i.pembuat),
  };
  return {
    dataMap: {
      ...kepala,
      total_biaya: formatRupiah(i.total),
      ...ttd,
      nama_kegiatan: s(i.namaKegiatan), // kunci tambahan non-wajib (tidak ada di kontrak Bagian 5)
    },
    tables: [
      {
        marker: "nama",
        rows: i.baris.map((b) => ({
          ...i.kolom?.get(b.tugas_id),
          nama: b.nama,
          nik_nip: b.nik_nip,
          asal_tujuan: b.asal_tujuan,
          tgl_berangkat: b.tgl_berangkat,
          lama: String(b.lama),
          biaya: formatRupiah(b.biaya),
        })),
      },
    ],
    kunciWajib: [...KUNCI_WAJIB_REKAP],
    excel: {
      ...kepala,
      rows: i.baris.map(({ nama, nik_nip, asal_tujuan, tgl_berangkat, lama, biaya }) => ({ nama, nik_nip, asal_tujuan, tgl_berangkat, lama, biaya })),
      ...ttd,
    },
  };
}
