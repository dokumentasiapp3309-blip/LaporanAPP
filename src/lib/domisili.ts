// Domisili singkat mitra dan penanda nama kembar untuk layar Alokasi.
export interface ProfilDomisili {
  domisili_dalam: boolean | null;
  kab_nama: string | null;
  kec_nama: string | null;
  desa_nama: string | null;
}

const rapi = (s: string | null | undefined) => (s ?? "").trim().toLowerCase().replace(/\b\p{L}/gu, (c) => c.toUpperCase());

/** "Ds. X, Kec. Y" (+ kabupaten bila di luar Boyolali). Hanya wilayah; alamat detail tidak dipakai. */
export function teksDomisili(p: ProfilDomisili | undefined): string {
  const bagian = [
    p?.desa_nama ? `Ds. ${rapi(p.desa_nama)}` : "",
    p?.kec_nama ? `Kec. ${rapi(p.kec_nama)}` : "",
    p?.domisili_dalam === false ? rapi(p.kab_nama) : "",
  ].filter(Boolean);
  return bagian.join(", ") || "domisili belum diisi";
}

const kunciNama = (n: string) => n.trim().replace(/\s+/g, " ").toLowerCase();

/** user_id yang namanya dipakai lebih dari satu orang. */
export function namaKembar(users: { user_id: string; nama_lengkap: string }[]): Set<string> {
  const jumlah = new Map<string, number>();
  for (const u of users) jumlah.set(kunciNama(u.nama_lengkap), (jumlah.get(kunciNama(u.nama_lengkap)) ?? 0) + 1);
  return new Set(users.filter((u) => (jumlah.get(kunciNama(u.nama_lengkap)) ?? 0) > 1).map((u) => u.user_id));
}
