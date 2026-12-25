/**
 * FD.2 — Katalog field per kode template (murni, aman diimpor klien). Dipakai UI katalog dan (nanti) Periksa template.
 * "bebas" = di mana saja; "tabel" = hanya di baris tabel.
 */
import { DAFTAR_FIELD, type GrupField } from "@/lib/field-dokumen";

export const KODE_DOKUMEN = [
  "ST_INDIVIDU", "ST_LAMPIRAN", "DAFTAR_HADIR", "LAP_PERJADIN", "PERNYATAAN_KENDARAAN",
  "SPD_DEPAN", "SPD_BELAKANG", "KWITANSI", "DP_RIIL", "REKAP_TRANSLOK",
] as const;
export type KodeDokumen = (typeof KODE_DOKUMEN)[number];
export type Posisi = "bebas" | "tabel";
export type Berlaku = Partial<Record<KodeDokumen, Posisi>>;
export type GrupKatalog = GrupField | "khusus";

export const NAMA_GRUP: Record<GrupKatalog, string> = {
  instansi: "Instansi",
  pejabat: "Pejabat",
  kegiatan: "Kegiatan",
  anggaran: "Anggaran",
  surat_tugas: "Surat tugas",
  perjalanan: "Perjalanan",
  kwitansi: "Kwitansi",
  petugas: "Petugas",
  khusus: "Khusus template",
};

export interface ItemKatalog {
  kunci: string;
  label: string;
  contoh: string;
  grup: GrupKatalog;
  berlaku: Berlaku;
}

const SPJ: KodeDokumen[] = ["LAP_PERJADIN", "PERNYATAAN_KENDARAAN", "SPD_DEPAN", "SPD_BELAKANG", "KWITANSI", "DP_RIIL"];
const ST: KodeDokumen[] = ["ST_INDIVIDU", "ST_LAMPIRAN"];
const di = (kode: readonly KodeDokumen[], posisi: Posisi = "bebas"): Berlaku => Object.fromEntries(kode.map((k) => [k, posisi]));

function berlakuField(grup: GrupField, kunci: string): Berlaku {
  if (grup === "surat_tugas") return di([...ST, ...SPJ]);
  if (grup === "perjalanan") return kunci === "tgl_berangkat" ? { ...di(SPJ), REKAP_TRANSLOK: "tabel" } : di(SPJ);
  if (grup === "kwitansi") return kunci === "total_biaya" ? di([...SPJ, "REKAP_TRANSLOK"]) : di(SPJ);
  if (grup === "petugas") {
    if (["nama_pelaksana", "nip_nik_pelaksana", "pangkat_golongan"].includes(kunci)) return di(SPJ);
    const hasil: Berlaku = { ...di(["ST_INDIVIDU", ...SPJ]), ...di(["ST_LAMPIRAN", "DAFTAR_HADIR", "REKAP_TRANSLOK"], "tabel") };
    // Lampiran juga mengisi nilai gabungan tiga field ini di badan surat.
    if (["status_tugas", "uraian_kegiatan", "periode"].includes(kunci)) hasil.ST_LAMPIRAN = "bebas";
    return hasil;
  }
  return di(KODE_DOKUMEN);
}

/** Placeholder milik template tertentu saja (dibuat route/pembangunnya, bukan field terpadu). */
const KHUSUS: [string, string, string, Berlaku][] = [
  ["no", "Nomor urut baris", "1", di(["ST_INDIVIDU", "ST_LAMPIRAN", "DAFTAR_HADIR", "LAP_PERJADIN", "REKAP_TRANSLOK"], "tabel")],
  ["jenis_petugas", "Jenis petugas", "Mitra", di(["ST_LAMPIRAN"])],
  ["gelombang", "Gelombang sesi", "1", di(["DAFTAR_HADIR"])],
  ["kelas", "Kelas sesi", "A", di(["DAFTAR_HADIR"])],
  ["ttd_kiri", "Kolom tanda tangan kiri", "1.", di(["DAFTAR_HADIR"], "tabel")],
  ["ttd_kanan", "Kolom tanda tangan kanan", "2.", di(["DAFTAR_HADIR"], "tabel")],
  ["judul_kegiatan", "Judul kegiatan", "Survei Contoh 2026", di(["LAP_PERJADIN"])],
  ["jam", "Jam butir kegiatan", "08.00 - 10.00", di(["LAP_PERJADIN"], "tabel")],
  ["uraian", "Uraian butir kegiatan", "Wawancara responden", di(["LAP_PERJADIN"], "tabel")],
  ...[1, 2, 3, 4, 5].map((n): [string, string, string, Berlaku] => [`foto_${n}`, `Foto ${n}`, "(gambar)", di(["LAP_PERJADIN"])]),
  ["nik_nip", "NIK / NIP", "199001012015012001", di(["REKAP_TRANSLOK"], "tabel")],
  ["asal_tujuan", "Asal - tujuan", "Asal - B", di(["REKAP_TRANSLOK"], "tabel")],
  ["lama", "Lama (hari)", "1", di(["REKAP_TRANSLOK"], "tabel")],
  ["biaya", "Biaya per baris", "150.000", di(["REKAP_TRANSLOK"], "tabel")],
  ["nama_pembuat_daftar", "Nama pembuat daftar", "Andi Wijaya", di(["REKAP_TRANSLOK"])],
  ["nip_pembuat_daftar", "NIP pembuat daftar", "198503032009011003", di(["REKAP_TRANSLOK"])],
];

export const KATALOG_FIELD: ItemKatalog[] = [
  ...(Object.keys(DAFTAR_FIELD) as GrupField[]).flatMap((grup) =>
    DAFTAR_FIELD[grup].map(([kunci, label, contoh]) => ({ kunci, label, contoh, grup, berlaku: berlakuField(grup, kunci) })),
  ),
  ...KHUSUS.map(([kunci, label, contoh, berlaku]): ItemKatalog => ({ kunci, label, contoh, grup: "khusus", berlaku })),
];
