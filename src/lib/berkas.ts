/**
 * B1 — Tautan file Drive lewat aplikasi. File di Drive privat; hanya `api/berkas` yang membacanya.
 * Tautan ditandatangani untuk satu pengguna, jadi HANYA boleh dibuat sesudah hak aksesnya diperiksa.
 * Masa berlaku 6-12 jam (dibulatkan agar URL tidak berubah di tiap permintaan).
 */
import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { idDariUrlDrive } from "@/lib/sampel-foto";

const JENDELA_DETIK = 6 * 60 * 60;

/** Kunci turunan: tanda tangan ini tidak bisa dipakai sebagai cookie sesi. */
function tanda(fileId: string, userId: string, exp: number): Buffer {
  const rahasia = process.env.SESSION_SECRET;
  if (!rahasia) throw new Error("Env SESSION_SECRET belum diisi.");
  const kunci = createHmac("sha256", rahasia).update("berkas-v1").digest();
  return createHmac("sha256", kunci).update(`${fileId}.${userId}.${exp}`).digest();
}

export function tautanBerkas(userId: string, fileId: string): string;
export function tautanBerkas(userId: string, fileId: string | null): string | null;
export function tautanBerkas(userId: string, fileId: string | null): string | null {
  if (!fileId) return null;
  const exp = (Math.floor(Date.now() / 1000 / JENDELA_DETIK) + 2) * JENDELA_DETIK;
  return `/api/berkas?f=${encodeURIComponent(fileId)}&e=${exp}&s=${tanda(fileId, userId, exp).toString("base64url")}`;
}

/** Untuk baris database yang menyimpan tautan Drive (kolom drive_url). */
export function tautanDariUrlDrive(userId: string, url: string | null): string | null {
  return tautanBerkas(userId, idDariUrlDrive(url));
}

export function periksaTautan(userId: string, fileId: string, exp: number, s: string): boolean {
  if (!fileId || !Number.isInteger(exp) || exp < Date.now() / 1000) return false;
  const a = Buffer.from(s, "base64url");
  const b = tanda(fileId, userId, exp);
  return a.length === b.length && timingSafeEqual(a, b);
}
