// C1 — Draf form laporan perjadin & riwayat uraian kegiatan, hanya di perangkat (localStorage), dipisah per pengguna.
const DRAF = "pandu:draf:";
const RIWAYAT = "pandu:riwayat:uraian:";
const UMUR_MS = 7 * 24 * 60 * 60 * 1000;
const MAKS_RIWAYAT = 100;
export const MIN_HURUF_SARAN = 3;
const MAKS_SARAN = 5;

// Penyimpanan bisa tidak tersedia atau penuh; form harus tetap jalan.
function baca<T>(kunci: string): T | null {
  try {
    const s = localStorage.getItem(kunci);
    return s ? (JSON.parse(s) as T) : null;
  } catch {
    return null;
  }
}
function tulis(kunci: string, nilai: unknown) {
  try {
    localStorage.setItem(kunci, JSON.stringify(nilai));
  } catch {}
}

export const kunciDraf = (uid: string, kegiatanId: string, perjadinId: string | null) => `${DRAF}${uid}:${kegiatanId}:${perjadinId ?? "baru"}`;

export function hapusDraf(kunci: string) {
  try {
    localStorage.removeItem(kunci);
  } catch {}
}

export function bacaDraf<T>(kunci: string): T | null {
  const d = baca<{ waktu: number; isi: T }>(kunci);
  if (!d) return null;
  if (Date.now() - d.waktu > UMUR_MS) {
    hapusDraf(kunci);
    return null;
  }
  return d.isi;
}

export const simpanDraf = (kunci: string, isi: unknown) => tulis(kunci, { waktu: Date.now(), isi });

/** Dipanggil saat logout. Riwayat uraian sengaja dipertahankan. */
export function hapusSemuaDraf() {
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith(DRAF)) localStorage.removeItem(k);
  } catch {}
}

const rapi = (s: string) => s.replace(/\s+/g, " ").trim();

export const bacaRiwayat = (uid: string): string[] => baca<string[]>(RIWAYAT + uid) ?? [];

export function catatRiwayat(uid: string, daftar: string[]) {
  const hasil = new Map<string, string>();
  for (const t of [...daftar, ...bacaRiwayat(uid)].map(rapi)) if (t && !hasil.has(t.toLowerCase())) hasil.set(t.toLowerCase(), t);
  tulis(RIWAYAT + uid, [...hasil.values()].slice(0, MAKS_RIWAYAT));
}

export function hapusRiwayat(uid: string, teks: string) {
  tulis(RIWAYAT + uid, bacaRiwayat(uid).filter((t) => t !== teks));
}

/** Cocok di awal kata; yang cocok di awal kalimat didahulukan, lalu yang terbaru. */
export function cariSaran(daftar: string[], ketikan: string): string[] {
  const q = rapi(ketikan).toLowerCase();
  if (q.length < MIN_HURUF_SARAN) return [];
  const cocok = daftar.filter((t) => t.toLowerCase() !== q && ` ${t.toLowerCase()}`.includes(` ${q}`));
  const diAwal = (t: string) => (t.toLowerCase().startsWith(q) ? 0 : 1);
  return cocok.sort((a, b) => diAwal(a) - diAwal(b)).slice(0, MAKS_SARAN);
}
