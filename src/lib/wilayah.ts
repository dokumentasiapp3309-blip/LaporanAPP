/* Aturan global dropdown kecamatan/desa: label "(kode) nama", urut berdasarkan kode. */
export const labelWilayah = (kode: string, nama: string) => `(${kode}) ${nama}`;

export function urutKode<T>(daftar: readonly T[], kode: (x: T) => string): T[] {
  return [...daftar].sort((a, b) => kode(a).localeCompare(kode(b), "id", { numeric: true }));
}
