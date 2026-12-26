import "server-only";
import { Readable } from "node:stream";
import { google, type drive_v3 } from "googleapis";

/**
 * Integrasi Google Drive (OAuth2 Refresh Token, 1 akun Drive biasa).
 * Hanya boleh dipakai di Route Handler / Server Action / Server Component.
 * JANGAN pernah import file ini dari Client Component.
 *
 * P3.2: + subfolderKeyByTahap, trashDriveFile.
 *
 * Env: GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REFRESH_TOKEN,
 *      GOOGLE_DRIVE_ROOT_FOLDER_ID
 */

const FOLDER_MIME = "application/vnd.google-apps.folder";

/** Sub-folder standar di dalam folder tiap kegiatan (mengikuti tab Detail Kegiatan). */
export const KEGIATAN_SUBFOLDERS = {
  pelatihan: "1 - Pelatihan",
  persiapan: "2 - Persiapan",
  lapangan: "3 - Lapangan",
  perjadin: "4 - Perjadin & SPJ",
  penilaian: "5 - Penilaian",
} as const;

export type KegiatanSubfolderKey = keyof typeof KEGIATAN_SUBFOLDERS;

/** Tahap kegiatan (1-5, sama dengan master_jenis_upload.tahap) -> kunci sub-folder. null bila di luar 1-5. */
export function subfolderKeyByTahap(tahap: number): KegiatanSubfolderKey | null {
  const urut: KegiatanSubfolderKey[] = ["pelatihan", "persiapan", "lapangan", "perjadin", "penilaian"];
  return Number.isInteger(tahap) && tahap >= 1 && tahap <= urut.length ? urut[tahap - 1] : null;
}

export interface FolderMap {
  rootFolderId: string;
  tahunFolderId: string;
  kegiatanFolderId: string;
  subfolders: Record<KegiatanSubfolderKey, string>;
}

export interface EnsureDriveFolderTreeInput {
  tahunAnggaran: number;
  kodeKegiatan: string;
  namaKegiatan: string;
  /** Isi dari kegiatan.folder_drive_id bila sudah ada (dipakai ulang, tidak dibuat baru). */
  kegiatanFolderId?: string | null;
}

export interface UploadFileToDriveInput {
  buffer: Buffer | Uint8Array;
  fileName: string;
  mimeType: string;
  folderId: string;
}

export interface UploadedDriveFile {
  fileId: string;
  url: string;
}

let cachedAuth: InstanceType<typeof google.auth.OAuth2> | null = null;
let cachedDrive: drive_v3.Drive | null = null;

function requireEnv(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Env ${name} belum diisi.`);
  return v;
}

/** OAuth2 client bersama (juga bisa dipakai docgen.ts untuk Google Docs API). */
export function getGoogleAuth(): InstanceType<typeof google.auth.OAuth2> {
  if (cachedAuth) return cachedAuth;
  const auth = new google.auth.OAuth2(
    requireEnv("GOOGLE_CLIENT_ID"),
    requireEnv("GOOGLE_CLIENT_SECRET")
  );
  auth.setCredentials({ refresh_token: requireEnv("GOOGLE_REFRESH_TOKEN") });
  cachedAuth = auth;
  return auth;
}

/** Singleton Drive v3 client yang terautentikasi via Refresh Token. */
export function getDriveClient(): drive_v3.Drive {
  if (cachedDrive) return cachedDrive;
  cachedDrive = google.drive({ version: "v3", auth: getGoogleAuth() });
  return cachedDrive;
}

/** Retry sederhana untuk error sementara (429 / 5xx / jaringan). */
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

function escapeQuery(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
}

/** Nama aman untuk Drive: buang karakter kontrol & pemisah path, rapikan spasi. */
function sanitizeName(name: string, fallback = "tanpa-nama"): string {
  const cleaned = name
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/[\\/]/g, "-")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 150);
  return cleaned || fallback;
}

/** Cari folder bernama `name` di dalam `parentId`; buat bila belum ada. */
async function findOrCreateFolder(
  drive: drive_v3.Drive,
  name: string,
  parentId: string
): Promise<string> {
  const q = [
    `name = '${escapeQuery(name)}'`,
    `mimeType = '${FOLDER_MIME}'`,
    `'${escapeQuery(parentId)}' in parents`,
    "trashed = false",
  ].join(" and ");

  const found = await withRetry(() =>
    drive.files.list({
      q,
      fields: "files(id, name)",
      pageSize: 1,
      spaces: "drive",
    })
  );
  const existing = found.data.files?.[0]?.id;
  if (existing) return existing;

  const created = await withRetry(() =>
    drive.files.create({
      requestBody: { name, mimeType: FOLDER_MIME, parents: [parentId] },
      fields: "id",
    })
  );
  const id = created.data.id;
  if (!id) throw new Error(`Gagal membuat folder Drive "${name}".`);
  return id;
}

/**
 * Pastikan struktur folder kegiatan ada (idempotent):
 *   ROOT / <tahun> / <kode - nama kegiatan> / (1 - Pelatihan ... 5 - Penilaian)
 * Aman dipanggil berulang; folder yang sudah ada dipakai ulang.
 */
export async function ensureDriveFolderTree(
  input: EnsureDriveFolderTreeInput
): Promise<FolderMap> {
  const drive = getDriveClient();
  const rootFolderId = requireEnv("GOOGLE_DRIVE_ROOT_FOLDER_ID");

  const tahunFolderId = await findOrCreateFolder(
    drive,
    String(input.tahunAnggaran),
    rootFolderId
  );

  let kegiatanFolderId = input.kegiatanFolderId ?? null;
  if (kegiatanFolderId) {
    // Verifikasi folder lama masih ada & tidak di trash; jika tidak, buat ulang.
    try {
      const res = await withRetry(() =>
        drive.files.get({ fileId: kegiatanFolderId!, fields: "id, trashed" })
      );
      if (res.data.trashed) kegiatanFolderId = null;
    } catch {
      kegiatanFolderId = null;
    }
  }
  if (!kegiatanFolderId) {
    const nama = sanitizeName(`${input.kodeKegiatan} - ${input.namaKegiatan}`);
    kegiatanFolderId = await findOrCreateFolder(drive, nama, tahunFolderId);
  }

  const entries = await Promise.all(
    (Object.keys(KEGIATAN_SUBFOLDERS) as KegiatanSubfolderKey[]).map(
      async (key) =>
        [
          key,
          await findOrCreateFolder(
            drive,
            KEGIATAN_SUBFOLDERS[key],
            kegiatanFolderId as string
          ),
        ] as const
    )
  );

  return {
    rootFolderId,
    tahunFolderId,
    kegiatanFolderId,
    subfolders: Object.fromEntries(entries) as Record<
      KegiatanSubfolderKey,
      string
    >,
  };
}

/**
 * Upload file ke folder Drive (privat; dibuka lewat `api/berkas`, lihat lib/berkas.ts).
 * Mengembalikan { fileId, url } (url = link Drive untuk disimpan di database, bukan untuk pengguna).
 */
export async function uploadFileToDrive(
  input: UploadFileToDriveInput
): Promise<UploadedDriveFile> {
  const drive = getDriveClient();
  const body = Buffer.isBuffer(input.buffer)
    ? input.buffer
    : Buffer.from(input.buffer);

  const created = await withRetry(() =>
    drive.files.create({
      requestBody: {
        name: sanitizeName(input.fileName, "file"),
        parents: [input.folderId],
      },
      media: {
        mimeType: input.mimeType || "application/octet-stream",
        // Stream baru tiap percobaan agar aman saat retry.
        body: Readable.from(body),
      },
      fields: "id, webViewLink",
    })
  );

  const fileId = created.data.id;
  if (!fileId) throw new Error("Upload ke Drive gagal: fileId kosong.");

  return {
    fileId,
    url:
      created.data.webViewLink ??
      `https://drive.google.com/file/d/${fileId}/view`,
  };
}

/** B1: izin publik SEMENTARA, hanya agar Google Docs bisa mengambil foto. Wajib diikuti `tutupPublik`. */
export async function bukaPublik(fileId: string): Promise<void> {
  await withRetry(() =>
    getDriveClient().permissions.create({ fileId, requestBody: { type: "anyone", role: "reader" } })
  );
}

export async function tutupPublik(fileId: string): Promise<void> {
  try {
    await withRetry(() => getDriveClient().permissions.delete({ fileId, permissionId: "anyoneWithLink" }));
  } catch (err) {
    if (Number((err as { code?: number | string }).code) === 404) return;
    console.error("[drive] GAGAL mencabut izin publik:", fileId, err);
  }
}

/**
 * Pindahkan file Drive ke Sampah (bisa dipulihkan dari Drive; bukan hapus permanen).
 * File yang sudah tidak ada (404) dianggap berhasil. Galat lain dilempar.
 */
export async function trashDriveFile(fileId: string): Promise<void> {
  const id = String(fileId ?? "").trim();
  if (!id) return;
  const drive = getDriveClient();
  try {
    await withRetry(() =>
      drive.files.update({ fileId: id, requestBody: { trashed: true }, fields: "id" })
    );
  } catch (err) {
    const e = err as { code?: number | string; status?: number };
    if (Number(e?.code ?? e?.status) === 404) return;
    throw err;
  }
}


/** PL.1 — sub-folder di luar daftar standar, dibuat hanya saat dipakai. */
export async function ensureSubfolder(parentId: string, nama: string): Promise<string> {
  return findOrCreateFolder(getDriveClient(), nama, parentId);
}
