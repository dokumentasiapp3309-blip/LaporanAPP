import "server-only";
import * as XLSX from "xlsx";
import { MAKS_PANJANG_ANGGARAN } from "@/lib/validators";
import { NAMA_BULAN, susunMatriks, type DataRekapTransport } from "@/lib/rekap-transport";

/**
 * excel.ts — Template & import massal Excel (.xlsx) + export Rekap Translok.
 *
 * Fungsi publik:
 *  - exportTemplateExcel(tipe, opts?)            -> Buffer (.xlsx template kosong + sheet Petunjuk)
 *  - parseExcelFile(file, tipe, opts?)           -> ParseExcelResult { rows, errors, ... }
 *  - exportRekapTranslokExcel(input)             -> Buffer (.xlsx, angka saja, total = rumus SUM, TTD 3 pihak)
 *
 * Catatan desain:
 *  - File ini TIDAK menyentuh database. Pemanggil (route handler) yang menyimpan `rows` ke Supabase.
 *  - Judul kolom di sheet "Data" = nama kolom snake_case persis (mis. `id_pegawai`) agar parser stabil.
 *  - Kolom bertipe teks diformat "@" (Text) di template, karena Excel merusak angka > 15 digit
 *    (NIP 18 digit, NIK 16 digit, id_sub_sls 16 digit). Parser menolak sel numerik panjang.
 */

// ---------------------------------------------------------------------------
// Konstanta & tipe publik
// ---------------------------------------------------------------------------

export const EXCEL_MIME_TYPE =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

/** Batas pengaman untuk file upload: ukuran & jumlah baris. */
export const EXCEL_MAX_FILE_BYTES = 4 * 1024 * 1024;
export const EXCEL_MAX_ROWS = 20000;

const SHEET_DATA = "Data";
const SHEET_PETUNJUK = "Petunjuk";
const DEFAULT_ROWS_FORMAT_TEKS = 1000;
/** Angka >= nilai ini (>= 16 digit) sudah pasti rusak presisinya bila disimpan sebagai angka di Excel. */
const BATAS_ANGKA_PANJANG = 1e15;
/** Baris sheet (termasuk yang hanya berformat) yang paling banyak dibaca ke memori. */
const BATAS_BARIS_DIBACA = 100_000;

export type ExcelTemplateType =
  | "USERS"
  | "SUB_SLS"
  | "ANGGARAN"
  | "SAMPEL_LAPANGAN";

export type ExcelRow = Record<string, string | null>;

export interface ExcelRowError {
  /** Nomor baris di Excel (header = 1, data mulai 2). `0` = kesalahan tingkat file/sheet. */
  baris: number;
  kolom: string | null;
  pesan: string;
}

export interface ParseExcelOptions {
  /** Khusus `SUB_SLS`: bila diisi, 2 digit pertama / digit 3-4 `id_sub_sls` wajib sama. */
  kodeProv?: string;
  kodeKab?: string;
}

export interface ParseExcelResult {
  tipe: ExcelTemplateType;
  sheet: string | null;
  /** Hanya baris yang LOLOS validasi. Pemanggil sebaiknya membatalkan import bila `errors` tidak kosong. */
  rows: ExcelRow[];
  errors: ExcelRowError[];
  /** Jumlah baris data tidak kosong yang dibaca (valid + tidak valid). */
  totalBaris: number;
}

export interface ExportTemplateExcelOptions {
  /** Jumlah baris kosong (mulai baris 2) yang sudah diformat Teks. Default 1000. */
  jumlahBarisFormatTeks?: number;
}

export interface RekapTranslokRow {
  nama: string;
  nik_nip: string;
  asal_tujuan: string;
  /** Sudah diformat pemanggil, mis. "25 November 2026". */
  tgl_berangkat: string;
  lama: number;
  /** Angka murni (mis. 100000). Ditampilkan sebagai 100.000 (mengikuti locale Excel). */
  biaya: number;
}

export interface RekapTranslokExcelInput {
  program: string;
  kegiatan_anggaran: string;
  output: string;
  komponen: string;
  akun: string;
  kabupaten: string;
  rows: RekapTranslokRow[];
  nama_ppk: string;
  nip_ppk: string;
  nama_bendahara: string;
  nip_bendahara: string;
  nama_pembuat_daftar: string;
  nip_pembuat_daftar: string;
}

// ---------------------------------------------------------------------------
// Definisi kolom per tipe template
// ---------------------------------------------------------------------------

interface ColumnSpec {
  key: string;
  wajib: boolean;
  /** Panjang teks maksimum. */
  maks?: number;
  keterangan: string;
  contoh: string;
  lebar: number;
  /** Nilai diubah ke HURUF BESAR sebelum validasi enum. */
  upper?: boolean;
  enumValues?: string[];
  pattern?: RegExp;
  patternMsg?: string;
  /** Dipakai bila sel kosong. Kolom dengan default dianggap tidak wajib. */
  defaultValue?: string;
}

interface TemplateSpec {
  tipe: ExcelTemplateType;
  namaFile: string;
  judul: string;
  columns: ColumnSpec[];
  /** Validasi lintas kolom dalam satu baris. Mengembalikan daftar {kolom, pesan}. */
  validasiBaris?: (
    row: ExcelRow,
    opts: ParseExcelOptions
  ) => { kolom: string | null; pesan: string }[];
  /** Kolom yang membentuk kunci unik dalam satu file (duplikat = error). */
  kunciUnik?: string[];
  /** Menambah kolom turunan setelah baris lolos validasi. */
  turunan?: (row: ExcelRow, nomorBaris: number) => ExcelRow;
}

const RE_16_DIGIT = /^\d{16}$/;

const SPECS: Record<ExcelTemplateType, TemplateSpec> = {
  USERS: {
    tipe: "USERS",
    turunan: (row, nomorBaris) => ({ ...row, baris: String(nomorBaris) }),
    namaFile: "template-petugas.xlsx",
    judul: "Template Import Master Petugas (Users)",
    kunciUnik: ["id_pegawai"],
    columns: [
      {
        key: "id_pegawai",
        wajib: true,
        keterangan: "NIP (ASN) atau ID Sobat (Mitra). Dipakai untuk login. Harus unik.",
        contoh: "198501012010011001",
        lebar: 24,
      },
      {
        key: "nik",
        wajib: false,
        keterangan: "NIK 16 digit. Kosong = '-'.",
        contoh: "3309010101850001",
        lebar: 20,
        defaultValue: "-",
        pattern: /^(-|\d{16})$/,
        patternMsg: "NIK harus 16 digit angka atau '-'.",
      },
      {
        key: "nama_lengkap",
        wajib: true,
        keterangan: "Nama lengkap petugas.",
        contoh: "Budi Santoso",
        lebar: 28,
      },
      {
        key: "status_pegawai",
        wajib: true,
        keterangan: "ASN atau MITRA.",
        contoh: "ASN",
        lebar: 16,
        upper: true,
        enumValues: ["ASN", "MITRA"],
      },
      {
        key: "pangkat",
        wajib: false,
        keterangan: "Pangkat. Kosong = '-'.",
        contoh: "Penata Muda",
        lebar: 18,
        defaultValue: "-",
      },
      {
        key: "golongan",
        wajib: false,
        keterangan: "Golongan. Kosong = '-'.",
        contoh: "III/a",
        lebar: 12,
        defaultValue: "-",
      },
      {
        key: "jabatan",
        wajib: false,
        keterangan: "Jabatan. Kosong = '-'.",
        contoh: "Statistisi",
        lebar: 24,
        defaultValue: "-",
      },
      {
        key: "role_global",
        wajib: false,
        keterangan: "USER atau KETUA_TIM. Kosong = petugas baru jadi USER; role petugas lama tidak diubah.",
        contoh: "USER",
        lebar: 16,
        upper: true,
        enumValues: ["USER", "KETUA_TIM"],
      },
    ],
  },

  SUB_SLS: {
    tipe: "SUB_SLS",
    namaFile: "template-sub-sls.xlsx",
    judul: "Template Import Master Sub SLS (16 Digit)",
    kunciUnik: ["id_sub_sls"],
    columns: [
      {
        key: "id_sub_sls",
        wajib: true,
        keterangan:
          "16 digit: Prov(2) + Kab(2) + Kec(3) + Desa(3) + SLS(4) + Sub SLS(2). Format sel harus Teks.",
        contoh: "3309010001000400",
        lebar: 22,
        pattern: RE_16_DIGIT,
        patternMsg: "id_sub_sls harus tepat 16 digit angka.",
      },
      {
        key: "nama_kec",
        wajib: true,
        keterangan: "Nama kecamatan (membentuk master_kecamatan otomatis).",
        contoh: "Mojosongo",
        lebar: 24,
      },
      {
        key: "nama_desa",
        wajib: true,
        keterangan: "Nama desa/kelurahan (membentuk master_desa otomatis).",
        contoh: "Mojosongo",
        lebar: 24,
      },
      {
        key: "nama_sls",
        wajib: false,
        keterangan: "Nama SLS (RT/RW/Dusun). Boleh kosong.",
        contoh: "RT 001 RW 004",
        lebar: 24,
      },
    ],
    validasiBaris: (row, opts) => {
      const out: { kolom: string | null; pesan: string }[] = [];
      const id = row.id_sub_sls;
      if (id && RE_16_DIGIT.test(id)) {
        if (opts.kodeProv && id.slice(0, 2) !== opts.kodeProv) {
          out.push({
            kolom: "id_sub_sls",
            pesan: `Kode provinsi (${id.slice(0, 2)}) tidak sama dengan pengaturan instansi (${opts.kodeProv}).`,
          });
        }
        if (opts.kodeKab && id.slice(2, 4) !== opts.kodeKab) {
          out.push({
            kolom: "id_sub_sls",
            pesan: `Kode kabupaten (${id.slice(2, 4)}) tidak sama dengan pengaturan instansi (${opts.kodeKab}).`,
          });
        }
      }
      return out;
    },
    turunan: (row) => {
      const id = row.id_sub_sls as string;
      return {
        ...row,
        kode_prov: id.slice(0, 2),
        kode_kab: id.slice(2, 4),
        kode_kec: id.slice(4, 7),
        kode_desa: id.slice(7, 10),
        kode_sls: id.slice(10, 14),
        kode_sub_sls: id.slice(14, 16),
      };
    },
  },

  ANGGARAN: {
    tipe: "ANGGARAN",
    namaFile: "template-anggaran.xlsx",
    judul: "Template Import Master Anggaran",
    kunciUnik: ["program", "kegiatan_anggaran", "output", "komponen", "akun"],
    columns: [
      { key: "program", maks: MAKS_PANJANG_ANGGARAN.program, wajib: true, keterangan: "Program.", contoh: "Program Penyediaan dan Pelayanan Informasi Statistik", lebar: 40 },
      { key: "kegiatan_anggaran", maks: MAKS_PANJANG_ANGGARAN.kegiatan_anggaran, wajib: true, keterangan: "Kegiatan (anggaran).", contoh: "Penyelenggaraan Survei", lebar: 36 },
      { key: "output", maks: MAKS_PANJANG_ANGGARAN.output, wajib: true, keterangan: "Output.", contoh: "Publikasi/Laporan Statistik", lebar: 32 },
      { key: "komponen", maks: MAKS_PANJANG_ANGGARAN.komponen, wajib: true, keterangan: "Komponen.", contoh: "Pengumpulan Data Lapangan", lebar: 32 },
      {
        key: "akun", maks: MAKS_PANJANG_ANGGARAN.akun,
        wajib: true,
        keterangan: "Akun / mata anggaran. 3 karakter pertama dipakai sebagai {{kode_anggaran}}. Format sel Teks.",
        contoh: "524111",
        lebar: 16,
      },
      { key: "label_ringkas", maks: MAKS_PANJANG_ANGGARAN.label_ringkas, wajib: true, keterangan: "Label ringkas untuk dropdown pilihan di aplikasi.", contoh: "Survei Ekonomi - Lapangan", lebar: 32 },
    ],
  },

  SAMPEL_LAPANGAN: {
    tipe: "SAMPEL_LAPANGAN",
    namaFile: "template-sampel-lapangan.xlsx",
    judul: "Template Import Sampel Lapangan",
    // Baris identik (jenis, nama, wilayah, NKS, no urut) dalam satu file dianggap ganda.
    kunciUnik: ["jenis_sampel", "nama_responden", "id_sub_sls", "nama_kec", "nama_desa", "nks", "no_urut_ruta"],
    columns: [
      {
        key: "jenis_sampel",
        wajib: true,
        keterangan: "UTAMA atau CADANGAN.",
        contoh: "UTAMA",
        lebar: 16,
        upper: true,
        enumValues: ["UTAMA", "CADANGAN"],
      },
      { key: "nama_responden", wajib: true, keterangan: "Nama responden / KRT.", contoh: "Siti Aminah", lebar: 28 },
      { key: "alamat", wajib: false, keterangan: "Alamat. Boleh kosong.", contoh: "Dk. Krajan RT 01/04", lebar: 30 },
      {
        key: "id_sub_sls",
        wajib: false,
        keterangan:
          "16 digit Sub SLS. Bila diisi, kecamatan & desa diambil dari master. Bila kosong, nama_kec dan nama_desa WAJIB diisi.",
        contoh: "3309010001000400",
        lebar: 22,
        pattern: RE_16_DIGIT,
        patternMsg: "id_sub_sls harus tepat 16 digit angka (atau dikosongkan).",
      },
      { key: "nama_kec", wajib: false, keterangan: "Nama kecamatan (wajib bila id_sub_sls kosong).", contoh: "Mojosongo", lebar: 22 },
      { key: "nama_desa", wajib: false, keterangan: "Nama desa (wajib bila id_sub_sls kosong).", contoh: "Mojosongo", lebar: 22 },
      { key: "nks", wajib: false, keterangan: "NKS. Opsional. Format sel Teks.", contoh: "0004", lebar: 12 },
      { key: "no_urut_ruta", wajib: false, keterangan: "No. urut rumah tangga. Opsional. Format sel Teks.", contoh: "012", lebar: 14 },
      { key: "keterangan", wajib: false, keterangan: "Keterangan tambahan. Opsional.", contoh: "", lebar: 28 },
      {
        key: "id_pegawai_petugas",
        wajib: false,
        keterangan:
          "ID Pegawai (NIP / ID Sobat) petugas yang menangani sampel ini. Opsional; bila diisi, petugas harus sudah ada di Penugasan kegiatan ini. Format sel Teks.",
        contoh: "198501012010011001",
        lebar: 24,
      },
    ],
    // Nomor baris Excel dibawa ke `rows[].baris` agar galat tahap pemetaan (di route) bisa menunjuk baris yang benar.
    turunan: (row, nomorBaris) => ({ ...row, baris: String(nomorBaris) }),
    validasiBaris: (row) => {
      const out: { kolom: string | null; pesan: string }[] = [];
      if (!row.id_sub_sls) {
        if (!row.nama_kec) out.push({ kolom: "nama_kec", pesan: "nama_kec wajib diisi bila id_sub_sls kosong." });
        if (!row.nama_desa) out.push({ kolom: "nama_desa", pesan: "nama_desa wajib diisi bila id_sub_sls kosong." });
      }
      return out;
    },
  },
};

// ---------------------------------------------------------------------------
// Helper umum
// ---------------------------------------------------------------------------

function normalisasiHeader(v: unknown): string {
  return String(v ?? "")
    .trim()
    .toLowerCase()
    .replace(/[\s\-]+/g, "_");
}

function kolomHuruf(index: number): string {
  return XLSX.utils.encode_col(index);
}

function toBuffer(wb: XLSX.WorkBook): Buffer {
  const out = XLSX.write(wb, { bookType: "xlsx", type: "buffer" }) as Buffer;
  return Buffer.isBuffer(out) ? out : Buffer.from(out);
}

function jadikanBuffer(file: Buffer | Uint8Array | ArrayBuffer): Buffer {
  if (Buffer.isBuffer(file)) return file;
  if (file instanceof ArrayBuffer) return Buffer.from(file);
  return Buffer.from(file.buffer, file.byteOffset, file.byteLength);
}

/** Ubah isi sel mentah menjadi teks bersih. Melempar Error bila angka panjang sudah rusak presisinya. */
function selKeTeks(v: unknown): string {
  if (v === null || v === undefined) return "";
  if (typeof v === "number") {
    if (!Number.isFinite(v)) return "";
    if (Math.abs(v) >= BATAS_ANGKA_PANJANG) {
      throw new Error(
        "Angka terlalu panjang disimpan sebagai angka (digit belakang bisa rusak). Ubah format kolom menjadi Teks lalu ketik ulang."
      );
    }
    return String(v);
  }
  if (typeof v === "boolean") return v ? "TRUE" : "FALSE";
  if (v instanceof Date) return v.toISOString();
  return String(v).trim();
}

// ---------------------------------------------------------------------------
// exportTemplateExcel
// ---------------------------------------------------------------------------

export function getExcelTemplateFileName(tipe: ExcelTemplateType): string {
  return SPECS[tipe].namaFile;
}

/**
 * Membuat template kosong untuk import massal.
 * Sheet "Data": baris 1 = judul kolom, baris 2.. = kosong berformat Teks.
 * Sheet "Petunjuk": daftar kolom, wajib/opsional, penjelasan, contoh.
 */
export function exportTemplateExcel(
  tipe: ExcelTemplateType,
  opts: ExportTemplateExcelOptions = {}
): Buffer {
  const spec = SPECS[tipe];
  if (!spec) throw new Error(`Tipe template tidak dikenal: ${String(tipe)}`);

  const jumlahBaris = Math.max(
    0,
    Math.min(opts.jumlahBarisFormatTeks ?? DEFAULT_ROWS_FORMAT_TEKS, EXCEL_MAX_ROWS)
  );

  // --- Sheet Data ---
  const wsData: XLSX.WorkSheet = {};
  spec.columns.forEach((col, c) => {
    wsData[XLSX.utils.encode_cell({ r: 0, c })] = { t: "s", v: col.key };
    for (let r = 1; r <= jumlahBaris; r++) {
      // Sel kosong berformat Teks ("@") agar angka panjang & nol di depan tidak rusak.
      wsData[XLSX.utils.encode_cell({ r, c })] = { t: "s", v: "", z: "@" };
    }
  });
  wsData["!ref"] = `A1:${kolomHuruf(spec.columns.length - 1)}${jumlahBaris + 1}`;
  wsData["!cols"] = spec.columns.map((col) => ({ wch: Math.max(col.lebar, col.key.length + 2) }));

  // --- Sheet Petunjuk ---
  const aoa: (string | number)[][] = [
    [spec.judul],
    [],
    ["Cara pakai:"],
    [`1. Isi data di sheet "${SHEET_DATA}" mulai baris 2. Jangan mengubah / menghapus judul kolom di baris 1.`],
    ["2. Kolom bertanda WAJIB harus terisi. Baris yang seluruhnya kosong diabaikan."],
    ["3. Jangan mengubah format kolom (sudah Teks). Angka panjang (NIP, NIK, id_sub_sls) rusak bila disimpan sebagai angka."],
    ["4. Simpan sebagai .xlsx lalu unggah. Bila ada kesalahan, sistem menampilkan nomor baris & kolom yang bermasalah."],
    [],
    ["kolom", "wajib/opsional", "keterangan", "contoh"],
    ...spec.columns.map((col) => [
      col.key,
      col.wajib ? "WAJIB" : "opsional",
      col.keterangan,
      col.contoh,
    ]),
  ];
  const wsPetunjuk = XLSX.utils.aoa_to_sheet(aoa);
  wsPetunjuk["!cols"] = [{ wch: 22 }, { wch: 16 }, { wch: 90 }, { wch: 40 }];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, wsData, SHEET_DATA);
  XLSX.utils.book_append_sheet(wb, wsPetunjuk, SHEET_PETUNJUK);
  return toBuffer(wb);
}

// ---------------------------------------------------------------------------
// parseExcelFile
// ---------------------------------------------------------------------------

/**
 * Membaca & memvalidasi file .xlsx hasil isian template.
 * Tidak melempar error untuk kesalahan isi file: semua dilaporkan di `errors`
 * (baris 0 = kesalahan tingkat file). Hanya baris valid yang masuk `rows`.
 */
export function parseExcelFile(
  file: Buffer | Uint8Array | ArrayBuffer,
  tipe: ExcelTemplateType,
  opts: ParseExcelOptions = {}
): ParseExcelResult {
  const spec = SPECS[tipe];
  if (!spec) throw new Error(`Tipe template tidak dikenal: ${String(tipe)}`);

  const hasil: ParseExcelResult = { tipe, sheet: null, rows: [], errors: [], totalBaris: 0 };
  const errFile = (pesan: string) => {
    hasil.errors.push({ baris: 0, kolom: null, pesan });
    return hasil;
  };

  const buf = jadikanBuffer(file);
  if (buf.byteLength === 0) return errFile("File kosong.");
  if (buf.byteLength > EXCEL_MAX_FILE_BYTES) {
    return errFile(`Ukuran file melebihi batas ${Math.round(EXCEL_MAX_FILE_BYTES / 1024 / 1024)} MB.`);
  }

  let wb: XLSX.WorkBook;
  try {
    wb = XLSX.read(buf, { type: "buffer", cellDates: false, sheetRows: BATAS_BARIS_DIBACA });
  } catch {
    return errFile("File tidak dapat dibaca. Pastikan file berformat .xlsx yang valid.");
  }
  if (!wb.SheetNames.length) return errFile("File tidak memiliki sheet.");

  const namaSheet =
    wb.SheetNames.find((n) => n.trim().toLowerCase() === SHEET_DATA.toLowerCase()) ?? wb.SheetNames[0];
  hasil.sheet = namaSheet;
  const ws = wb.Sheets[namaSheet];
  if (!ws || !ws["!ref"]) return errFile(`Sheet "${namaSheet}" kosong.`);

  // !fullref hanya ada bila sheet terpotong: tolak, jangan sampai baris bawah hilang diam-diam.
  if (ws["!fullref"]) return errFile(`Sheet terlalu panjang. Hapus baris kosong di bawah data (batas ${EXCEL_MAX_ROWS} baris data).`);
  const range = XLSX.utils.decode_range(ws["!ref"]);

  const aoa = XLSX.utils.sheet_to_json<unknown[]>(ws, {
    header: 1,
    raw: true,
    defval: null,
    blankrows: true,
  });
  if (aoa.length === 0) return errFile(`Sheet "${namaSheet}" kosong.`);

  // Baris yang hanya berformat (kosong) tidak dihitung.
  let akhir = aoa.length - 1;
  while (akhir > 0 && !(aoa[akhir] ?? []).some((v) => v !== null && String(v).trim() !== "")) akhir--;
  if (akhir > EXCEL_MAX_ROWS) return errFile(`Jumlah baris melebihi batas ${EXCEL_MAX_ROWS} baris data.`);

  // Peta header -> indeks kolom.
  const header = (aoa[0] ?? []).map(normalisasiHeader);
  const idx = new Map<string, number>();
  header.forEach((h, i) => {
    if (h && !idx.has(h)) idx.set(h, i);
  });

  // Kolom wajib yang hilang = fatal. Kolom opsional yang hilang = dianggap kosong.
  const fatal = spec.columns.filter((c) => c.wajib && !idx.has(c.key)).map((c) => c.key);
  if (fatal.length) {
    return errFile(
      `Kolom wajib tidak ditemukan di baris 1: ${fatal.join(", ")}. Gunakan template terbaru dan jangan ubah judul kolom.`
    );
  }

  // Judul asing + kolom template hilang = kemungkinan salah ketik: jangan diabaikan diam-diam.
  const asing = header.filter((h) => h && !spec.columns.some((c) => c.key === h));
  const hilang = spec.columns.filter((c) => !idx.has(c.key)).map((c) => c.key);
  if (asing.length && hilang.length) {
    return errFile(`Kolom tidak dikenal: ${asing.join(", ")}. Kolom template yang tidak ada: ${hilang.join(", ")}. Perbaiki judul kolom, atau hapus kolom tambahan.`);
  }

  const kunciTerlihat = new Map<string, number>();
  // Konsistensi nama wilayah dalam satu file (khusus SUB_SLS).
  const namaKecPerKode = new Map<string, string>();
  const namaDesaPerKode = new Map<string, string>();

  const barisOffset = range.s.r + 1; // nomor baris Excel dari index 0

  for (let i = 1; i < aoa.length; i++) {
    const mentah = aoa[i] ?? [];
    const nomorBaris = barisOffset + i;

    // Lewati baris yang seluruh kolom relevannya kosong.
    const adaIsi = spec.columns.some((col) => {
      const ci = idx.get(col.key);
      if (ci === undefined) return false;
      const v = mentah[ci];
      return v !== null && v !== undefined && String(v).trim() !== "";
    });
    if (!adaIsi) continue;

    hasil.totalBaris++;
    const errorBaris: ExcelRowError[] = [];
    const row: ExcelRow = {};

    for (const col of spec.columns) {
      const ci = idx.get(col.key);
      let teks = "";
      if (ci !== undefined) {
        try {
          teks = selKeTeks(mentah[ci]);
        } catch (e) {
          errorBaris.push({ baris: nomorBaris, kolom: col.key, pesan: (e as Error).message });
          row[col.key] = null;
          continue;
        }
      }
      if (col.upper) teks = teks.toUpperCase();
      if (teks === "" && col.defaultValue !== undefined) teks = col.defaultValue;

      if (teks === "") {
        if (col.wajib) errorBaris.push({ baris: nomorBaris, kolom: col.key, pesan: `${col.key} wajib diisi.` });
        row[col.key] = null;
        continue;
      }
      if (col.enumValues && !col.enumValues.includes(teks)) {
        errorBaris.push({
          baris: nomorBaris,
          kolom: col.key,
          pesan: `${col.key} harus salah satu dari: ${col.enumValues.join(", ")} (terbaca: "${teks}").`,
        });
      } else if (col.pattern && !col.pattern.test(teks)) {
        errorBaris.push({
          baris: nomorBaris,
          kolom: col.key,
          pesan: col.patternMsg ?? `${col.key} tidak sesuai format.`,
        });
      }
      if (col.maks && teks.length > col.maks) {
        errorBaris.push({ baris: nomorBaris, kolom: col.key, pesan: `${col.key} maksimal ${col.maks} karakter.` });
      }
      row[col.key] = teks;
    }

    if (spec.validasiBaris && errorBaris.length === 0) {
      for (const e of spec.validasiBaris(row, opts)) {
        errorBaris.push({ baris: nomorBaris, kolom: e.kolom, pesan: e.pesan });
      }
    }

    // Duplikat dalam file.
    if (spec.kunciUnik && errorBaris.length === 0) {
      const kunci = spec.kunciUnik.map((k) => (row[k] ?? "").toLowerCase()).join("||");
      const pertama = kunciTerlihat.get(kunci);
      if (pertama !== undefined) {
        errorBaris.push({
          baris: nomorBaris,
          kolom: spec.kunciUnik.length === 1 ? spec.kunciUnik[0] : null,
          pesan: `Data ganda: sama dengan baris ${pertama}.`,
        });
      } else {
        kunciTerlihat.set(kunci, nomorBaris);
      }
    }

    // Konsistensi nama kecamatan/desa untuk kode yang sama (SUB_SLS).
    if (tipe === "SUB_SLS" && errorBaris.length === 0) {
      const id = row.id_sub_sls as string;
      const kodeKec = id.slice(4, 7);
      const kodeDesa = `${kodeKec}.${id.slice(7, 10)}`;
      const namaKec = (row.nama_kec as string).trim();
      const namaDesa = (row.nama_desa as string).trim();
      const kecLama = namaKecPerKode.get(kodeKec);
      if (kecLama !== undefined && kecLama.toLowerCase() !== namaKec.toLowerCase()) {
        errorBaris.push({
          baris: nomorBaris,
          kolom: "nama_kec",
          pesan: `Kode kecamatan ${kodeKec} sebelumnya bernama "${kecLama}", tetapi di sini "${namaKec}".`,
        });
      }
      const desaLama = namaDesaPerKode.get(kodeDesa);
      if (desaLama !== undefined && desaLama.toLowerCase() !== namaDesa.toLowerCase()) {
        errorBaris.push({
          baris: nomorBaris,
          kolom: "nama_desa",
          pesan: `Kode desa ${kodeDesa} sebelumnya bernama "${desaLama}", tetapi di sini "${namaDesa}".`,
        });
      }
      if (errorBaris.length === 0) {
        if (kecLama === undefined) namaKecPerKode.set(kodeKec, namaKec);
        if (desaLama === undefined) namaDesaPerKode.set(kodeDesa, namaDesa);
      }
    }

    if (errorBaris.length) {
      hasil.errors.push(...errorBaris);
    } else {
      hasil.rows.push(spec.turunan ? spec.turunan(row, nomorBaris) : row);
    }
  }

  if (hasil.totalBaris === 0) {
    hasil.errors.push({ baris: 0, kolom: null, pesan: "Tidak ada baris data yang terisi di bawah judul kolom." });
  }
  return hasil;
}

// ---------------------------------------------------------------------------
// exportRekapTranslokExcel
// ---------------------------------------------------------------------------

const FMT_RIBUAN = "#,##0";

function setTeks(ws: XLSX.WorkSheet, r: number, c: number, v: string): void {
  ws[XLSX.utils.encode_cell({ r, c })] = { t: "s", v, z: "@" };
}

function setAngka(ws: XLSX.WorkSheet, r: number, c: number, v: number, z = FMT_RIBUAN): void {
  ws[XLSX.utils.encode_cell({ r, c })] = { t: "n", v, z };
}

/**
 * Excel Rekap Translok: angka saja (tanpa "Rp"), kolom Biaya bertipe angka,
 * baris JUMLAH memakai rumus SUM, blok TTD 3 pihak (PPK, Bendahara, Pembuat Daftar)
 * dengan ruang kosong untuk tanda tangan basah.
 */
export function exportRekapTranslokExcel(input: RekapTranslokExcelInput): Buffer {
  const ws: XLSX.WorkSheet = {};
  const merges: XLSX.Range[] = [];
  const LAST_COL = 6; // A..G
  const merge = (r1: number, c1: number, r2: number, c2: number) =>
    merges.push({ s: { r: r1, c: c1 }, e: { r: r2, c: c2 } });

  // Judul
  setTeks(ws, 0, 0, "REKAPITULASI TRANSPORT LOKAL");
  merge(0, 0, 0, LAST_COL);

  // Blok header (label A:B, nilai C:G)
  const meta: [string, string][] = [
    ["Kabupaten", input.kabupaten],
    ["Program", input.program],
    ["Kegiatan", input.kegiatan_anggaran],
    ["Output", input.output],
    ["Komponen", input.komponen],
    ["Akun", input.akun],
  ];
  let r = 2;
  for (const [label, nilai] of meta) {
    setTeks(ws, r, 0, label);
    merge(r, 0, r, 1);
    setTeks(ws, r, 2, `: ${nilai ?? ""}`);
    merge(r, 2, r, LAST_COL);
    r++;
  }

  // Header tabel
  r++; // baris kosong
  const headerRow = r;
  ["No", "Nama", "NIK/NIP", "Asal - Tujuan", "Tgl Berangkat", "Lama (Hari)", "Biaya (Rp)"].forEach((h, c) =>
    setTeks(ws, headerRow, c, h)
  );
  r++;

  // Baris data
  const firstData = r;
  input.rows.forEach((row, i) => {
    setAngka(ws, r, 0, i + 1, "0");
    setTeks(ws, r, 1, row.nama);
    setTeks(ws, r, 2, row.nik_nip);
    setTeks(ws, r, 3, row.asal_tujuan);
    setTeks(ws, r, 4, row.tgl_berangkat);
    setAngka(ws, r, 5, row.lama, "0");
    setAngka(ws, r, 6, row.biaya);
    r++;
  });
  const lastData = r - 1;

  // Baris JUMLAH (rumus SUM, nilai cache ikut ditulis)
  const total = input.rows.reduce((acc, x) => acc + (Number(x.biaya) || 0), 0);
  setTeks(ws, r, 0, "JUMLAH");
  merge(r, 0, r, 5);
  if (input.rows.length > 0) {
    ws[XLSX.utils.encode_cell({ r, c: 6 })] = {
      t: "n",
      v: total,
      f: `SUM(G${firstData + 1}:G${lastData + 1})`,
      z: FMT_RIBUAN,
    };
  } else {
    setAngka(ws, r, 6, 0);
  }
  r += 3;

  // Blok TTD 3 pihak: PPK (B), Bendahara (D), Pembuat Daftar (F:G)
  const ttd: { c: number; cEnd: number; jabatan: string; nama: string; nip: string }[] = [
    { c: 1, cEnd: 2, jabatan: "Pejabat Pembuat Komitmen", nama: input.nama_ppk, nip: input.nip_ppk },
    { c: 3, cEnd: 3, jabatan: "Bendahara Pengeluaran", nama: input.nama_bendahara, nip: input.nip_bendahara },
    { c: 5, cEnd: 6, jabatan: "Pembuat Daftar", nama: input.nama_pembuat_daftar, nip: input.nip_pembuat_daftar },
  ];
  const rJabatan = r;
  const rNama = r + 5; // 4 baris kosong untuk tanda tangan basah
  const rNip = r + 6;
  for (const t of ttd) {
    setTeks(ws, rJabatan, t.c, t.jabatan);
    setTeks(ws, rNama, t.c, t.nama ?? "");
    setTeks(ws, rNip, t.c, `NIP. ${t.nip ?? ""}`);
    if (t.cEnd > t.c) {
      merge(rJabatan, t.c, rJabatan, t.cEnd);
      merge(rNama, t.c, rNama, t.cEnd);
      merge(rNip, t.c, rNip, t.cEnd);
    }
  }

  ws["!ref"] = `A1:${kolomHuruf(LAST_COL)}${rNip + 1}`;
  ws["!merges"] = merges;
  // Total lebar ~109 karakter + margin sempit agar muat satu halaman A4 portrait.
  // (xlsx edisi komunitas tidak dapat menulis orientasi/skala cetak maupun gaya sel; atur manual di Excel bila perlu.)
  ws["!cols"] = [{ wch: 4 }, { wch: 20 }, { wch: 21 }, { wch: 24 }, { wch: 16 }, { wch: 12 }, { wch: 12 }];
  ws["!margins"] = { left: 0.3, right: 0.3, top: 0.5, bottom: 0.5, header: 0.3, footer: 0.3 };

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Rekap Translok");
  return toBuffer(wb);
}

/** Unduhan hasil Cari Mitra (satu sheet). */
export function exportMitraExcel(judul: string[], baris: unknown[][]): Buffer {
  const ws = XLSX.utils.aoa_to_sheet([judul, ...baris]);
  ws["!cols"] = judul.map((j) => ({ wch: Math.max(12, j.length + 2) }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Mitra");
  return XLSX.write(wb, { bookType: "xlsx", type: "buffer" }) as Buffer;
}

// ---------------------------------------------------------------------------
// exportRekapTransportExcel (jumlah translok per bulan, tanpa nominal)
// ---------------------------------------------------------------------------
export function exportRekapTransportExcel(d: DataRekapTransport): Buffer {
  const wb = XLSX.utils.book_new();
  const lembar = (nama: string, baris: (string | number)[][], lebar: number[]) => {
    const ws = XLSX.utils.aoa_to_sheet(baris);
    ws["!cols"] = lebar.map((wch) => ({ wch }));
    XLSX.utils.book_append_sheet(wb, ws, nama);
  };
  const angka = (b: { bulan: number[]; total: number }) => [...b.bulan, b.total];
  const kolomAngka = Array<number>(13).fill(7);

  const petugas = susunMatriks(d, "petugas");
  const isi: (string | number)[][] = [["Nama", ...NAMA_BULAN, "Total"]];
  for (const mitra of [false, true]) {
    const bagian = petugas.filter((b) => b.mitra === mitra);
    if (bagian.length) isi.push([mitra ? "MITRA" : "ASN"], ...bagian.map((b) => [b.nama, ...angka(b)]));
  }
  lembar("Per Petugas", isi, [36, ...kolomAngka]);
  lembar("Per Kegiatan", [["Kegiatan", ...NAMA_BULAN, "Total"], ...susunMatriks(d, "kegiatan").map((b) => [b.nama, ...angka(b)])], [50, ...kolomAngka]);
  lembar(
    "Rincian",
    [
      ["Nama", "Status Pegawai", "Kegiatan", "Tgl Berangkat", "Status Laporan"],
      ...d.item.map((i) => [d.petugas[i.user_id]?.nama ?? "-", d.petugas[i.user_id]?.mitra ? "Mitra" : "ASN", d.kegiatan[i.kegiatan_id] ?? "-", i.tgl_berangkat, i.status]),
    ],
    [36, 16, 50, 15, 16],
  );
  return toBuffer(wb);
}
