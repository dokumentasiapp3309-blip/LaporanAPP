import { zipSync, type Zippable } from "fflate";

/**
 * 16.6 — Susun ZIP foto di browser (bukan di server: tanpa batas 60 detik), dipecah per 200 foto.
 * Folder: Pengawas/Petugas/SubSLS; nama file: NKS_ruta_urutan.
 * Dokumentasi umum (21.4): Dokumentasi Umum/Kategori; nama file: Petugas - keterangan.
 */

export const FOTO_PER_ZIP = 200;
const BERSAMAAN = 3;
const PERCOBAAN = 3;

export interface FotoUnduh {
  url: string;
  sampel_id: string;
  pengawas: string;
  petugas: string;
  sls: string;
  nks: string | null;
  ruta: string | null;
  uploaded_at: string | null;
  /** Hanya pada foto dokumentasi umum. */
  umum?: { kategori: string; keterangan: string };
}

/** Nama folder/file aman untuk Windows. */
export function bersih(v: string): string {
  return v.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, "-").replace(/\s+/g, " ").trim().replace(/[. ]+$/, "").slice(0, 80) || "-";
}

/** Jalur di dalam ZIP (tanpa ekstensi), urut sama dengan masukan; unik tanpa membedakan huruf besar/kecil. */
export function susunJalur(daftar: FotoUnduh[]): { foto: FotoUnduh; jalur: string }[] {
  const urut = [...daftar].sort((a, b) => String(a.uploaded_at ?? "").localeCompare(String(b.uploaded_at ?? "")));
  const perSampel = new Map<string, number>();
  const dipakai = new Set<string>();
  const nomor = new Map<FotoUnduh, string>();
  for (const f of urut) {
    let dasar: string;
    if (f.umum) {
      dasar = ["Dokumentasi Umum", f.umum.kategori, `${f.petugas} - ${f.umum.keterangan}`].map(bersih).join("/");
    } else {
      const n = (perSampel.get(f.sampel_id) ?? 0) + 1;
      perSampel.set(f.sampel_id, n);
      dasar = [f.pengawas, f.petugas, f.sls].map(bersih).join("/") + "/" + bersih(`${f.nks || "tanpaNKS"}_${f.ruta || "tanpaRuta"}_${n}`);
    }
    let jalur = dasar;
    for (let i = 2; dipakai.has(jalur.toLowerCase()); i++) jalur = `${dasar} (${i})`;
    dipakai.add(jalur.toLowerCase());
    nomor.set(f, jalur);
  }
  return daftar.map((foto) => ({ foto, jalur: nomor.get(foto)! }));
}

async function ambil(url: string, sinyal: AbortSignal): Promise<Uint8Array | null> {
  for (let n = 1; n <= PERCOBAAN; n++) {
    try {
      const res = await fetch(url, { signal: sinyal });
      if (res.ok) return new Uint8Array(await res.arrayBuffer());
      if (res.status === 401 || res.status === 404) return null;
    } catch (e) {
      if (sinyal.aborted) throw e;
    }
    if (n < PERCOBAAN) await new Promise((r) => setTimeout(r, 1500 * n));
  }
  return null;
}

function simpan(isi: Uint8Array, nama: string) {
  const url = URL.createObjectURL(new Blob([isi as Uint8Array<ArrayBuffer>], { type: "application/zip" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = nama;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** Kembalikan jalur foto yang gagal diambil (juga dicatat di gagal.txt dalam ZIP-nya). */
export async function unduhSemua(daftar: FotoUnduh[], namaDasar: string, sinyal: AbortSignal, onMaju: (selesai: number) => void): Promise<string[]> {
  const semua = susunJalur(daftar).sort((a, b) => a.jalur.localeCompare(b.jalur, "id", { numeric: true })); // satu folder tidak tersebar antar ZIP
  const bagian = Math.ceil(semua.length / FOTO_PER_ZIP);
  const gagal: string[] = [];
  let selesai = 0;
  for (let b = 0; b < bagian; b++) {
    const isi: Zippable = {};
    const gagalBagian: string[] = [];
    const antrean = semua.slice(b * FOTO_PER_ZIP, (b + 1) * FOTO_PER_ZIP);
    let i = 0;
    await Promise.all(
      Array.from({ length: BERSAMAAN }, async () => {
        while (i < antrean.length) {
          const { foto, jalur } = antrean[i++];
          const data = await ambil(foto.url, sinyal);
          sinyal.throwIfAborted();
          if (data) isi[`${jalur}.${data[0] === 0x89 && data[1] === 0x50 ? "png" : "jpg"}`] = data;
          else gagalBagian.push(jalur);
          onMaju(++selesai);
        }
      }),
    );
    if (gagalBagian.length) isi["gagal.txt"] = new TextEncoder().encode(`Foto yang gagal diunduh:\r\n${gagalBagian.join("\r\n")}\r\n`);
    gagal.push(...gagalBagian);
    // level 0: JPEG/PNG sudah terkompres.
    simpan(zipSync(isi, { level: 0 }), bagian > 1 ? `${namaDasar} bagian ${b + 1} dari ${bagian}.zip` : `${namaDasar}.zip`);
  }
  return gagal;
}
