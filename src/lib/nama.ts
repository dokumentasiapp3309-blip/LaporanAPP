/** "BUDI SANTOSO, S.PD" → "Budi Santoso, S.Pd". Gelar yang sudah campuran huruf dibiarkan. Samakan dengan p8-6. */
export function namaProper(s: string): string {
  const kapital = (x: string) => x.toLowerCase().replace(/(^|[ .\-(/])([a-zà-ÿ])/g, (_, a: string, h: string) => a + h.toUpperCase());
  const [nama, ...gelar] = s.replace(/\s+/g, " ").trim().split(",");
  // Angka Romawi di nama dan singkatan gelar tanpa titik tetap huruf besar.
  const tetap = (teks: string, pola: RegExp) => kapital(teks).replace(pola, (x) => x.toUpperCase());
  const rapiGelar = (g: string) => (/[a-z]/.test(g) && /[A-Z]/.test(g) ? g : tetap(g, /(?<![\w.])(SE|SH|ST|SP|SS|MM|MT|MH|MA)(?![\w.])/gi));
  return [tetap(nama, /(?<![\w.])(II|III|IV|VII|VIII|IX)(?![\w.])/gi), ...gelar.map(rapiGelar)].join(",");
}
