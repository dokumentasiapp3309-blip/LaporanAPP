import "server-only";
import { google, type docs_v1 } from "googleapis";
import {
  getDriveClient,
  getGoogleAuth,
  bukaPublik,
  tutupPublik,
  uploadFileToDrive,
  trashDriveFile,
  withRetry,
  kodeGalat,
  sanitizeName,
} from "@/lib/drive";

/**
 * Generator dokumen dari Template Google Docs ({{placeholder}}) -> PDF & DOCX.
 * Hanya boleh dipakai di Route Handler / Server Action / Server Component.
 * JANGAN pernah import file ini dari Client Component.
 *
 * Env (sudah ada): GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REFRESH_TOKEN,
 *                  GOOGLE_DRIVE_ROOT_FOLDER_ID
 *
 * Cakupan P1.4: formatRupiah, terbilangRupiah, replace teks, export PDF/DOCX.
 * Cakupan P1.5: replace tabel dinamis (gandakan baris template) & sisip foto
 *               (placeholder {{foto_1}} dst. diganti gambar inline).
 *
 * Konvensi template Google Docs:
 *  - Tabel dinamis: satu baris "baris template" yang sel-selnya berisi
 *    {{kolom}}, mis. {{no}} {{nama}} {{nik_nip}} ... Baris itu digandakan
 *    sebanyak jumlah data. {{no}} otomatis terisi 1,2,3... bila tidak diberikan.
 *  - Huruf kapital (berlaku di semua template): {{nama_kegiatan}} = sesuai data,
 *    {{NAMA_KEGIATAN}} = HURUF BESAR semua. Sama untuk placeholder lain, termasuk kolom tabel.
 *  - Foto: tulis {{foto_1}} ... {{foto_5}} di paragraf/sel tabel (badan dokumen).
 *    Slot foto yang tidak terpakai: isi dataMap { foto_4: "" } agar teksnya hilang.
 */

// ==== PURE START (fungsi murni tanpa dependensi; jangan tambah import di bagian ini)

const SATUAN = [
  "",
  "satu",
  "dua",
  "tiga",
  "empat",
  "lima",
  "enam",
  "tujuh",
  "delapan",
  "sembilan",
  "sepuluh",
  "sebelas",
];

const SKALA: Array<{ nilai: number; nama: string }> = [
  { nilai: 1e12, nama: "triliun" },
  { nilai: 1e9, nama: "miliar" },
  { nilai: 1e6, nama: "juta" },
];

/** Terbilang untuk bilangan bulat positif (< 1 triliun x 1000). Tanpa kata "rupiah". */
function terbilangPositif(n: number): string {
  if (n < 12) return SATUAN[n];
  if (n < 20) return `${terbilangPositif(n - 10)} belas`;
  if (n < 100) {
    const sisa = n % 10;
    return `${terbilangPositif(Math.floor(n / 10))} puluh${
      sisa ? " " + terbilangPositif(sisa) : ""
    }`;
  }
  if (n < 200) {
    const sisa = n - 100;
    return `seratus${sisa ? " " + terbilangPositif(sisa) : ""}`;
  }
  if (n < 1000) {
    const sisa = n % 100;
    return `${terbilangPositif(Math.floor(n / 100))} ratus${
      sisa ? " " + terbilangPositif(sisa) : ""
    }`;
  }
  if (n < 2000) {
    const sisa = n - 1000;
    return `seribu${sisa ? " " + terbilangPositif(sisa) : ""}`;
  }
  if (n < 1e6) {
    const sisa = n % 1000;
    return `${terbilangPositif(Math.floor(n / 1000))} ribu${
      sisa ? " " + terbilangPositif(sisa) : ""
    }`;
  }
  for (const { nilai, nama } of SKALA) {
    if (n >= nilai) {
      const sisa = n % nilai;
      return `${terbilangPositif(Math.floor(n / nilai))} ${nama}${
        sisa ? " " + terbilangPositif(sisa) : ""
      }`;
    }
  }
  return "";
}

function toSafeInteger(value: number | string): number {
  const n = typeof value === "string" ? Number(value.trim()) : value;
  if (!Number.isFinite(n)) throw new Error(`Nominal tidak valid: ${value}`);
  const r = Math.round(n);
  if (Math.abs(r) > Number.MAX_SAFE_INTEGER) {
    throw new Error(`Nominal terlalu besar: ${value}`);
  }
  return r;
}

/**
 * Format angka rupiah dengan pemisah titik, TANPA awalan "Rp" secara default.
 * formatRupiah(100000) -> "100.000". Dengan { prefix: true } -> "Rp 100.000".
 */
export function formatRupiah(
  value: number | string,
  options: { prefix?: boolean } = {}
): string {
  const n = toSafeInteger(value);
  const digits = String(Math.abs(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  const body = n < 0 ? `-${digits}` : digits;
  return options.prefix ? `Rp ${body}` : body;
}

/**
 * Terbilang rupiah, huruf awal kata kapital (gaya kwitansi).
 * terbilangRupiah(100000) -> "Seratus Ribu Rupiah"; 0 -> "Nol Rupiah".
 */
export function terbilangRupiah(value: number | string): string {
  const n = toSafeInteger(value);
  const teks = n === 0 ? "nol" : terbilangPositif(Math.abs(n));
  const hasil = `${n < 0 ? "minus " : ""}${teks} rupiah`;
  return hasil.replace(/\b\p{L}/gu, (c) => c.toUpperCase());
}

/**
 * Isi satu sel baris-template: ganti {{kunci}} dengan nilai `row[kunci]`.
 * Kunci yang tidak ada di `row` menjadi "" (kecuali {{no}} -> nomor urut).
 * isiTemplateBaris("{{no}}. {{nama}}", { nama: "Budi" }, 2) -> "2. Budi"
 */
export function isiTemplateBaris(
  template: string,
  row: Record<string, string | number | null | undefined>,
  nomor: number
): string {
  return template.replace(/\{\{\s*([^{}]+?)\s*\}\}/g, (_m, k: string) => {
    const key = k.trim();
    if (Object.prototype.hasOwnProperty.call(row, key)) {
      const v = row[key];
      return v === null || v === undefined ? "" : String(v);
    }
    const kecil = key.toLowerCase();
    if (key === key.toUpperCase() && Object.prototype.hasOwnProperty.call(row, kecil)) {
      return String(row[kecil] ?? "").toLocaleUpperCase("id");
    }
    return kecil === "no" ? String(nomor) : "";
  });
}

// ==== PURE END

export type DocDataValue = string | number | null | undefined;
export type DocDataMap = Record<string, DocDataValue>;

/** Satu tabel dinamis di template. */
export interface DocTableSpec {
  /**
   * Salah satu kunci kolom (tanpa kurung) yang ada di baris template, mis.
   * "nama". Baris pertama (atas ke bawah) yang memuat {{marker}} dipakai
   * sebagai baris template.
   */
  marker: string;
  /** Satu objek per baris; kunci = nama kolom di template. Nilai sudah diformat. */
  rows: DocDataMap[];
  /** Baris di atas baris template diulang di tiap halaman (header tabel). */
  ulangHeader?: boolean;
}

/** Satu foto yang menggantikan placeholder {{key}} di template. */
export interface DocPhoto {
  /** Kunci tanpa kurung, mis. "foto_1" mengganti {{foto_1}}. */
  key: string;
  /** ID file Drive (boleh privat; dibuka sementara saat disisipkan). */
  fileId?: string;
  /** Alternatif fileId: URL gambar publik (JPEG/PNG/GIF). */
  url?: string;
  /** Batas ukuran dalam pt; gambar diskalakan proporsional. Default 300 x 220. */
  maxWidthPt?: number;
  maxHeightPt?: number;
}

export interface RenderDocFromTemplateInput {
  /** Hasil `bacaPlaceholder`: bila diisi, hanya placeholder ini yang diganti. */
  placeholder?: Set<string>;
  /** google_doc_id dari master_template_doc. */
  templateId: string;
  /** Kunci tanpa kurung, mis. { no_spd: "123" } mengganti {{no_spd}}. */
  dataMap: DocDataMap;
  /** Nama file hasil TANPA ekstensi (ditambah .pdf / .docx otomatis). */
  outName: string;
  /** Folder Drive tujuan file hasil. Default: GOOGLE_DRIVE_ROOT_FOLDER_ID. */
  folderId?: string;
  /** (P1.5) Tabel dinamis; diproses sebelum replace teks. */
  tables?: DocTableSpec[];
  /** (P1.5) Foto inline; diproses setelah replace teks. */
  photos?: DocPhoto[];
}

export interface RenderedDoc {
  pdfId: string;
  docxId: string;
  pdfUrl: string;
  docxUrl: string;
  /** Placeholder (kunci dataMap) yang tidak ditemukan di template. */
  placeholderTidakDitemukan: string[];
  /** (P1.5) `marker` tabel yang baris template-nya tidak ditemukan. */
  tabelTidakDitemukan: string[];
  /** (P1.5) Kunci foto yang placeholder-nya tidak ada di template. */
  fotoTidakDitemukan: string[];
  /** (P1.5) Kunci foto yang gagal disisipkan (placeholder dihapus). */
  fotoGagal: string[];
}

const MIME_DOC = "application/vnd.google-apps.document";
const MIME_PDF = "application/pdf";
const MIME_DOCX =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const BATCH_SIZE = 100;

function normalizeValue(v: DocDataValue): string {
  if (v === null || v === undefined) return "";
  return String(v);
}

function normalizeKey(key: string): string {
  return key.trim().replace(/^\{\{\s*/, "").replace(/\s*\}\}$/, "");
}

/**
 * Ganti semua {{placeholder}} di Google Doc `documentId` (teks biasa, termasuk
 * di dalam tabel/header/footer yang sudah ada). Mengembalikan daftar kunci
 * yang tidak ditemukan.
 */
async function replaceTextInDoc(
  documentId: string,
  dataMap: DocDataMap,
  adaDiTemplate?: Set<string>
): Promise<string[]> {
  const docs = google.docs({ version: "v1", auth: getGoogleAuth() });
  const keys = Object.keys(dataMap)
    .map((k) => [normalizeKey(k), normalizeValue(dataMap[k])] as const)
    .filter(([nk]) => nk.length > 0);
  // Varian kapital: {{NAMA_KEGIATAN}} diisi nilai {{nama_kegiatan}} dalam huruf besar.
  const ada = new Set(keys.map(([nk]) => nk));
  const kapital = keys
    .filter(([nk]) => !ada.has(nk.toUpperCase()))
    .map(([nk, v]) => [nk.toUpperCase(), v.toLocaleUpperCase("id")] as const);
  // Bila isi template sudah dibaca, hanya kirim placeholder yang benar-benar ada.
  const semua = [...keys, ...kapital].filter(([nk]) => !adaDiTemplate || adaDiTemplate.has(nk));

  const terpakai = new Set<string>();
  for (let i = 0; i < semua.length; i += BATCH_SIZE) {
    const chunk = semua.slice(i, i + BATCH_SIZE);
    const res = await withRetry(() =>
      docs.documents.batchUpdate({
        documentId,
        requestBody: {
          requests: chunk.map(([nk, v]) => ({
            replaceAllText: {
              containsText: { text: `{{${nk}}}`, matchCase: true },
              replaceText: v,
            },
          })),
        },
      })
    );
    const replies = res.data.replies ?? [];
    chunk.forEach(([nk], idx) => {
      if (replies[idx]?.replaceAllText?.occurrencesChanged) terpakai.add(nk);
    });
  }
  // Dianggap ditemukan bila salah satu bentuk (asli atau kapital) ada di template.
  return keys.map(([nk]) => nk).filter((nk) => !terpakai.has(nk) && !terpakai.has(nk.toUpperCase()));
}

// ==== P1.5: tabel dinamis & foto

type DocElement = docs_v1.Schema$StructuralElement;
type DocRequest = docs_v1.Schema$Request;

const DEFAULT_FOTO_W_PT = 300;
const DEFAULT_FOTO_H_PT = 220;
const OBJECT_REPLACEMENT = "\uFFFC";

function getDocsClient(): docs_v1.Docs {
  return google.docs({ version: "v1", auth: getGoogleAuth() });
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function placeholderRegex(key: string, flags = ""): RegExp {
  return new RegExp(`\\{\\{\\s*${escapeRegExp(normalizeKey(key))}\\s*\\}\\}`, flags);
}

/** Teks paragraf; posisi karakter = indeks Docs (non-teks diwakili 1 karakter pengganti). */
function paragraphText(p: docs_v1.Schema$Paragraph): string {
  return (p.elements ?? [])
    .map((el) =>
      el.textRun
        ? el.textRun.content ?? ""
        : OBJECT_REPLACEMENT.repeat(
            Math.max(0, (el.endIndex ?? 0) - (el.startIndex ?? 0))
          )
    )
    .join("");
}

function forEachParagraph(
  content: DocElement[] | undefined,
  cb: (p: docs_v1.Schema$Paragraph) => void
): void {
  for (const el of content ?? []) {
    if (el.paragraph) cb(el.paragraph);
    else if (el.table) {
      for (const row of el.table.tableRows ?? []) {
        for (const cell of row.tableCells ?? []) {
          forEachParagraph(cell.content, cb);
        }
      }
    }
  }
}

/** Semua tabel (termasuk tabel bersarang), urut dari atas ke bawah. */
function collectTables(content: DocElement[] | undefined): DocElement[] {
  const out: DocElement[] = [];
  for (const el of content ?? []) {
    if (!el.table) continue;
    out.push(el);
    for (const row of el.table.tableRows ?? []) {
      for (const cell of row.tableCells ?? []) {
        out.push(...collectTables(cell.content));
      }
    }
  }
  return out;
}

/** Paragraf langsung milik sel (tabel bersarang di dalam sel TIDAK ikut dihitung). */
function cellParagraphs(cell: docs_v1.Schema$TableCell): string[] {
  return (cell.content ?? [])
    .filter((e) => e.paragraph)
    .map((e) => paragraphText(e.paragraph!));
}

/** Teks sel tanpa newline penutup paragraf terakhir. */
function cellPlainText(cell: docs_v1.Schema$TableCell): string {
  return cellParagraphs(cell).join("").replace(/\n$/, "");
}

interface CellTemplate {
  text: string;
  textStyle: docs_v1.Schema$TextStyle | null;
  alignment: string | null;
}

function readCellTemplate(cell: docs_v1.Schema$TableCell): CellTemplate {
  let textStyle: docs_v1.Schema$TextStyle | null = null;
  let alignment: string | null = null;
  const first = cell.content?.find((e) => e.paragraph)?.paragraph;
  if (first) {
    alignment = first.paragraphStyle?.alignment ?? null;
    const run =
      first.elements?.find((e) => e.textRun && (e.textRun.content ?? "").trim()) ??
      first.elements?.find((e) => e.textRun);
    const ts = run?.textRun?.textStyle;
    if (ts && Object.keys(ts).length > 0) textStyle = ts;
  }
  return { text: cellPlainText(cell), textStyle, alignment };
}

/** Rentang isi sel: dari awal sel sampai sebelum newline penutup. */
function cellContentRange(
  cell: docs_v1.Schema$TableCell
): { start: number; end: number } | null {
  const c = cell.content;
  if (!c?.length) return null;
  const start = c[0].startIndex;
  const lastEnd = c[c.length - 1].endIndex;
  if (start == null || lastEnd == null) return null;
  return { start, end: lastEnd - 1 };
}

function buildCellRequests(
  cell: docs_v1.Schema$TableCell,
  text: string,
  tpl: CellTemplate
): { start: number; requests: DocRequest[] } | null {
  const range = cellContentRange(cell);
  if (!range) return null;
  const requests: DocRequest[] = [];
  if (range.end > range.start) {
    requests.push({
      deleteContentRange: {
        range: { startIndex: range.start, endIndex: range.end },
      },
    });
  }
  if (text) {
    const styled = { startIndex: range.start, endIndex: range.start + text.length };
    requests.push({ insertText: { location: { index: range.start }, text } });
    if (tpl.textStyle) {
      requests.push({
        updateTextStyle: {
          range: styled,
          textStyle: tpl.textStyle,
          fields: Object.keys(tpl.textStyle).join(","),
        },
      });
    }
    if (tpl.alignment) {
      requests.push({
        updateParagraphStyle: {
          range: styled,
          paragraphStyle: { alignment: tpl.alignment },
          fields: "alignment",
        },
      });
    }
  }
  return { start: range.start, requests };
}

/**
 * Isi tabel dinamis: gandakan baris template sebanyak data, lalu isi sel.
 * Mengembalikan false bila baris template tidak ditemukan.
 */
async function fillDynamicTable(
  documentId: string,
  spec: DocTableSpec
): Promise<boolean> {
  const docs = getDocsClient();
  const marker = normalizeKey(spec.marker);
  if (!marker) return false;
  const re = placeholderRegex(marker, "i"); // {{nama}} atau {{NAMA}}

  const first = await withRetry(() => docs.documents.get({ documentId }));
  let tableEl: DocElement | undefined;
  let rowIdx = -1;
  for (const t of collectTables(first.data.body?.content)) {
    const idx = (t.table?.tableRows ?? []).findIndex((r) =>
      (r.tableCells ?? []).some((c) => re.test(cellPlainText(c)))
    );
    if (idx >= 0) {
      tableEl = t;
      rowIdx = idx;
      break;
    }
  }
  const tableStart = tableEl?.startIndex;
  if (!tableEl?.table || rowIdx < 0 || tableStart == null) return false;

  const tableRows = tableEl.table.tableRows ?? [];
  const templates = (tableRows[rowIdx].tableCells ?? []).map(readCellTemplate);
  const n = spec.rows.length;
  const location = (row: number) => ({
    tableStartLocation: { index: tableStart },
    rowIndex: row,
    columnIndex: 0,
  });

  if (spec.ulangHeader && rowIdx > 0) {
    await withRetry(() =>
      docs.documents.batchUpdate({
        documentId,
        requestBody: {
          requests: [{ pinTableHeaderRows: { tableStartLocation: { index: tableStart }, pinnedHeaderRowsCount: rowIdx } }],
        },
      })
    );
  }

  // Tanpa data: hapus baris template (atau kosongkan bila itu satu-satunya baris).
  const blank = n === 0;
  if (blank && tableRows.length > 1) {
    await withRetry(
      () =>
        docs.documents.batchUpdate({
          documentId,
          requestBody: {
            requests: [{ deleteTableRow: { tableCellLocation: location(rowIdx) } }],
          },
        }),
      { aman: false }
    );
    return true;
  }

  const dataRows: DocDataMap[] = blank ? [{}] : spec.rows;

  // Gandakan baris template (n - 1 baris baru tepat di bawahnya).
  let current = first.data;
  if (dataRows.length > 1) {
    await withRetry(
      () =>
        docs.documents.batchUpdate({
          documentId,
          requestBody: {
            requests: Array.from({ length: dataRows.length - 1 }, () => ({
              insertTableRow: {
                tableCellLocation: location(rowIdx),
                insertBelow: true,
              },
            })),
          },
        }),
      { aman: false }
    );
    const refreshed = await withRetry(() => docs.documents.get({ documentId }));
    current = refreshed.data;
  }

  const tableNow = collectTables(current.body?.content).find(
    (t) => t.startIndex === tableStart
  );
  const targetRows = (tableNow?.table?.tableRows ?? []).slice(
    rowIdx,
    rowIdx + dataRows.length
  );
  if (targetRows.length < dataRows.length) {
    throw new Error("Gagal menggandakan baris tabel template.");
  }

  const ops: Array<{ start: number; requests: DocRequest[] }> = [];
  targetRows.forEach((row, i) => {
    (row.tableCells ?? []).forEach((cell, c) => {
      const tpl = templates[Math.min(c, templates.length - 1)];
      if (!tpl) return;
      const text = blank ? "" : isiTemplateBaris(tpl.text, dataRows[i], i + 1);
      const op = buildCellRequests(cell, text, tpl);
      if (op) ops.push(op);
    });
  });
  // Dari indeks terbesar ke terkecil agar indeks sel di atasnya tetap valid.
  ops.sort((a, b) => b.start - a.start);
  const requests = ops.flatMap((o) => o.requests);
  if (requests.length === 0) return true;

  for (let i = 0; i < requests.length; i += BATCH_SIZE * 4) {
    const slice = requests.slice(i, i + BATCH_SIZE * 4);
    await withRetry(
      () =>
        docs.documents.batchUpdate({
          documentId,
          requestBody: { requests: slice },
        }),
      { aman: false }
    );
  }
  return true;
}

function photoUrl(photo: DocPhoto): string {
  if (photo.url) return photo.url;
  if (photo.fileId) {
    return `https://drive.google.com/uc?export=view&id=${encodeURIComponent(
      photo.fileId
    )}`;
  }
  throw new Error(`Foto "${photo.key}" tidak punya fileId/url.`);
}

/**
 * Ganti placeholder {{key}} dengan gambar inline. Tiap foto dikirim sebagai
 * batch sendiri; bila gagal (mis. URL tidak bisa diambil Google) placeholder
 * dihapus supaya dokumen tetap bersih dan kuncinya dilaporkan di `gagal`.
 */
async function insertPhotos(
  documentId: string,
  photos: DocPhoto[]
): Promise<{ tidakDitemukan: string[]; gagal: string[] }> {
  const docs = getDocsClient();
  const doc = await withRetry(() => docs.documents.get({ documentId }));

  interface Occurrence {
    photo: DocPhoto;
    index: number;
    length: number;
    teks: string;
  }
  const found: Occurrence[] = [];
  const seen = new Set<string>();

  forEachParagraph(doc.data.body?.content, (p) => {
    const base = p.elements?.[0]?.startIndex;
    if (base == null) return;
    const text = paragraphText(p);
    for (const photo of photos) {
      const re = placeholderRegex(photo.key, "g");
      let m: RegExpExecArray | null;
      while ((m = re.exec(text)) !== null) {
        found.push({ photo, index: base + m.index, length: m[0].length, teks: m[0] });
        seen.add(normalizeKey(photo.key));
      }
    }
  });

  const tidakDitemukan = photos
    .map((p) => normalizeKey(p.key))
    .filter((k) => k && !seen.has(k));
  const gagal: string[] = [];

  found.sort((a, b) => b.index - a.index);
  // Teks placeholder yang gagal; dibersihkan sesudah semua foto agar indeks tidak bergeser.
  const sisa = new Set<string>();
  for (const occ of found) {
    const range = {
      startIndex: occ.index,
      endIndex: occ.index + occ.length,
    };
    const sisip = () =>
      withRetry(
        () =>
          docs.documents.batchUpdate({
            documentId,
            requestBody: {
              requests: [
                { deleteContentRange: { range } },
                {
                  insertInlineImage: {
                    location: { index: occ.index },
                    uri: photoUrl(occ.photo),
                    objectSize: {
                      width: {
                        magnitude: occ.photo.maxWidthPt ?? DEFAULT_FOTO_W_PT,
                        unit: "PT",
                      },
                      height: {
                        magnitude: occ.photo.maxHeightPt ?? DEFAULT_FOTO_H_PT,
                        unit: "PT",
                      },
                    },
                  },
                },
              ],
            },
          }),
        { aman: false }
      );
    try {
      try {
        await sisip();
      } catch (err) {
        // 400 = ditolak Google (belum ada yang berubah), mis. izin foto ditutup cetak lain. Coba sekali lagi.
        if (kodeGalat(err) !== 400 || !occ.photo.fileId) throw err;
        await bukaPublik(occ.photo.fileId);
        await sisip();
      }
    } catch (err) {
      console.error("[docgen] foto gagal disisipkan:", occ.photo.key, err);
      const key = normalizeKey(occ.photo.key);
      if (!gagal.includes(key)) gagal.push(key);
      sisa.add(occ.teks);
    }
  }
  if (sisa.size) {
    await withRetry(() =>
      docs.documents.batchUpdate({
        documentId,
        requestBody: {
          requests: Array.from(sisa, (t) => ({
            replaceAllText: { containsText: { text: t, matchCase: true }, replaceText: "" },
          })),
        },
      })
    ).catch((err) => console.error("[docgen] bersihkan placeholder foto:", err));
  }
  return { tidakDitemukan, gagal };
}

// ==== END P1.5

async function exportDoc(
  documentId: string,
  mimeType: string
): Promise<Buffer> {
  const drive = getDriveClient();
  const res = await withRetry(() =>
    drive.files.export(
      { fileId: documentId, mimeType },
      { responseType: "arraybuffer" }
    )
  );
  return Buffer.from(res.data as ArrayBuffer);
}

function safeFileBase(name: string): string {
  return sanitizeName(name, "dokumen").slice(0, 140);
}

export interface ParagrafTemplate {
  teks: string;
  /** Nomor baris tabel terdalam (urutan dokumen), null bila di luar tabel. */
  baris: number | null;
  /** false = header, footer, atau catatan kaki. */
  badan: boolean;
}

/** Semua paragraf satu Google Doc (badan, tabel, header, footer, catatan kaki, semua tab). */
export async function bacaParagraf(documentId: string): Promise<ParagrafTemplate[]> {
  const docs = getDocsClient();
  const res = await withRetry(() => docs.documents.get({ documentId, includeTabsContent: true }));
  const hasil: ParagrafTemplate[] = [];
  let jumlahBaris = 0;
  const telusuri = (x: unknown, baris: number | null, badan: boolean) => {
    if (!x || typeof x !== "object") return;
    const elemen = (x as { paragraph?: { elements?: { textRun?: { content?: string | null } }[] } }).paragraph?.elements;
    // Satu placeholder bisa terpecah ke beberapa textRun (beda format), jadi digabung per paragraf.
    if (elemen) hasil.push({ teks: elemen.map((e) => e.textRun?.content ?? "").join(""), baris, badan });
    for (const [kunci, anak] of Object.entries(x)) {
      if (kunci === "tableRows" && Array.isArray(anak)) {
        for (const r of anak) telusuri(r, jumlahBaris++, badan);
      } else telusuri(anak, baris, badan && !["headers", "footers", "footnotes"].includes(kunci));
    }
  };
  telusuri(res.data, null, true);
  return hasil;
}

/** Nama semua {{placeholder}} yang sah di satu Google Doc. */
export async function bacaPlaceholder(documentId: string): Promise<Set<string>> {
  const hasil = new Set<string>();
  for (const p of await bacaParagraf(documentId)) {
    for (const m of p.teks.matchAll(/\{\{([A-Za-z0-9_]+)\}\}/g)) hasil.add(m[1]);
  }
  return hasil;
}

/**
 * Salin template Google Docs -> isi tabel dinamis -> ganti {{placeholder}} ->
 * sisip foto -> export PDF & DOCX ->
 * upload keduanya ke Drive (privat) -> hapus salinan Docs
 * sementara. Template asli tidak pernah diubah.
 */
export async function renderDocFromTemplate(
  input: RenderDocFromTemplateInput
): Promise<RenderedDoc> {
  const drive = getDriveClient();
  const folderId =
    input.folderId ?? process.env.GOOGLE_DRIVE_ROOT_FOLDER_ID ?? "";
  if (!folderId) {
    throw new Error(
      "folderId kosong dan Env GOOGLE_DRIVE_ROOT_FOLDER_ID belum diisi."
    );
  }
  if (!input.templateId) throw new Error("templateId (google_doc_id) kosong.");

  const base = safeFileBase(input.outName);

  const copy = await withRetry(
    () =>
      drive.files.copy({
        fileId: input.templateId,
        requestBody: { name: `${base} (sementara)`, parents: [folderId] },
        fields: "id, mimeType",
      }),
    { aman: false }
  );
  const tempId = copy.data.id;
  if (!tempId) throw new Error("Gagal menyalin template Google Docs.");
  if (copy.data.mimeType && copy.data.mimeType !== MIME_DOC) {
    await drive.files.delete({ fileId: tempId }).catch(() => undefined);
    throw new Error("Template harus berupa Google Docs, bukan file lain.");
  }

  try {
    // 1) Tabel dinamis dulu (agar {{kolom}} baris template tidak ikut tergantikan).
    const tabelTidakDitemukan: string[] = [];
    for (const spec of input.tables ?? []) {
      const ok = await fillDynamicTable(tempId, spec);
      if (!ok) tabelTidakDitemukan.push(normalizeKey(spec.marker));
    }

    // 2) Teks biasa (header/footer/badan/tabel).
    const placeholderTidakDitemukan = await replaceTextInDoc(
      tempId,
      input.dataMap,
      input.placeholder
    );

    // 3) Foto inline.
    let foto = { tidakDitemukan: [] as string[], gagal: [] as string[] };
    if (input.photos && input.photos.length > 0) {
      // Foto privat dibuka hanya selama disisipkan. allSettled: tidak ada izin yang terlewat dicabut.
      const idFoto = [...new Set(input.photos.flatMap((p) => (p.fileId ? [p.fileId] : [])))];
      try {
        await Promise.allSettled(idFoto.map(bukaPublik));
        foto = await insertPhotos(tempId, input.photos);
      } finally {
        await Promise.all(idFoto.map(tutupPublik));
      }
    }

    const [pdfBuf, docxBuf] = await Promise.all([
      exportDoc(tempId, MIME_PDF),
      exportDoc(tempId, MIME_DOCX),
    ]);

    const unggah = await Promise.allSettled([
      uploadFileToDrive({
        buffer: pdfBuf,
        fileName: `${base}.pdf`,
        mimeType: MIME_PDF,
        folderId,
      }),
      uploadFileToDrive({
        buffer: docxBuf,
        fileName: `${base}.docx`,
        mimeType: MIME_DOCX,
        folderId,
      }),
    ]);
    const [hasilPdf, hasilDocx] = unggah;
    if (hasilPdf.status === "rejected" || hasilDocx.status === "rejected") {
      // Jangan tinggalkan pasangan yang berhasil sebagai file yatim.
      await Promise.all(
        unggah.map((u) =>
          u.status === "fulfilled"
            ? trashDriveFile(u.value.fileId).catch((e) => console.error("[docgen] bersihkan Drive:", e))
            : undefined
        )
      );
      throw unggah.find((u) => u.status === "rejected")?.reason;
    }
    const pdf = hasilPdf.value;
    const docx = hasilDocx.value;

    return {
      pdfId: pdf.fileId,
      docxId: docx.fileId,
      pdfUrl: pdf.url,
      docxUrl: docx.url,
      placeholderTidakDitemukan,
      tabelTidakDitemukan,
      fotoTidakDitemukan: foto.tidakDitemukan,
      fotoGagal: foto.gagal,
    };
  } finally {
    // Salinan sementara selalu dibersihkan, sukses maupun gagal.
    await drive.files.delete({ fileId: tempId }).catch(() => undefined);
  }
}
