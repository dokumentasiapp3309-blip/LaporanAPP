/** Tanggal hari ini di WIB (UTC+7) sebagai YYYY-MM-DD. Aman dipakai di server maupun client. */
export function hariIniWIB(sekarang: number = Date.now()): string {
  return new Date(sekarang + 7 * 3600_000).toISOString().slice(0, 10);
}
