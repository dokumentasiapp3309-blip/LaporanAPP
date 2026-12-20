/**
 * P5.1b — Pembantu murni (tanpa dependensi; aman di client & server) untuk tampilan mobile Petugas:
 * persen pribadi, pencarian, dan pengelompokan sampel Kecamatan -> Desa.
 */

export interface ItemMobile {
  sampel_id: string;
  jenis_sampel: string;
  status_sampel: string;
  menggantikan_sampel_id: string | null;
  nama_responden: string;
  alamat: string | null;
  nks: string | null;
  no_urut_ruta: string | null;
  nama_kec: string;
  nama_desa: string;
}

export interface KelompokDesa<T> {
  kunci: string;
  nama_desa: string;
  items: T[];
  /** Sampel UTAMA (selain TIDAK_DIGUNAKAN) di desa ini. */
  jumlah_utama: number;
  /** UTAMA yang sudah BERHASIL / NON_RESPON / DIGANTI. */
  selesai: number;
  /** UTAMA yang masih BELUM. */
  belum: number;
}

export interface KelompokKec<T> {
  nama_kec: string;
  desa: KelompokDesa<T>[];
}

/** 0..100; penyebut 0 -> 0. */
export function persenDitangani(ditangani: number, utama: number): number {
  if (!(utama > 0)) return 0;
  return Math.max(0, Math.min(100, Math.round((ditangani / utama) * 100)));
}

export function cocokCari(i: ItemMobile, q: string): boolean {
  const kata = q.trim().toLowerCase();
  if (!kata) return true;
  const gudang = `${i.nama_responden ?? ""} ${i.alamat ?? ""} ${i.nks ?? ""} ${i.no_urut_ruta ?? ""} ${i.nama_desa ?? ""} ${i.nama_kec ?? ""}`.toLowerCase();
  return kata.split(/\s+/).every((k) => gudang.includes(k));
}

/** Cadangan yang belum dipakai disembunyikan kecuali diminta; utama & cadangan yang sudah dipakai selalu tampil. */
export function tampilkanItem(i: Pick<ItemMobile, "jenis_sampel" | "status_sampel" | "menggantikan_sampel_id">, tampilCadangan: boolean): boolean {
  if (i.jenis_sampel !== "CADANGAN") return true;
  return tampilCadangan || i.menggantikan_sampel_id !== null || i.status_sampel !== "BELUM";
}

const SELESAI = new Set(["BERHASIL", "NON_RESPON", "DIGANTI"]);

export function kelompokkanSampel<T extends ItemMobile>(items: T[], opsi: { q?: string; tampilCadangan?: boolean }): KelompokKec<T>[] {
  const q = opsi.q ?? "";
  const peta = new Map<string, Map<string, KelompokDesa<T>>>();
  for (const i of items) {
    if (!tampilkanItem(i, !!opsi.tampilCadangan) || !cocokCari(i, q)) continue;
    const kec = (i.nama_kec ?? "").trim() || "Tanpa kecamatan";
    const desa = (i.nama_desa ?? "").trim() || "Tanpa desa";
    let dalam = peta.get(kec);
    if (!dalam) peta.set(kec, (dalam = new Map()));
    let g = dalam.get(desa);
    if (!g) dalam.set(desa, (g = { kunci: `${kec}||${desa}`, nama_desa: desa, items: [], jumlah_utama: 0, selesai: 0, belum: 0 }));
    g.items.push(i);
    if (i.jenis_sampel === "UTAMA" && i.status_sampel !== "TIDAK_DIGUNAKAN") {
      g.jumlah_utama++;
      if (SELESAI.has(i.status_sampel)) g.selesai++;
      else if (i.status_sampel === "BELUM") g.belum++;
    }
  }
  const urut = (a: string, b: string) => a.localeCompare(b, "id");
  return [...peta.entries()]
    .sort((a, b) => urut(a[0], b[0]))
    .map(([nama_kec, dalam]) => ({ nama_kec, desa: [...dalam.values()].sort((a, b) => urut(a.nama_desa, b.nama_desa)) }));
}
