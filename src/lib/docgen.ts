import "server-only";
import { google } from "googleapis";
import { getDriveClient, getGoogleAuth, uploadFileToDrive } from "@/lib/drive";

/**
 * Generator dokumen dari Template Google Docs ({{placeholder}}) -> PDF & DOCX.
 * Hanya boleh dipakai di Route Handler / Server Action / Server Component.
 * JANGAN pernah import file ini dari Client Component.
 *
 * Env (sudah ada): GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REFRESH_TOKEN,
 *                  GOOGLE_DRIVE_ROOT_FOLDER_ID
 *
 * Cakupan P1.4: formatRupiah, terbilangRupiah, replace teks, export PDF/DOCX.
 * (Replace tabel dinamis & sisip foto ditambahkan di P1.5.)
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

// ==== PURE END

export type DocDataValue = string | number | null | undefined;
export type DocDataMap = Record<string, DocDataValue>;

export interface RenderDocFromTemplateInput {
  /** google_doc_id dari master_template_doc. */
  templateId: string;
  /** Kunci tanpa kurung, mis. { no_spd: "123" } mengganti {{no_spd}}. */
  dataMap: DocDataMap;
  /** Nama file hasil TANPA ekstensi (ditambah .pdf / .docx otomatis). */
  outName: string;
  /** Folder Drive tujuan file hasil. Default: GOOGLE_DRIVE_ROOT_FOLDER_ID. */
  folderId?: string;
}

export interface RenderedDoc {
  pdfId: string;
  docxId: string;
  pdfUrl: string;
  docxUrl: string;
  /** Placeholder (kunci dataMap) yang tidak ditemukan di template. */
  placeholderTidakDitemukan: string[];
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

async function withRetry<T>(fn: () => Promise<T>, attempts = 3): Promise<T> {
  let lastErr: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const e = err as { code?: number | string; status?: number };
      const code = Number(e?.code ?? e?.status);
      const transient =
        code === 429 || (code >= 500 && code < 600) || Number.isNaN(code);
      if (!transient || i === attempts - 1) break;
      await new Promise((r) => setTimeout(r, 400 * 2 ** i));
    }
  }
  throw lastErr;
}

/**
 * Ganti semua {{placeholder}} di Google Doc `documentId` (teks biasa, termasuk
 * di dalam tabel/header/footer yang sudah ada). Mengembalikan daftar kunci
 * yang tidak ditemukan.
 */
async function replaceTextInDoc(
  documentId: string,
  dataMap: DocDataMap
): Promise<string[]> {
  const docs = google.docs({ version: "v1", auth: getGoogleAuth() });
  const keys = Object.keys(dataMap)
    .map((k) => [k, normalizeKey(k)] as const)
    .filter(([, nk]) => nk.length > 0);

  const tidakDitemukan: string[] = [];
  for (let i = 0; i < keys.length; i += BATCH_SIZE) {
    const chunk = keys.slice(i, i + BATCH_SIZE);
    const res = await withRetry(() =>
      docs.documents.batchUpdate({
        documentId,
        requestBody: {
          requests: chunk.map(([orig, nk]) => ({
            replaceAllText: {
              containsText: { text: `{{${nk}}}`, matchCase: true },
              replaceText: normalizeValue(dataMap[orig]),
            },
          })),
        },
      })
    );
    const replies = res.data.replies ?? [];
    chunk.forEach(([, nk], idx) => {
      const changed = replies[idx]?.replaceAllText?.occurrencesChanged ?? 0;
      if (!changed) tidakDitemukan.push(nk);
    });
  }
  return tidakDitemukan;
}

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
  const cleaned = name
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/[\\/]/g, "-")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 140);
  return cleaned || "dokumen";
}

/**
 * Salin template Google Docs -> ganti {{placeholder}} -> export PDF & DOCX ->
 * upload keduanya ke Drive (anyone with link can view) -> hapus salinan Docs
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

  const copy = await withRetry(() =>
    drive.files.copy({
      fileId: input.templateId,
      requestBody: { name: `${base} (sementara)`, parents: [folderId] },
      fields: "id, mimeType",
    })
  );
  const tempId = copy.data.id;
  if (!tempId) throw new Error("Gagal menyalin template Google Docs.");
  if (copy.data.mimeType && copy.data.mimeType !== MIME_DOC) {
    await drive.files.delete({ fileId: tempId }).catch(() => undefined);
    throw new Error("Template harus berupa Google Docs, bukan file lain.");
  }

  try {
    const placeholderTidakDitemukan = await replaceTextInDoc(
      tempId,
      input.dataMap
    );

    const [pdfBuf, docxBuf] = await Promise.all([
      exportDoc(tempId, MIME_PDF),
      exportDoc(tempId, MIME_DOCX),
    ]);

    const [pdf, docx] = await Promise.all([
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

    return {
      pdfId: pdf.fileId,
      docxId: docx.fileId,
      pdfUrl: pdf.url,
      docxUrl: docx.url,
      placeholderTidakDitemukan,
    };
  } finally {
    // Salinan sementara selalu dibersihkan, sukses maupun gagal.
    await drive.files.delete({ fileId: tempId }).catch(() => undefined);
  }
}
