/**
 * P5.2 — Kompresi foto sampel di browser (client-side; Aturan 12). JANGAN di-import dari server.
 * Selalu dikompres (foto kamera besar), pola sama dengan `siapkanFile` P3.2 (`browser-image-compression`, dimuat dinamis).
 * Melempar Error berpesan bahasa Indonesia bila formatnya tidak didukung; galat kompresi -> file asli dipakai
 * (server tetap memeriksa ukuran maks 4 MB).
 */
import { FOTO_KOMPRES } from "@/lib/sampel-foto";
import { ekstensiFile } from "@/lib/validators";

export async function siapkanFotoSampel(file: File): Promise<File> {
  const tipe = (file.type || "").toLowerCase();
  if (tipe.includes("heic") || tipe.includes("heif") || /\.(heic|heif)$/i.test(file.name)) {
    throw new Error("Format HEIC belum didukung. Atur kamera ke JPEG (Paling Kompatibel) atau pilih foto JPG/PNG.");
  }
  let nama = file.name || "foto";
  let ext = ekstensiFile(nama);
  if (!["jpg", "jpeg", "png"].includes(ext)) {
    if (tipe === "image/jpeg") nama = "foto.jpg";
    else if (tipe === "image/png") nama = "foto.png";
    else throw new Error("File harus berupa foto JPG atau PNG.");
    ext = ekstensiFile(nama);
  }
  const asli = nama === file.name ? file : new File([file], nama, { type: tipe || (ext === "png" ? "image/png" : "image/jpeg") });
  try {
    const { default: imageCompression } = await import("browser-image-compression");
    const hasil = await imageCompression(asli, { ...FOTO_KOMPRES, useWebWorker: true });
    if (hasil.size >= asli.size) return asli;
    return new File([hasil], nama, { type: hasil.type || asli.type, lastModified: Date.now() });
  } catch {
    return asli;
  }
}
