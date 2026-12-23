/**
 * FD.1 — Satu sumber field untuk SEMUA template dokumen (murni, tanpa Supabase).
 * Field petugas tetap dibuat oleh `kolom-petugas.ts`; di sini hanya didaftarkan untuk katalog & pengosongan.
 * Field baru: tambahkan di DAFTAR_FIELD dan isi di `susunFieldDokumen`.
 */
import { formatTanggalKegiatan } from "@/lib/format-tanggal";
import type { DocDataMap, DocTableSpec } from "@/lib/docgen";
import { formatRupiah, hitungKodeAnggaran, lokasiTujuan, nipAtauNik, nominalKwitansi, pangkatGolongan, terbilangRupiah, tglIndo } from "@/lib/spj";

export type GrupField = "instansi" | "pejabat" | "kegiatan" | "anggaran" | "surat_tugas" | "perjalanan" | "kwitansi" | "petugas";

/** [kunci, label, contoh isi] per grup. Dipakai juga oleh UI katalog (FD.2). */
export const DAFTAR_FIELD = {
  instansi: [
    ["nama_instansi", "Nama instansi", "BPS Kabupaten Contoh"],
    ["nama_kabupaten", "Nama kabupaten", "Contoh"],
    ["kabupaten", "Nama kabupaten (nama lama)", "Contoh"],
  ],
  pejabat: [
    ["nama_ppk", "Nama PPK", "Budi Santoso"],
    ["nip_ppk", "NIP PPK", "198001012005011001"],
    ["nama_bendahara", "Nama bendahara", "Siti Aminah"],
    ["nip_bendahara", "NIP bendahara", "198202022006042002"],
    ["nama_ketua_tim", "Nama Ketua Tim", "Andi Wijaya"],
    ["nip_ketua_tim", "NIP Ketua Tim", "198503032009011003"],
    ["nama_pejabat_ttd", "Pejabat penanda tangan Surat Tugas", "Dewi Lestari"],
  ],
  kegiatan: [
    ["nama_kegiatan", "Nama kegiatan", "Survei Contoh 2026"],
    ["kode_kegiatan", "Kode kegiatan", "SVC-01"],
    ["tahun_anggaran", "Tahun anggaran", "2026"],
    ["tgl_kegiatan", "Tanggal kegiatan", "5 – 7 Januari 2026"],
    ["lokasi_pelatihan", "Lokasi pelatihan", "Aula Kantor"],
    ["sebutan_tugas", "Sebutan tugas", "Pendataan"],
    ["dasar_surat_pengirim", "Dasar surat: pengirim", "BPS Provinsi"],
    ["dasar_surat_nomor", "Dasar surat: nomor", "B-001/2026"],
    ["dasar_surat_tanggal", "Dasar surat: tanggal", "2 Januari 2026"],
    ["dasar_surat_perihal", "Dasar surat: perihal", "Pelaksanaan survei"],
  ],
  anggaran: [
    ["program", "Program", "054.01.GG"],
    ["kegiatan_anggaran", "Kegiatan anggaran", "2910"],
    ["output", "Output", "BMA"],
    ["komponen", "Komponen", "005"],
    ["akun", "Akun", "524113"],
    ["mata_anggaran", "Mata anggaran (sama dengan akun)", "524113"],
    ["kode_anggaran", "Kode anggaran", "524113"],
  ],
  surat_tugas: [
    ["no_surat_tugas", "Nomor surat tugas", "B-010/ST/2026"],
    ["tgl_surat_tugas", "Tanggal surat tugas", "3 Januari 2026"],
  ],
  perjalanan: [
    ["no_spd", "Nomor SPD", "001/SPD/2026"],
    ["tgl_spd", "Tanggal SPD", "4 Januari 2026"],
    ["tgl_berangkat", "Tanggal berangkat", "5 Januari 2026"],
    ["tgl_kembali", "Tanggal kembali", "5 Januari 2026"],
    ["tgl_perjalanan", "Rentang perjalanan", "Senin, 5 Januari 2026"],
    ["jadwal", "Jadwal", "Senin, 5 Januari 2026"],
    ["lama_perjadin", "Lama perjalanan", "1 hari"],
    ["tempat_berangkat", "Tempat berangkat", "Kecamatan Asal"],
    ["tempat_tujuan", "Tempat tujuan", "Desa A, Kecamatan B"],
    ["lokasi_tujuan", "Lokasi tujuan", "Desa A, Kecamatan B"],
    ["kec_asal", "Kecamatan asal", "Asal"],
    ["kec_tujuan", "Kecamatan tujuan", "B"],
    ["maksud_perjadin", "Maksud perjalanan", "Survei Contoh 2026"],
    ["nama_dikunjungi", "Nama yang dikunjungi", "Kepala Desa A"],
  ],
  kwitansi: [
    ["nominal_angka", "Nominal (angka)", "150.000"],
    ["nominal_terbilang", "Nominal (terbilang)", "Seratus Lima Puluh Ribu Rupiah"],
    ["total_biaya", "Total biaya", "150.000"],
    ["untuk_pembayaran", "Untuk pembayaran", "Biaya transport lokal 1 hari dalam rangka Survei Contoh 2026"],
    ["tgl_kwitansi", "Tanggal kwitansi", "6 Januari 2026"],
  ],
  petugas: [
    ["nama", "Nama", "Rina"],
    ["nip_id", "NIP / ID", "199001012015012001"],
    ["pangkat_gol", "Pangkat (golongan)", "Penata Muda (III/a)"],
    ["pangkat_golongan", "Pangkat (golongan), nama lama", "Penata Muda (III/a)"],
    ["jabatan", "Jabatan", "Statistisi"],
    ["status_pegawai", "Status pegawai", "MITRA"],
    ["status_tugas", "Status tugas", "Pencacah"],
    ["uraian_kegiatan", "Uraian kegiatan", "Pendataan rumah tangga"],
    ["periode", "Periode tugas", "5 – 7 Januari 2026"],
    ["lokasi", "Lokasi tugas", "Desa A, Kecamatan B"],
    ["nama_pelaksana", "Nama pelaksana", "Rina"],
    ["nip_nik_pelaksana", "NIP / NIK pelaksana", "199001012015012001"],
  ],
} satisfies Record<GrupField, [string, string, string][]>;

export const KUNCI_FIELD: string[] = Object.values(DAFTAR_FIELD).flatMap((g) => g.map((f) => f[0]));

interface Orang {
  nama_lengkap: string;
  id_pegawai?: string | null;
  nik?: string | null;
  status_pegawai?: string | null;
  pangkat?: string | null;
  golongan?: string | null;
}

/** Data mentah; bagian yang tidak tersedia boleh dilewati (fieldnya menjadi ""). */
export interface KonteksDokumen {
  instansi?: { nama_instansi?: string | null; nama_kabupaten?: string | null } | null;
  kegiatan?: {
    nama_kegiatan?: string | null;
    kode_kegiatan?: string | null;
    tahun_anggaran?: number | string | null;
    tgl_mulai?: string | null;
    tgl_selesai?: string | null;
    lokasi_pelatihan?: string | null;
    sebutan_tugas?: string | null;
    dasar_surat_pengirim?: string | null;
    dasar_surat_nomor?: string | null;
    dasar_surat_tanggal?: string | null;
    dasar_surat_perihal?: string | null;
  } | null;
  anggaran?: { program?: string | null; kegiatan_anggaran?: string | null; output?: string | null; komponen?: string | null; akun?: string | null } | null;
  ppk?: Orang | null;
  bendahara?: Orang | null;
  ketuaTim?: Orang | null;
  pejabatTtd?: Orang | null;
  suratTugas?: { no_surat?: string | null; tgl_surat?: string | null } | null;
  /** Hanya untuk dokumen satu laporan perjalanan. */
  perjalanan?: {
    no_spd?: string | null;
    tgl_spd?: string | null;
    tgl_kwitansi?: string | null;
    tgl_berangkat?: string | null;
    tgl_kembali?: string | null;
    lama_hari?: number | string | null;
    total_biaya?: number | string | null;
    lokasi_spesifik?: string | null;
    nama_dikunjungi?: string | null;
    namaKecAsal?: string | null;
    namaKecTujuan?: string | null;
    namaDesaTujuan?: string | null;
    pelaksana?: Orang | null;
  } | null;
}

const s = (v: unknown) => String(v ?? "").trim();
const tgl = (v: string | null | undefined) => (v ? tglIndo(v.slice(0, 10)) : "");

/** Field tingkat dokumen (tanpa field petugas dari `kolomPetugas`). Hanya kunci yang ada datanya yang dikembalikan. */
export function susunFieldDokumen(k: KonteksDokumen): Record<string, string> {
  const { instansi: i, kegiatan: g, anggaran: a, perjalanan: p, suratTugas: st } = k;
  const out: Record<string, string> = {};
  const isi = (kunci: string, nilai: unknown) => {
    const v = s(nilai);
    if (v && v !== "-") out[kunci] = v;
  };

  isi("nama_instansi", i?.nama_instansi);
  isi("nama_kabupaten", i?.nama_kabupaten);
  isi("kabupaten", i?.nama_kabupaten);
  const pejabat = [["ppk", k.ppk], ["bendahara", k.bendahara], ["ketua_tim", k.ketuaTim]] as const;
  for (const [akhiran, o] of pejabat) {
    if (!o) continue;
    isi(`nama_${akhiran}`, o.nama_lengkap);
    isi(`nip_${akhiran}`, nipAtauNik(o));
  }
  isi("nama_pejabat_ttd", k.pejabatTtd?.nama_lengkap);

  isi("nama_kegiatan", g?.nama_kegiatan);
  isi("maksud_perjadin", p ? g?.nama_kegiatan : "");
  isi("kode_kegiatan", g?.kode_kegiatan);
  isi("tahun_anggaran", g?.tahun_anggaran);
  isi("tgl_kegiatan", g?.tgl_mulai && g.tgl_selesai ? formatTanggalKegiatan(g.tgl_mulai, g.tgl_selesai) : "");
  isi("lokasi_pelatihan", g?.lokasi_pelatihan);
  isi("sebutan_tugas", g?.sebutan_tugas);
  isi("dasar_surat_pengirim", g?.dasar_surat_pengirim);
  isi("dasar_surat_nomor", g?.dasar_surat_nomor);
  isi("dasar_surat_tanggal", tgl(g?.dasar_surat_tanggal));
  isi("dasar_surat_perihal", g?.dasar_surat_perihal);

  isi("program", a?.program);
  isi("kegiatan_anggaran", a?.kegiatan_anggaran);
  isi("output", a?.output);
  isi("komponen", a?.komponen);
  isi("akun", a?.akun);
  isi("mata_anggaran", a?.akun);
  isi("kode_anggaran", a?.akun ? hitungKodeAnggaran(a.akun) : "");

  isi("no_surat_tugas", st?.no_surat);
  isi("tgl_surat_tugas", tgl(st?.tgl_surat));

  if (p) {
    isi("no_spd", p.no_spd);
    isi("tgl_spd", tgl(p.tgl_spd));
    isi("tgl_kwitansi", tgl(p.tgl_kwitansi));
    isi("tgl_berangkat", tgl(p.tgl_berangkat));
    isi("tgl_kembali", tgl(p.tgl_kembali));
    const rentang = p.tgl_berangkat && p.tgl_kembali ? formatTanggalKegiatan(p.tgl_berangkat.slice(0, 10), p.tgl_kembali.slice(0, 10)) : "";
    isi("tgl_perjalanan", rentang);
    isi("jadwal", rentang);
    const lama = Number(p.lama_hari);
    isi("lama_perjadin", lama > 0 ? `${lama} hari` : "");
    isi("kec_asal", p.namaKecAsal);
    isi("kec_tujuan", p.namaKecTujuan);
    isi("tempat_berangkat", p.namaKecAsal ? `Kecamatan ${s(p.namaKecAsal)}` : "");
    const tujuan = lokasiTujuan(p.namaDesaTujuan ?? null, p.namaKecTujuan ?? null, p.lokasi_spesifik);
    isi("tempat_tujuan", tujuan);
    isi("lokasi_tujuan", tujuan);
    isi("nama_dikunjungi", p.nama_dikunjungi);
    const nominal = nominalKwitansi(p.total_biaya);
    if (nominal !== null) {
      isi("nominal_angka", formatRupiah(nominal));
      isi("total_biaya", formatRupiah(nominal));
      isi("nominal_terbilang", terbilangRupiah(nominal));
      const hari = lama > 0 ? ` ${lama} hari` : "";
      isi("untuk_pembayaran", `Biaya transport lokal${hari} dalam rangka ${s(g?.nama_kegiatan)}`.replace(/\s+/g, " "));
    }
    if (p.pelaksana) {
      isi("nama_pelaksana", p.pelaksana.nama_lengkap);
      isi("nip_nik_pelaksana", nipAtauNik(p.pelaksana));
      isi("pangkat_golongan", pangkatGolongan(p.pelaksana.pangkat, p.pelaksana.golongan));
    }
  }
  return out;
}

/**
 * Gabungkan untuk `renderDocFromTemplate`. Urutan menang: nilai lama route (`khusus`) > kolom petugas > field terpadu > "".
 * Field dokumen juga diteruskan ke baris tabel (tanpa ini, `{{nama_instansi}}` di dalam baris tabel menjadi kosong).
 */
export function rakitDokumen(i: {
  dasar: Record<string, string>;
  orang?: Record<string, string>;
  khusus: DocDataMap;
  tables?: DocTableSpec[];
  placeholder?: Set<string>;
}): { dataMap: DocDataMap; tables?: DocTableSpec[]; placeholder?: Set<string> } {
  const kosong = Object.fromEntries(KUNCI_FIELD.map((k) => [k, ""]));
  return {
    placeholder: i.placeholder,
    dataMap: { ...kosong, ...i.dasar, ...i.orang, ...i.khusus },
    tables: i.tables?.map((t) => ({ ...t, rows: t.rows.map((r) => ({ ...i.dasar, ...i.orang, ...i.khusus, ...r })) })),
  };
}
