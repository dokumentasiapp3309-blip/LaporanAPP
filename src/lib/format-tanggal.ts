/** P3.3 — Format tanggal Indonesia murni (tanpa Intl/ICU, tanpa pergeseran zona waktu). */

const HARI = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];
const BULAN = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];

function uraiTanggal(s: string): { y: number; m: number; d: number; hari: string } | null {
  const mt = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s ?? ""));
  if (!mt) return null;
  const y = Number(mt[1]);
  const m = Number(mt[2]);
  const d = Number(mt[3]);
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  return { y, m, d, hari: HARI[new Date(Date.UTC(y, m - 1, d)).getUTCDay()] };
}

/** "Senin, 5 Januari 2026" | "5 – 7 Januari 2026" | "30 Januari 2026 – 2 Februari 2026"; "-" bila tak valid. */
export function formatTanggalKegiatan(mulai: string, selesai: string): string {
  const a = uraiTanggal(mulai);
  const b = uraiTanggal(selesai);
  if (!a) return "-";
  const teks = (p: NonNullable<typeof a>) => `${p.d} ${BULAN[p.m - 1]} ${p.y}`;
  if (!b || (a.y === b.y && a.m === b.m && a.d === b.d)) return `${a.hari}, ${teks(a)}`;
  if (a.y === b.y && a.m === b.m) return `${a.d} – ${b.d} ${BULAN[a.m - 1]} ${a.y}`;
  return `${teks(a)} – ${teks(b)}`;
}
