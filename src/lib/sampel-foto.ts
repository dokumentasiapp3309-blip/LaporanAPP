/**
 * P5.2 — Aturan foto sampel (murni; aman di client & server).
 * Dipakai `api/kegiatan/[id]/sampel/foto/route.ts`, `api/kegiatan/[id]/sampel/route.ts` (blok BERHASIL),
 * `lib/foto-client.ts`, `SampelFotoPanel.tsx`, `SampelTugasPanel.tsx`, dan `(mobile)/petugas/[id]/page.tsx`.
 */
import { DOKUMEN_MAX_BYTES, periksaFileUpload } from "@/lib/validators";
import { periksaUbahStatus, type SampelRingkas } from "@/lib/sampel-status";

/** Maksimum foto per sampel (pagar; foto dibaca Google Docs di P6.x, jadi dibatasi). */
export const FOTO_MAKS_PER_SAMPEL = 5;
/** Format yang diterima (Google Docs hanya menarik JPEG/PNG/GIF dari URL publik). */
export const FOTO_FORMAT_IZIN = "jpg,jpeg,png";
/** Batas body Route Handler Vercel (sama dengan dokumen P3.2). */
export const FOTO_MAKS_BYTE = DOKUMEN_MAX_BYTES;
/** Opsi `browser-image-compression`: foto kamera 3-8 MB menjadi ±0,3-1 MB. */
export const FOTO_KOMPRES = { maxSizeMB: 0.6, maxWidthOrHeight: 1600, initialQuality: 0.8 } as const;

/** null = lolos. Ukuran + ekstensi (jpg/jpeg/png). */
export function periksaFileFoto(namaFile: string, ukuranByte: number): string | null {
  return periksaFileUpload({ namaFile, ukuranByte, formatIzin: FOTO_FORMAT_IZIN });
}

/** null = boleh. Aturan `wajib_foto_sampel`: status BERHASIL butuh >= 1 foto. */
export function periksaBerhasilButuhFoto(wajibFoto: boolean, jumlahFoto: number): string | null {
  if (!wajibFoto) return null;
  return jumlahFoto >= 1 ? null : "Kegiatan ini mewajibkan foto sampel. Unggah minimal 1 foto sebelum menandai Berhasil.";
}

/** null = boleh. Sampel harus bisa diisi (bukan DIGANTI / TIDAK_DIGUNAKAN / cadangan belum dipakai) dan belum penuh. */
export function periksaUnggahFoto(
  s: Pick<SampelRingkas, "jenis_sampel" | "status_sampel" | "menggantikan_sampel_id">,
  jumlahFoto: number,
): string | null {
  const tolak = periksaUbahStatus(s);
  if (tolak) return tolak;
  if (jumlahFoto >= FOTO_MAKS_PER_SAMPEL) return `Jumlah foto sampel ini sudah mencapai batas ${FOTO_MAKS_PER_SAMPEL}. Hapus yang tidak perlu.`;
  return null;
}

/** null = boleh. Sampel BERHASIL pada kegiatan wajib foto tidak boleh kehilangan foto terakhirnya. */
export function periksaHapusFoto(i: { wajibFoto: boolean; statusSampel: string; jumlahFoto: number }): string | null {
  if (i.wajibFoto && i.statusSampel === "BERHASIL" && i.jumlahFoto <= 1) {
    return "Sampel ini berstatus Berhasil dan wajib punya minimal 1 foto. Tambah foto pengganti dulu, atau kembalikan status ke Belum.";
  }
  return null;
}

/** Nama file foto di Drive: foto_<nks>_<ruta>_<stempel>.<ext> (hanya huruf/angka/-). */
export function namaFileFoto(s: { nks: string | null; no_urut_ruta: string | null }, stempel: number, ekstensi: string): string {
  const aman = (v: string | null, f: string) => (v ?? "").replace(/[^A-Za-z0-9-]/g, "").slice(0, 30) || f;
  const ext = ekstensi.toLowerCase() === "png" ? "png" : "jpg";
  return `foto_${aman(s.nks, "tanpa-nks")}_${aman(s.no_urut_ruta, "0")}_${stempel}.${ext}`;
}

/** Thumbnail publik Drive (file berizin "anyone with link"). */
export function urlThumbFoto(driveFileId: string, lebar = 320): string {
  return `https://drive.google.com/thumbnail?id=${encodeURIComponent(driveFileId)}&sz=w${lebar}`;
}

/** Ambil id file Drive dari URL (".../d/<id>/..." atau "?id=<id>"); null bila tak ada. */
export function idDariUrlDrive(url: string | null | undefined): string | null {
  if (!url) return null;
  const m = url.match(/\/d\/([\w-]+)/) ?? url.match(/[?&]id=([\w-]+)/);
  return m ? m[1] : null;
}

/** Thumbnail alternatif (host lain) dipakai sebagai cadangan saat drive.google.com/thumbnail kena 429. */
export function urlThumbAlternatif(driveFileId: string, lebar = 320): string {
  return `https://lh3.googleusercontent.com/d/${encodeURIComponent(driveFileId)}=w${lebar}`;
}

/** Daftar sumber thumbnail berurutan (utama, lalu alternatif) untuk satu foto; tanpa duplikat. URL lewat API aplikasi (diawali "/") dipakai sendirian, tanpa cadangan Google. */
export function daftarSumberThumb(thumbUrl: string | null | undefined, fileUrl: string | null | undefined, lebar = 320): string[] {
  if (thumbUrl?.startsWith("/")) return [thumbUrl];
  const id = idDariUrlDrive(thumbUrl) ?? idDariUrlDrive(fileUrl);
  const hasil: string[] = [];
  if (thumbUrl) hasil.push(thumbUrl);
  else if (id) hasil.push(urlThumbFoto(id, lebar));
  if (id) hasil.push(urlThumbAlternatif(id, lebar));
  return Array.from(new Set(hasil));
}