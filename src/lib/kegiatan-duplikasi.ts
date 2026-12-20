/**
 * P3.4 — Fungsi MURNI (tanpa DB, aman di client & server) untuk Duplikasi Kegiatan.
 */

/** Peran (label dari hitungHakKegiatan.peranSaya) yang boleh menduplikasi kegiatan; sumber boleh ARSIP. */
export function bolehDuplikasi(peranSaya: string[]): boolean {
  return peranSaya.some((p) => p === "Admin" || p === "Ketua Tim" || p === "Pembuat" || p === "Operator");
}

/** Nomor urut berikutnya dari daftar kode berawalan `awal` (mis. "LP-2026-" -> 3 bila ada LP-2026-001..002). */
export function nomorBerikutKode(kodeAda: string[], awal: string): number {
  let maks = 0;
  for (const k of kodeAda) {
    if (!k.startsWith(awal)) continue;
    const n = parseInt(k.slice(awal.length), 10);
    if (Number.isInteger(n) && n > maks) maks = n;
  }
  return maks + 1;
}

export function formatKode(awal: string, nomor: number): string {
  return `${awal}${String(nomor).padStart(3, "0")}`;
}

const MS_HARI = 86_400_000;

function ms(tgl: string): number {
  return Date.parse(String(tgl).slice(0, 10) + "T00:00:00Z");
}

/** Selisih hari kalender `a - b` (keduanya YYYY-MM-DD). NaN bila tanggal tidak valid. */
export function selisihHari(a: string, b: string): number {
  return Math.round((ms(a) - ms(b)) / MS_HARI);
}

/** Geser tanggal YYYY-MM-DD sebanyak `hari` hari (bisa negatif). null/kosong/tidak valid -> null. */
export function geserTanggal(tgl: unknown, hari: number): string | null {
  const s = String(tgl ?? "").slice(0, 10);
  const t = ms(s);
  if (!s || Number.isNaN(t) || !Number.isFinite(hari)) return null;
  const d = new Date(t + hari * MS_HARI);
  return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
}
