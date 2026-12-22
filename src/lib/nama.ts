/** "BUDI SANTOSO, S.PD" → "Budi Santoso, S.Pd". Gelar yang sudah campuran huruf dibiarkan. Samakan dengan p8-6. */
export function namaProper(s: string): string {
  const kapital = (x: string) => x.toLowerCase().replace(/(^|[ .\-(/])([a-zà-ÿ])/g, (_, a: string, h: string) => a + h.toUpperCase());
  const [nama, ...gelar] = s.replace(/\s+/g, " ").trim().split(",");
  return [kapital(nama), ...gelar.map((g) => (/[a-z]/.test(g) && /[A-Z]/.test(g) ? g : kapital(g)))].join(",");
}
