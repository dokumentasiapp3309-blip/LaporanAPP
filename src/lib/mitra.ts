/** Backlog 06 (MT.1) — logika murni profil mitra. Aman di client & server. */

export const PROV_DALAM = "33";
export const KAB_DALAM = "09";
export const NAMA_PROV_DALAM = "JAWA TENGAH";
export const NAMA_KAB_DALAM = "BOYOLALI";

export const PENDIDIKAN = {
  TIDAK_TAMAT_SD: "Tidak tamat SD",
  SD: "Tamat SD/Sederajat",
  SMP: "Tamat SMP/Sederajat",
  SMA: "Tamat SMA/Sederajat",
  DIPLOMA: "Tamat D1/D2/D3",
  S1: "Tamat D4/S1",
  S2: "Tamat S2",
  S3: "Tamat S3",
} as const;
export type Pendidikan = keyof typeof PENDIDIKAN;

export const STATUS_KAWIN = {
  BELUM_KAWIN: "Belum Kawin",
  KAWIN: "Kawin",
  CERAI_HIDUP: "Cerai Hidup",
  CERAI_MATI: "Cerai Mati",
} as const;
export type StatusKawin = keyof typeof STATUS_KAWIN;

export const JENIS_KELAMIN = { L: "Laki-laki", P: "Perempuan" } as const;
export type JenisKelamin = keyof typeof JENIS_KELAMIN;

export interface ProfilMitra {
  domisili_dalam: boolean | null;
  prov_kode: string | null;
  kab_kode: string | null;
  kec_kode: string | null;
  desa_kode: string | null;
  prov_nama: string | null;
  kab_nama: string | null;
  kec_nama: string | null;
  desa_nama: string | null;
  alamat_detail: string | null;
  tempat_lahir: string | null;
  tgl_lahir: string | null; // YYYY-MM-DD
  jenis_kelamin: JenisKelamin | null;
  status_kawin: StatusKawin | null;
  pendidikan: Pendidikan | null;
  pekerjaan: string | null;
  no_telp: string | null;
  email: string | null;
  posisi: string | null;
  punya_motor: boolean | null;
  bisa_motor: boolean | null;
  punya_hp_android: boolean | null;
  punya_laptop: boolean | null;
  pengalaman_capi: boolean | null;
}

export const KOLOM_PROFIL =
  "domisili_dalam, prov_kode, kab_kode, kec_kode, desa_kode, prov_nama, kab_nama, kec_nama, desa_nama, alamat_detail, tempat_lahir, tgl_lahir, jenis_kelamin, status_kawin, pendidikan, pekerjaan, no_telp, email, posisi, punya_motor, bisa_motor, punya_hp_android, punya_laptop, pengalaman_capi";

/** Disembunyikan dari Viewer. */
export const KOLOM_PRIBADI = ["alamat_detail", "tempat_lahir", "tgl_lahir", "no_telp", "email"] as const;

/** Tanggal hari ini (WIB) sebagai YYYY-MM-DD. */
export function hariIni(sekarang = new Date()): string {
  return new Date(sekarang.getTime() + 7 * 3600_000).toISOString().slice(0, 10);
}

/** true bila YYYY-MM-DD benar-benar ada di kalender. */
export function tanggalValid(t: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(t)) return false;
  const d = new Date(`${t}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === t;
}

export function hitungUmur(tglLahir: string | null, per = hariIni()): number | null {
  if (!tglLahir || !tanggalValid(tglLahir)) return null;
  const umur = Number(per.slice(0, 4)) - Number(tglLahir.slice(0, 4)) - (per.slice(5) < tglLahir.slice(5) ? 1 : 0);
  return umur >= 0 ? umur : null;
}

/** Kolom wajib yang masih kosong (label untuk ditampilkan). */
export function kolomBelumLengkap(p: Partial<ProfilMitra> | null): string[] {
  const wajib: [keyof ProfilMitra, string][] = [
    ["prov_nama", "Provinsi"],
    ["kab_nama", "Kabupaten/Kota"],
    ["kec_nama", "Kecamatan"],
    ["desa_nama", "Desa/Kelurahan"],
    ["tgl_lahir", "Tanggal lahir"],
    ["jenis_kelamin", "Jenis kelamin"],
    ["status_kawin", "Status kawin"],
    ["pendidikan", "Pendidikan"],
    ["pekerjaan", "Pekerjaan"],
    ["no_telp", "No. telepon"],
  ];
  return wajib.filter(([k]) => !p?.[k]).map(([, label]) => label);
}

const teks = (v: unknown, maks: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, maks) : "");

export type IsianProfil = Pick<
  ProfilMitra,
  "alamat_detail" | "tgl_lahir" | "jenis_kelamin" | "status_kawin" | "pendidikan" | "pekerjaan" | "no_telp"
> & {
  tempat_lahir?: string | null;
  wilayah:
    | { dalam: true; kec_kode: string; desa_kode: string }
    | { dalam: false; prov_nama: string; kab_nama: string; kec_nama: string; desa_nama: string };
};

/** Validasi isian "Profil Saya" / ubah oleh Admin. Nama wilayah dalam Boyolali diisi server dari master. */
export function validasiProfil(body: unknown): { ok: true; data: IsianProfil } | { ok: false; errors: string[] } {
  const b = (body ?? {}) as Record<string, unknown>;
  const errors: string[] = [];

  let wilayah: IsianProfil["wilayah"];
  if (b.domisili_dalam === true) {
    wilayah = { dalam: true, kec_kode: teks(b.kec_kode, 3), desa_kode: teks(b.desa_kode, 3) };
    if (!wilayah.kec_kode || !wilayah.desa_kode) errors.push("Pilih kecamatan dan desa.");
  } else {
    if (b.domisili_dalam !== false) errors.push("Pilih domisili dalam atau luar Boyolali.");
    wilayah = {
      dalam: false,
      prov_nama: teks(b.prov_nama, 60).toUpperCase(),
      kab_nama: teks(b.kab_nama, 60).toUpperCase(),
      kec_nama: teks(b.kec_nama, 60).toUpperCase(),
      desa_nama: teks(b.desa_nama, 60).toUpperCase(),
    };
    if (b.domisili_dalam === false && !(wilayah.prov_nama && wilayah.kab_nama && wilayah.kec_nama && wilayah.desa_nama))
      errors.push("Provinsi, kabupaten, kecamatan, dan desa wajib diisi.");
  }

  const tgl_lahir = teks(b.tgl_lahir, 10);
  const umur = hitungUmur(tgl_lahir);
  if (umur === null || umur < 15 || umur > 90) errors.push("Tanggal lahir tidak valid (umur 15–90 tahun).");
  const jk = teks(b.jenis_kelamin, 1);
  if (!(jk in JENIS_KELAMIN)) errors.push("Pilih jenis kelamin.");
  const kawin = teks(b.status_kawin, 20);
  if (!(kawin in STATUS_KAWIN)) errors.push("Pilih status kawin.");
  const didik = teks(b.pendidikan, 20);
  if (!(didik in PENDIDIKAN)) errors.push("Pilih pendidikan.");
  const pekerjaan = teks(b.pekerjaan, 100).toUpperCase();
  if (!pekerjaan) errors.push("Pekerjaan wajib diisi.");
  const no_telp = teks(b.no_telp, 25).replace(/[^\d+]/g, "");
  if (!/^\+?\d{8,15}$/.test(no_telp)) errors.push("No. telepon harus 8–15 angka.");

  if (errors.length) return { ok: false, errors };
  return {
    ok: true,
    data: {
      wilayah,
      alamat_detail: teks(b.alamat_detail, 200).toUpperCase() || null,
      // undefined = tidak dikirim, nilai lama dipertahankan
      tempat_lahir: b.tempat_lahir === undefined ? undefined : teks(b.tempat_lahir, 60).toUpperCase() || null,
      tgl_lahir,
      jenis_kelamin: jk as JenisKelamin,
      status_kawin: kawin as StatusKawin,
      pendidikan: didik as Pendidikan,
      pekerjaan,
      no_telp,
    },
  };
}

/* ---------- Nilai & beban tugas ---------- */

export interface SkorMitra {
  kegiatan_id: string;
  kategori: string; // PENILAIAN (sebagai Pencacah) | SUPERVISI (sebagai Pengawas)
  skor_rata_rata: number | string;
}

export interface Nilai {
  rata: number;
  jumlah_kegiatan: number;
}

export interface NilaiMitra {
  gabungan: Nilai | null;
  pencacah: Nilai | null;
  pengawas: Nilai | null;
}

/** Rata-rata per kegiatan dulu, lalu antar kegiatan (tiap kegiatan berbobot sama). */
function rataPerKegiatan(skor: SkorMitra[]): Nilai | null {
  const per = new Map<string, number[]>();
  for (const s of skor) {
    const n = Number(s.skor_rata_rata);
    if (n > 0) per.set(s.kegiatan_id, [...(per.get(s.kegiatan_id) ?? []), n]);
  }
  if (!per.size) return null;
  const rata = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
  return { rata: Math.round(rata([...per.values()].map(rata)) * 100) / 100, jumlah_kegiatan: per.size };
}

export function hitungNilaiMitra(skor: SkorMitra[]): NilaiMitra {
  return {
    gabungan: rataPerKegiatan(skor),
    pencacah: rataPerKegiatan(skor.filter((s) => s.kategori === "PENILAIAN")),
    pengawas: rataPerKegiatan(skor.filter((s) => s.kategori === "SUPERVISI")),
  };
}

export interface RiwayatTahun<T> {
  tahun: number;
  /** true bila tercatat sebagai mitra diterima pada tahun itu (mitra_tahun). */
  terdaftar: boolean;
  kegiatan: T[];
}

/** Gabungan tahun terdaftar dan tahun kegiatan, terbaru dulu. Urutan kegiatan dipertahankan. */
export function susunRiwayatTahun<T extends { tahun_anggaran: number }>(tahunDaftar: number[], kegiatan: T[]): RiwayatTahun<T>[] {
  return [...new Set([...tahunDaftar, ...kegiatan.map((k) => k.tahun_anggaran)])]
    .sort((a, b) => b - a)
    .map((tahun) => ({
      tahun,
      terdaftar: tahunDaftar.includes(tahun),
      kegiatan: kegiatan.filter((k) => k.tahun_anggaran === tahun),
    }));
}
