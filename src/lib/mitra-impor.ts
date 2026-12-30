import { namaProper } from "@/lib/nama";
import "server-only";
import * as XLSX from "xlsx";
import {
  JENIS_KELAMIN, KAB_DALAM, PENDIDIKAN, PROV_DALAM, STATUS_KAWIN, hitungUmur, tanggalValid,
  type JenisKelamin, type Pendidikan, type ProfilMitra, type StatusKawin,
} from "@/lib/mitra";

/** Backlog 06 (MT.2b) — pengurai Excel mitra + template. Tidak menyentuh database. */

export const IMPOR_MAKS_BYTES = 4 * 1024 * 1024;
const MAKS_BARIS = 20000;
const BARIS_TEMPLATE = 5000; // baris berformat Teks; lebih banyak membuat file terlalu berat

/** null = sel kosong / kolom tidak ada (tidak boleh menimpa data lama). */
export type BarisMitra = ProfilMitra & { baris: number; id_pegawai: string; nama_lengkap: string };

export interface HasilImporMitra {
  baris: BarisMitra[];
  /** baris 0 = galat tingkat file (file ditolak). id_pegawai/nama dipakai agar baris galat tidak dianggap "tak ada di file". */
  galat: { baris: number; pesan: string; id_pegawai?: string; nama?: string }[];
  idDilewati: string[];
  dilewati: number; // Status Seleksi bukan "Diterima"
}

/** [judul di template, contoh, alias judul lain]. Urutan = urutan kolom template. */
const KOLOM = {
  id: ["SOBAT ID", "330900000001", ["ID Sobat", "ID SobatKu"]],
  nama: ["Nama Lengkap", "CONTOH NAMA", ["Nama"]],
  status: ["Status Seleksi", "Diterima", []],
  prov: ["Alamat Provinsi", "(33) JAWA TENGAH", []],
  kab: ["Alamat Kab/Kota", "(09) BOYOLALI", []],
  kec: ["Alamat Kecamatan", "(060) MOJOSONGO", []],
  desa: ["Alamat Desa/Kel", "(008) BUTUH", []],
  domisili: ["", "", ["Alamat Domisili", "Domisili"]], // bentuk satu kolom; tidak ada di template
  alamat: ["Alamat Detail", "Dk. Contoh RT 01/02", ["Alamat"]],
  tempat: ["", "", ["Tempat Lahir"]],
  tgl: ["", "", ["Tanggal Lahir", "Tgl Lahir"]],
  ttl: ["Tempat, Tanggal Lahir", "BOYOLALI, 17 Agustus 1995", ["TTL"]],
  jk: ["Jenis Kelamin", "Pr", ["JK"]],
  kawin: ["Status Kawin", "(2) Kawin", ["Status Perkawinan"]],
  pendidikan: ["Pendidikan", "Tamat D4/S1", ["Pendidikan Terakhir"]],
  pekerjaan: ["Pekerjaan", "Wiraswasta", []],
  telp: ["No Telp", "081200000000", ["No Telepon", "Nomor Telepon", "No HP", "Nomor HP"]],
  email: ["Email", "contoh@example.com", []],
  posisi: ["Posisi", "Mitra Pendataan", ["Posisi Daftar"]],
  punya_motor: ["Punya Kendaraan Bermotor", "Ya", ["Punya Motor"]],
  bisa_motor: ["Bisa Mengendarai Motor", "Ya", ["Bisa Motor", "Bisa Mengendarai Sepeda Motor"]],
  punya_hp_android: ["Memiliki HP Android", "Ya", ["HP Android", "Punya HP Android"]],
  punya_laptop: ["Memiliki Laptop", "Tidak", ["Laptop", "Punya Laptop"]],
  pengalaman_capi: ["Berpengalaman CAPI", "Tidak", ["Pengalaman CAPI"]],
} as const satisfies Record<string, readonly [string, string, readonly string[]]>;

type Kunci = keyof typeof KOLOM;
const WAJIB: Kunci[] = ["id", "nama", "status"];
const rapi = (v: string) => v.toLowerCase().replace(/[^a-z0-9]/g, "");

export function templateMitra(): Buffer {
  const kolom = Object.values(KOLOM).filter((k) => k[0]);
  const data = XLSX.utils.aoa_to_sheet([kolom.map((k) => k[0])]);
  // Format Teks agar SOBAT ID, tanggal, dan no. telp tidak diubah Excel.
  for (let r = 1; r <= BARIS_TEMPLATE; r++) kolom.forEach((_, c) => (data[XLSX.utils.encode_cell({ r, c })] = { t: "s", v: "", z: "@" }));
  data["!ref"] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: BARIS_TEMPLATE, c: kolom.length - 1 } });
  data["!cols"] = kolom.map((k) => ({ wch: Math.max(16, k[0].length + 2) }));
  const petunjuk = XLSX.utils.aoa_to_sheet([
    ['Isi sheet "Data" mulai baris 2. Jangan ubah judul kolom. SOBAT ID harus 12 digit (format Teks).'],
    ['Wajib: SOBAT ID, Nama Lengkap, Status Seleksi. Hanya "Diterima" yang diimpor. Sel kosong tidak menimpa data lama.'],
    [],
    ["Kolom", "Contoh"],
    ...kolom.map((k) => [k[0], k[1]]),
  ]);
  petunjuk["!cols"] = [{ wch: 28 }, { wch: 70 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, data, "Data");
  XLSX.utils.book_append_sheet(wb, petunjuk, "Petunjuk");
  return XLSX.write(wb, { bookType: "xlsx", type: "buffer" }) as Buffer;
}

const BULAN = ["januari", "februari", "maret", "april", "mei", "juni", "juli", "agustus", "september", "oktober", "november", "desember"];

/** Menerima tanggal serial Excel, YYYY-MM-DD, DD-MM-YYYY, DD/MM/YYYY, atau "17 Agustus 1995". */
function uraiTanggal(v: unknown): string | null {
  let t: string;
  if (typeof v === "number") {
    t = new Date(Date.UTC(1899, 11, 30) + Math.floor(v) * 86400_000).toJSON()?.slice(0, 10) ?? "";
  } else {
    const s = String(v).replace(/\(.*?\)/g, "").trim();
    let m: RegExpMatchArray | null;
    const jadi = (y: string, b: number | string, h: string) => `${y}-${String(b).padStart(2, "0")}-${h.padStart(2, "0")}`;
    if ((m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) t = jadi(m[1], m[2], m[3]);
    else if ((m = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/))) t = jadi(m[3], m[2], m[1]);
    else if ((m = s.match(/^(\d{1,2})\s+([a-z]+)\s+(\d{4})$/i))) t = jadi(m[3], BULAN.indexOf(m[2].toLowerCase()) + 1, m[1]);
    else return null;
  }
  const umur = tanggalValid(t) ? hitungUmur(t) : null;
  return umur !== null && umur >= 15 && umur <= 90 ? t : null;
}

type Domisili = Pick<ProfilMitra, "domisili_dalam" | "prov_kode" | "kab_kode" | "kec_kode" | "desa_kode" | "prov_nama" | "kab_nama" | "kec_nama" | "desa_nama">;

/** "(33) JAWA TENGAH, (09) BOYOLALI, (060) MOJOSONGO, (008) BUTUH". Luar Boyolali: nama saja, tanpa kode. */
function uraiDomisili(s: string): Domisili | null {
  const m = s.match(/^\((\d{2})\)([^,]+),\s*\((\d{2})\)([^,]+),\s*\((\d{3})\)([^,]+),\s*\((\d{3})\)([^,]+)$/);
  if (!m) return null;
  const dalam = m[1] === PROV_DALAM && m[3] === KAB_DALAM;
  const nama = (x: string) => x.replace(/\s+/g, " ").trim().toUpperCase();
  return {
    domisili_dalam: dalam,
    prov_kode: dalam ? m[1] : null, kab_kode: dalam ? m[3] : null, kec_kode: dalam ? m[5] : null, desa_kode: dalam ? m[7] : null,
    prov_nama: nama(m[2]), kab_nama: nama(m[4]), kec_nama: nama(m[6]), desa_nama: nama(m[8]),
  };
}
const DOMISILI_KOSONG: Domisili = {
  domisili_dalam: null, prov_kode: null, kab_kode: null, kec_kode: null, desa_kode: null,
  prov_nama: null, kab_nama: null, kec_nama: null, desa_nama: null,
};

/** Cocokkan teks dengan kode atau label pilihan (abaikan awalan "(1)", spasi, tanda baca). */
function pilih<K extends string>(s: string, label: Record<K, string>, alias: Record<string, K>): K | null {
  const x = rapi(s.replace(/^\(\d+\)/, ""));
  const cocok = (Object.keys(label) as K[]).find((k) => rapi(k) === x || rapi(label[k]) === x);
  return cocok ?? alias[x] ?? null;
}
const ALIAS_JK: Record<string, JenisKelamin> = { laki: "L", lakilaki: "L", lk: "L", pr: "P", wanita: "P", pria: "L" };
const ALIAS_KAWIN: Record<string, StatusKawin> = { belummenikah: "BELUM_KAWIN", menikah: "KAWIN", sudahkawin: "KAWIN" };
function uraiPendidikan(s: string): Pendidikan | null {
  const tepat = pilih<Pendidikan>(s, PENDIDIKAN, {});
  if (tepat) return tepat;
  const x = rapi(s);
  if (/tidaktamatsd|belumtamatsd/.test(x)) return "TIDAK_TAMAT_SD";
  if (/s3|doktor/.test(x)) return "S3";
  if (/s2|magister/.test(x)) return "S2";
  if (/s1|d4|divsarjana|sarjana/.test(x)) return "S1";
  if (/d1|d2|d3|diploma/.test(x)) return "DIPLOMA";
  if (/sma|smk|slta|aliyah/.test(x)) return "SMA";
  if (/smp|sltp|tsanawiyah/.test(x)) return "SMP";
  return /sd|ibtidaiyah/.test(x) ? "SD" : null;
}

export function uraiImporMitra(file: ArrayBuffer | Uint8Array): HasilImporMitra {
  const hasil: HasilImporMitra = { baris: [], galat: [], idDilewati: [], dilewati: 0 };
  const tolak = (pesan: string) => ({ ...hasil, galat: [{ baris: 0, pesan }] });

  if (!file.byteLength) return tolak("File kosong.");
  if (file.byteLength > IMPOR_MAKS_BYTES) return tolak("Ukuran file melebihi 4 MB.");
  let wb: XLSX.WorkBook;
  try {
    wb = XLSX.read(new Uint8Array(file), { type: "array" });
  } catch {
    return tolak("File tidak dapat dibaca. Gunakan file .xlsx.");
  }
  const ws = wb.Sheets[wb.SheetNames.find((n) => n.trim().toLowerCase() === "data") ?? wb.SheetNames[0]];
  if (!ws?.["!ref"]) return tolak("Sheet kosong.");
  const rentang = XLSX.utils.decode_range(ws["!ref"]);
  if (rentang.e.r - rentang.s.r > MAKS_BARIS) return tolak(`Jumlah baris melebihi ${MAKS_BARIS}.`);

  const sel = (r: number, c: number): XLSX.CellObject | undefined => ws[XLSX.utils.encode_cell({ r, c })];
  const idx: Partial<Record<Kunci, number>> = {};
  for (let c = rentang.s.c; c <= rentang.e.c; c++) {
    const judul = rapi(String(sel(rentang.s.r, c)?.v ?? ""));
    if (!judul) continue;
    const k = (Object.keys(KOLOM) as Kunci[]).find((k) => [KOLOM[k][0], ...KOLOM[k][2]].some((a) => rapi(a) === judul));
    if (k) idx[k] ??= c;
  }
  const hilang = WAJIB.filter((k) => idx[k] === undefined).map((k) => KOLOM[k][0]);
  if (hilang.length) return tolak(`Judul kolom wajib tidak ditemukan: ${hilang.join(", ")}.`);

  const terlihat = new Map<string, number>();
  for (let r = rentang.s.r + 1; r <= rentang.e.r; r++) {
    const no = r + 1;
    const ambil = (k: Kunci) => (idx[k] === undefined ? undefined : sel(r, idx[k]));
    const teks = (k: Kunci) => String(ambil(k)?.v ?? "").replace(/\s+/g, " ").trim();
    if (!(Object.keys(idx) as Kunci[]).some((k) => teks(k))) continue;
    if (rapi(teks("status")) !== "diterima") {
      hasil.dilewati++;
      if (teks("id")) hasil.idDilewati.push(teks("id"));
      continue;
    }

    const salah: string[] = [];
    const id = teks("id");
    const selId = ambil("id");
    // Sel angka yang tampil ilmiah (3,3E+11) ditolak: digitnya tidak bisa dipercaya.
    if ((selId?.t === "n" && /e\+/i.test(selId.w ?? "")) || !/^\d{12}$/.test(id))
      salah.push("SOBAT ID harus 12 digit berformat Teks");
    const nama = teks("nama");
    if (!nama) salah.push("Nama Lengkap kosong");

    const isi = <T,>(k: Kunci, urai: (s: string) => T | null): T | null => {
      const s = teks(k);
      if (!s || s === "-") return null;
      const v = urai(s);
      if (v === null) salah.push(`${KOLOM[k][0]} tidak dikenali ("${s}")`);
      return v;
    };
    const bebas = (k: Kunci, maks: number) => {
      const s = teks(k);
      return s && s !== "-" ? s.slice(0, maks) : null;
    };
    const yaTidak = (s: string) => (/^(ya|y|true|1|ada|punya|bisa|pernah)$/i.test(s) ? true : /^(tidak|t|n|false|0)$/i.test(s) ? false : null);

    let tempat = bebas("tempat", 60);
    let tglMentah: unknown = ambil("tgl")?.v;
    const ttl = teks("ttl");
    if (ttl && !tglMentah) {
      const koma = ttl.indexOf(",");
      tempat ??= koma > 0 ? ttl.slice(0, koma).trim().slice(0, 60) : null;
      tglMentah = ttl.slice(koma + 1);
    }
    let tgl: string | null = null;
    if (tglMentah !== undefined && String(tglMentah).trim() !== "" && String(tglMentah).trim() !== "-") {
      tgl = uraiTanggal(tglMentah);
      if (!tgl) salah.push(`Tanggal lahir tidak valid ("${String(tglMentah).trim()}")`);
    }

    let telp = bebas("telp", 25)?.replace(/[^\d+]/g, "") || null;
    if (telp?.startsWith("8")) telp = `0${telp}`; // nol depan hilang bila sel berupa angka
    if (telp && !/^\+?\d{8,15}$/.test(telp)) salah.push("No Telp harus 8–15 angka");

    // File asli memakai 4 kolom wilayah; digabung agar memakai pengurai yang sama.
    const wilayah = (["prov", "kab", "kec", "desa"] as const).map((k) => teks(k).replace(/,/g, " "));
    const gabung = wilayah.some((w) => w && w !== "-") ? wilayah.join(", ") : teks("domisili");
    const domisili = (gabung && gabung !== "-" ? uraiDomisili(gabung) : null) ?? DOMISILI_KOSONG;
    if (gabung && gabung !== "-" && domisili === DOMISILI_KOSONG) salah.push(`Alamat wilayah tidak dikenali ("${gabung}")`);
    const row: BarisMitra = {
      baris: no,
      id_pegawai: id,
      nama_lengkap: namaProper(nama),
      ...domisili,
      alamat_detail: bebas("alamat", 200)?.toUpperCase() ?? null,
      tempat_lahir: tempat?.toUpperCase() ?? null,
      tgl_lahir: tgl,
      jenis_kelamin: isi("jk", (s) => pilih<JenisKelamin>(s, JENIS_KELAMIN, ALIAS_JK)),
      status_kawin: isi("kawin", (s) => pilih<StatusKawin>(s, STATUS_KAWIN, ALIAS_KAWIN)),
      pendidikan: isi("pendidikan", uraiPendidikan),
      pekerjaan: bebas("pekerjaan", 100)?.toUpperCase() ?? null,
      no_telp: telp,
      email: bebas("email", 100),
      posisi: bebas("posisi", 100),
      punya_motor: isi("punya_motor", yaTidak),
      bisa_motor: isi("bisa_motor", yaTidak),
      punya_hp_android: isi("punya_hp_android", yaTidak),
      punya_laptop: isi("punya_laptop", yaTidak),
      pengalaman_capi: isi("pengalaman_capi", yaTidak),
    };

    const pertama = terlihat.get(id);
    if (pertama !== undefined) salah.push(`SOBAT ID ganda dengan baris ${pertama}`);
    else if (id) terlihat.set(id, no);

    if (salah.length) hasil.galat.push({ baris: no, pesan: `${id || nama}: ${salah.join("; ")}.`, id_pegawai: id, nama });
    else hasil.baris.push(row);
  }
  return hasil;
}
