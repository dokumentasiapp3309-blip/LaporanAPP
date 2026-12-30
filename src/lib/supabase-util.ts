import "server-only";

/**
 * P3.3 — Pembantu kecil untuk route/server code. Hanya server (jangan di-import dari Client Component).
 */

const HALAMAN = 1000; // batas baris bawaan PostgREST per permintaan
const MAKS_BARIS = 20000;

type HasilQuery = { data: unknown[] | null; error: { message: string } | null };

/**
 * Membaca SEMUA baris dengan paging `.range()` (PostgREST memotong di 1000 baris).
 * `buat(dari, sampai)` harus mengembalikan query yang sudah ber-`.order(...)` agar paging stabil.
 */
export async function ambilSemua<T>(buat: (dari: number, sampai: number) => PromiseLike<HasilQuery>): Promise<T[]> {
  const semua: T[] = [];
  for (let dari = 0; ; dari += HALAMAN) {
    const { data, error } = await buat(dari, dari + HALAMAN - 1);
    if (error) throw new Error(error.message);
    const baris = (data ?? []) as T[];
    semua.push(...baris);
    // Lebih baik gagal daripada menghitung dari data yang terpotong.
    if (semua.length > MAKS_BARIS) throw new Error(`[ambilSemua] data melebihi ${MAKS_BARIS} baris.`);
    if (baris.length < HALAMAN) break;
  }
  return semua;
}

/** Pecah array menjadi potongan berukuran `n`. */
export function potong<T>(arr: T[], n: number): T[][] {
  const hasil: T[][] = [];
  for (let i = 0; i < arr.length; i += n) hasil.push(arr.slice(i, i + n));
  return hasil;
}

/** ID pengguna dari objek sesi (SessionUser). Toleran terhadap nama properti `userId` / `user_id`. */
export function idPengguna(sesi: unknown): string | null {
  const s = (sesi ?? {}) as Record<string, unknown>;
  const v = s.userId ?? s.user_id;
  return typeof v === "string" && v ? v : null;
}
