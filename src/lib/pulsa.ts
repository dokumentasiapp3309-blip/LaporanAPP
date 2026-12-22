/** PL.1 — Aturan bukti pulsa (murni). Penerima HANYA dari penugasan_petugas. */
export const TERMIN_PULSA = ["PELATIHAN", "LAPANGAN"] as const;
export type TerminPulsa = (typeof TERMIN_PULSA)[number];
export const MAKS_FOTO_PULSA = 3;

export function pengaturanTermin(k: Record<string, unknown>, termin: TerminPulsa) {
  const a = termin === "PELATIHAN" ? "pulsa_pelatihan" : "pulsa_lapangan";
  return {
    aktif: k[a] === true,
    tugas: (k[`${a}_tugas`] as string[] | null) ?? [],
    pegawai: (k[`${a}_pegawai`] as string[] | null) ?? [],
  };
}

export const kolomDikirim = (t: TerminPulsa) => (t === "PELATIHAN" ? "pulsa_pelatihan_dikirim_at" : "pulsa_lapangan_dikirim_at");

/** Waktu pengelola menekan "Pulsa sudah dikirim"; null = petugas belum boleh unggah. */
export const dikirimPada = (k: Record<string, unknown>, t: TerminPulsa) => (k[kolomDikirim(t)] as string | null) ?? null;

/**
 * user_id yang wajib unggah. Orang dengan beberapa tugas cukup satu yang cocok.
 * Pengecualian hanya berlaku bagi orang yang punya penugasan.
 */
export function hitungWajib(
  set: { aktif: boolean; tugas: string[]; pegawai: string[] },
  penugasan: { user_id: string; status_tugas: string | null }[],
  statusPegawai: Map<string, string>,
  pengecualian: Map<string, boolean>,
): Set<string> {
  const hasil = new Set<string>();
  if (!set.aktif) return hasil;
  for (const p of penugasan) {
    const manual = pengecualian.get(p.user_id);
    if (manual === false) continue;
    const cocok = set.tugas.includes(p.status_tugas ?? "") && set.pegawai.includes(statusPegawai.get(p.user_id) ?? "");
    if (manual === true || cocok) hasil.add(p.user_id);
  }
  return hasil;
}
