import "server-only";
import { getSupabaseAdmin } from "@/lib/supabase";
import { ambilSemua, potong } from "@/lib/supabase-util";
import { JENIS_KELAMIN, KOLOM_PROFIL, PENDIDIKAN, STATUS_KAWIN, type ProfilMitra } from "@/lib/mitra";
import type { BarisMitra, HasilImporMitra } from "@/lib/mitra-impor";

/** Backlog 06 — pratinjau impor mitra (MT.2c, hanya membaca) dan terapkan (MT.2d, menulis). */

/** Bagian mitra aktif yang akan dinonaktifkan; di atas ini perlu konfirmasi. */
export const AMBANG_NONAKTIF = 0.3;

export interface BedaImpor {
  field: string; // nama kolom profil, "nama_lengkap", atau "domisili" (satu kelompok wilayah)
  lama: string | null;
  file: string;
  pakaiDefault: "lama" | "file";
}
interface Orang { userId: string; id_pegawai: string; nama_lengkap: string }

export interface PratinjauImpor {
  tahun: number;
  baru: { baris: number; id_pegawai: string; nama_lengkap: string }[];
  diperbarui: (Orang & { beda: BedaImpor[] })[];
  nonaktif: (Orang & { masihBertugas: number; alasan: "tidak ada di file" | "status bukan Diterima" })[];
  aktifKembali: (Orang & { beda: BedaImpor[] })[];
  kandidatGantiId: { userId: string; nama_lengkap: string; idLama: string; idBaru: string; baris: number; tgl_lahir: string }[];
  galat: HasilImporMitra["galat"];
  peringatan: string[];
  perluKonfirmasi: boolean; // nonaktif melebihi ambang
  tetap: number; // ada di file, aktif, tanpa beda
  tertahanGalat: number; // tidak dinonaktifkan karena barisnya galat
  dilewati: number;
}

type Akun = { user_id: string; id_pegawai: string; nama_lengkap: string; status_pegawai: string; is_aktif: boolean };
type Profil = ProfilMitra & { user_id: string; diubah_mitra_at: string | null };

const rapi = (v: string) => v.toLowerCase().replace(/[^a-z0-9]/g, "");
const telp = (v: string) => v.replace(/\D/g, "").replace(/^62/, "0");
const LABEL: Partial<Record<keyof ProfilMitra, Record<string, string>>> = {
  jenis_kelamin: JENIS_KELAMIN, status_kawin: STATUS_KAWIN, pendidikan: PENDIDIKAN,
};
const WILAYAH = new Set(["domisili_dalam", "prov_kode", "kab_kode", "kec_kode", "desa_kode", "prov_nama", "kab_nama", "kec_nama", "desa_nama"]);
const BIDANG = (KOLOM_PROFIL.split(", ") as (keyof ProfilMitra)[]).filter((k) => !WILAYAH.has(k));

const tampil = (k: keyof ProfilMitra, v: string | boolean) =>
  typeof v === "boolean" ? (v ? "Ya" : "Tidak") : (LABEL[k]?.[v] ?? v);
const alamat = (p: ProfilMitra) =>
  p.domisili_dalam === null ? null : [p.desa_nama, p.kec_nama, p.kab_nama, p.prov_nama].filter(Boolean).join(", ");
const kunciAlamat = (p: ProfilMitra) =>
  p.domisili_dalam ? `${p.kec_kode}-${p.desa_kode}` : rapi(alamat(p) ?? "");

/** Sel file kosong tidak pernah menjadi beda (tidak menimpa). */
function bandingkan(akun: Akun, p: Profil | undefined, b: BarisMitra): BedaImpor[] {
  const beda: BedaImpor[] = [];
  const tambah = (field: string, lama: string | null, file: string) =>
    beda.push({ field, lama, file, pakaiDefault: lama && p?.diubah_mitra_at ? "lama" : "file" });
  if (rapi(akun.nama_lengkap) !== rapi(b.nama_lengkap)) tambah("nama_lengkap", akun.nama_lengkap, b.nama_lengkap);
  if (b.domisili_dalam !== null && (!p || p.domisili_dalam !== b.domisili_dalam || kunciAlamat(p) !== kunciAlamat(b)))
    tambah("domisili", p ? alamat(p) : null, alamat(b) ?? "");
  for (const k of BIDANG) {
    const file = b[k];
    if (file === null) continue;
    const lama = p?.[k] ?? null;
    const norm = (v: string | boolean) => (typeof v === "boolean" ? String(v) : k === "no_telp" ? telp(v) : rapi(v));
    if (lama === null || norm(lama) !== norm(file)) tambah(k, lama === null ? null : tampil(k, lama), tampil(k, file));
  }
  return beda;
}

/** userId -> jumlah kegiatan belum diarsipkan tempat orang itu bertugas (petugas atau pengawas). */
async function masihBertugasDi(userIds: string[]): Promise<Map<string, number>> {
  const hasil = new Map<string, Set<string>>();
  if (!userIds.length) return new Map();
  const db = getSupabaseAdmin();
  const berjalan = await ambilSemua<{ kegiatan_id: string }>((a, b) =>
    db.from("kegiatan").select("kegiatan_id").neq("status_kegiatan", "ARSIP").order("kegiatan_id").range(a, b),
  );
  const dicari = new Set(userIds);
  for (const ids of potong(berjalan.map((k) => k.kegiatan_id), 50)) {
    const tugas = await ambilSemua<{ user_id: string; pengawas_id: string | null; kegiatan_id: string }>((a, b) =>
      db.from("penugasan_petugas").select("user_id, pengawas_id, kegiatan_id").in("kegiatan_id", ids).order("tugas_id").range(a, b),
    );
    for (const t of tugas)
      for (const u of [t.user_id, t.pengawas_id])
        if (u && dicari.has(u)) hasil.set(u, (hasil.get(u) ?? new Set()).add(t.kegiatan_id));
  }
  return new Map([...hasil].map(([u, s]) => [u, s.size]));
}

export async function buatPratinjau(file: HasilImporMitra, tahun: number): Promise<PratinjauImpor> {
  const db = getSupabaseAdmin();
  const [users, profil] = await Promise.all([
    ambilSemua<Akun>((a, b) =>
      db.from("users").select("user_id, id_pegawai, nama_lengkap, status_pegawai, is_aktif").order("user_id").range(a, b)),
    ambilSemua<Profil>((a, b) =>
      db.from("mitra_profil").select(`user_id, diubah_mitra_at, ${KOLOM_PROFIL}`).order("user_id").range(a, b)),
  ]);
  const perId = new Map(users.map((u) => [u.id_pegawai, u]));
  const perUser = new Map(profil.map((p) => [p.user_id, p]));

  const h: PratinjauImpor = {
    tahun, baru: [], diperbarui: [], nonaktif: [], aktifKembali: [], kandidatGantiId: [],
    galat: [...file.galat], peringatan: [], perluKonfirmasi: false, tetap: 0, tertahanGalat: 0, dilewati: file.dilewati,
  };
  const orang = (u: Akun): Orang => ({ userId: u.user_id, id_pegawai: u.id_pegawai, nama_lengkap: u.nama_lengkap });

  const adaDiFile = new Set<string>();
  const barisBaru: BarisMitra[] = [];
  for (const b of file.baris) {
    const u = perId.get(b.id_pegawai);
    if (!u) {
      barisBaru.push(b);
      h.baru.push({ baris: b.baris, id_pegawai: b.id_pegawai, nama_lengkap: b.nama_lengkap });
      continue;
    }
    if (u.status_pegawai !== "MITRA") {
      h.galat.push({ baris: b.baris, pesan: `${b.id_pegawai}: ID dipakai akun bukan mitra, tidak diubah.`, id_pegawai: b.id_pegawai, nama: b.nama_lengkap });
      continue;
    }
    adaDiFile.add(u.user_id);
    const beda = bandingkan(u, perUser.get(u.user_id), b);
    if (!u.is_aktif) h.aktifKembali.push({ ...orang(u), beda });
    else if (beda.length) h.diperbarui.push({ ...orang(u), beda });
    else h.tetap++;
  }

  // Baris galat: cocokkan lewat ID; bila ID rusak, lewat nama.
  const idGalat = new Set(file.galat.map((g) => g.id_pegawai).filter(Boolean));
  const namaGalat = new Set(
    file.galat.filter((g) => !/^\d{12}$/.test(g.id_pegawai ?? "")).map((g) => rapi(g.nama ?? "")).filter(Boolean),
  );
  const dilewati = new Set(file.idDilewati);
  const takAda = users.filter((u) => u.status_pegawai === "MITRA" && !adaDiFile.has(u.user_id));
  const bebasGalat = takAda.filter((u) => !idGalat.has(u.id_pegawai) && !namaGalat.has(rapi(u.nama_lengkap)));
  h.tertahanGalat = takAda.filter((u) => u.is_aktif).length - bebasGalat.filter((u) => u.is_aktif).length;

  const calon = bebasGalat.filter((u) => u.is_aktif);
  const bertugas = await masihBertugasDi(calon.map((u) => u.user_id));
  h.nonaktif = calon.map((u) => ({
    ...orang(u),
    masihBertugas: bertugas.get(u.user_id) ?? 0,
    alasan: dilewati.has(u.id_pegawai) ? "status bukan Diterima" : "tidak ada di file",
  }));

  for (const b of barisBaru) {
    if (!b.tgl_lahir) continue;
    for (const u of bebasGalat) {
      if (perUser.get(u.user_id)?.tgl_lahir !== b.tgl_lahir || rapi(u.nama_lengkap) !== rapi(b.nama_lengkap)) continue;
      h.kandidatGantiId.push({
        userId: u.user_id, nama_lengkap: u.nama_lengkap, idLama: u.id_pegawai,
        idBaru: b.id_pegawai, baris: b.baris, tgl_lahir: b.tgl_lahir,
      });
    }
  }

  const aktif = users.filter((u) => u.status_pegawai === "MITRA" && u.is_aktif).length;
  const sibuk = h.nonaktif.filter((n) => n.masihBertugas > 0).length;
  h.perluKonfirmasi = aktif > 0 && h.nonaktif.length / aktif > AMBANG_NONAKTIF;
  if (h.perluKonfirmasi)
    h.peringatan.push(`${h.nonaktif.length} dari ${aktif} mitra aktif akan dinonaktifkan (lebih dari ${AMBANG_NONAKTIF * 100}%). Periksa apakah file sudah lengkap.`);
  if (sibuk) h.peringatan.push(`${sibuk} mitra yang akan dinonaktifkan masih bertugas di kegiatan yang belum diarsipkan.`);
  if (file.galat.length)
    h.peringatan.push(`${file.galat.length} baris galat tidak diimpor. Bila ID atau nama di baris itu salah, pemiliknya bisa masuk daftar nonaktif; periksa dulu.`);
  if (!file.baris.length) h.peringatan.push("Tidak ada baris yang bisa diimpor dari file ini.");
  return h;
}

export interface PilihanImpor {
  kecualikanNonaktif: string[]; // userId
  pilihField: Record<string, Record<string, "lama" | "file">>; // userId -> field beda -> pilihan
  gantiId: { userId: string; idBaru: string }[];
  konfirmasiNonaktif: boolean; // wajib bila nonaktif melebihi ambang
  nonaktifDilihat: string[]; // userId di daftar nonaktif pratinjau
}
export interface RingkasanImpor {
  idDiganti: number; akunBaru: number; diperbarui: number; aktifKembali: number;
  dinonaktifkan: number; dikecualikan: number; tercatatTahun: number; galat: number; dilewati: number;
}
export class PerluKonfirmasi extends Error {}
export class PratinjauUsang extends Error {}

/** Diisi selama proses, agar impor yang terhenti tetap bisa diaudit. */
export interface JejakImpor {
  tahap: string; // kosong = belum menulis apa pun
  gantiId: { userId: string; loginLama: string; loginBaru: string }[];
}

const BATCH = 500;
const PARALEL = 20;
const KOLOM = KOLOM_PROFIL.split(", ") as (keyof ProfilMitra)[];

function cek<T extends { error: { message: string } | null }>(r: T, tahap: string): T {
  if (r.error) throw new Error(`${tahap}: ${r.error.message}`);
  return r;
}
async function paralel<T>(arr: T[], fn: (x: T) => Promise<void>) {
  for (const p of potong(arr, PARALEL)) await Promise.all(p.map(fn));
}

/**
 * Pratinjau dihitung ulang di server; pilihan klien hanya dipakai bila cocok dengan hasilnya.
 * Aman diulang: bila terhenti di tengah, unggah file yang sama sekali lagi.
 * `passwordHash` dipanggil hanya bila ada akun baru.
 */
export async function terapkanImpor(
  file: HasilImporMitra, tahun: number, pilihan: PilihanImpor, passwordHash: () => Promise<string>, jejak: JejakImpor,
): Promise<RingkasanImpor> {
  const db = getSupabaseAdmin();
  let p = await buatPratinjau(file, tahun);

  const dipakai = new Set<string>();
  const ganti = pilihan.gantiId.filter((g) => {
    const sah = p.kandidatGantiId.some((k) => k.userId === g.userId && k.idBaru === g.idBaru);
    if (!sah || dipakai.has(g.userId) || dipakai.has(g.idBaru)) return false;
    dipakai.add(g.userId).add(g.idBaru);
    return true;
  });
  const kecuali = new Set(pilihan.kecualikanNonaktif);

  // Diperiksa sebelum menulis apa pun.
  const akanNonaktif = p.nonaktif.filter((n) => !kecuali.has(n.userId) && !dipakai.has(n.userId));
  const dilihat = new Set(pilihan.nonaktifDilihat);
  if (akanNonaktif.some((n) => !dilihat.has(n.userId)))
    throw new PratinjauUsang("Daftar mitra yang akan dinonaktifkan berubah sejak pratinjau. Belum ada yang disimpan. Tekan Pratinjau lagi.");
  if (p.perluKonfirmasi && akanNonaktif.length && !pilihan.konfirmasiNonaktif)
    throw new PerluKonfirmasi(`${akanNonaktif.length} mitra akan dinonaktifkan. Konfirmasi diperlukan.`);

  for (const g of ganti) {
    const loginLama = p.kandidatGantiId.find((k) => k.userId === g.userId)!.idLama;
    jejak.tahap = "ganti ID";
    cek(await db.from("users").update({ id_pegawai: g.idBaru }).eq("user_id", g.userId), "ganti ID");
    jejak.gantiId.push({ userId: g.userId, loginLama, loginBaru: g.idBaru });
  }
  if (ganti.length) p = await buatPratinjau(file, tahun); // pemilik ID baru kini cocok sebagai mitra lama

  const perId = new Map(file.baris.map((b) => [b.id_pegawai, b]));
  const kini = new Date().toISOString();

  // Akun baru + profilnya.
  jejak.tahap = "akun baru";
  if (p.baru.length) {
    const password_hash = await passwordHash();
    for (const bagian of potong(p.baru, BATCH)) {
      const r = cek(await db.from("users").insert(bagian.map((b) => ({
        id_pegawai: b.id_pegawai, nama_lengkap: b.nama_lengkap, status_pegawai: "MITRA",
        nik: "-", pangkat: "-", golongan: "-", jabatan: "Mitra Statistik",
        role_global: "USER", password_hash, must_change_password: true, is_aktif: true,
      }))).select("user_id, id_pegawai"), "akun baru");
      const profil = ((r.data ?? []) as { user_id: string; id_pegawai: string }[]).map((u) => {
        const b = perId.get(u.id_pegawai)!;
        return { user_id: u.user_id, ...Object.fromEntries(KOLOM.map((k) => [k, b[k]])), updated_at: kini };
      });
      cek(await db.from("mitra_profil").upsert(profil, { onConflict: "user_id" }), "profil akun baru");
    }
  }

  // Perbarui mitra lama (termasuk yang akan aktif kembali).
  jejak.tahap = "perbarui data";
  const ubah = [...p.diperbarui, ...p.aktifKembali]
    .map((o) => ({
      o,
      field: o.beda.filter((d) => (pilihan.pilihField[o.userId]?.[d.field] ?? d.pakaiDefault) === "file").map((d) => d.field),
    }))
    .filter((x) => x.field.length);

  const lama = new Map<string, Profil>();
  for (const ids of potong(ubah.map((x) => x.o.userId), 200)) {
    const r = cek(await db.from("mitra_profil").select(`user_id, diubah_mitra_at, ${KOLOM_PROFIL}`).in("user_id", ids), "baca profil");
    for (const x of (r.data ?? []) as unknown as Profil[]) lama.set(x.user_id, x);
  }
  // Baris utuh (kolom seragam) agar upsert massal tidak mengosongkan kolom lain.
  const barisProfil = ubah.filter((x) => x.field.some((f) => f !== "nama_lengkap")).map(({ o, field }) => {
    const b = perId.get(o.id_pegawai)!;
    const ada = lama.get(o.userId);
    const dipilih = (k: keyof ProfilMitra) => field.includes(WILAYAH.has(k) ? "domisili" : k);
    return {
      user_id: o.userId,
      diubah_mitra_at: ada?.diubah_mitra_at ?? null,
      ...Object.fromEntries(KOLOM.map((k) => [k, dipilih(k) ? b[k] : (ada?.[k] ?? null)])),
      updated_at: kini,
    };
  });
  for (const bagian of potong(barisProfil, BATCH))
    cek(await db.from("mitra_profil").upsert(bagian, { onConflict: "user_id" }), "perbarui profil");
  await paralel(ubah.filter((x) => x.field.includes("nama_lengkap")), async ({ o }) => {
    cek(await db.from("users").update({ nama_lengkap: perId.get(o.id_pegawai)!.nama_lengkap }).eq("user_id", o.userId), "perbarui nama");
  });

  const setAktif = async (ids: string[], is_aktif: boolean, tahap: string) => {
    for (const bagian of potong(ids, 200)) cek(await db.from("users").update({ is_aktif }).in("user_id", bagian), tahap);
  };
  jejak.tahap = "status aktif";
  await setAktif(p.aktifKembali.map((o) => o.userId), true, "aktifkan kembali");
  const nonaktif = p.nonaktif.filter((n) => !kecuali.has(n.userId) && dilihat.has(n.userId)).map((n) => n.userId);
  await setAktif(nonaktif, false, "nonaktifkan");

  // Catat tahun untuk semua mitra yang ada di file.
  jejak.tahap = "catat tahun";
  const semua = await ambilSemua<{ user_id: string; id_pegawai: string; status_pegawai: string }>((a, b) =>
    db.from("users").select("user_id, id_pegawai, status_pegawai").order("user_id").range(a, b));
  const catat = semua.filter((u) => u.status_pegawai === "MITRA" && perId.has(u.id_pegawai)).map((u) => ({ user_id: u.user_id, tahun }));
  for (const bagian of potong(catat, BATCH))
    cek(await db.from("mitra_tahun").upsert(bagian, { onConflict: "user_id,tahun", ignoreDuplicates: true }), "catat tahun");

  return {
    idDiganti: ganti.length,
    akunBaru: p.baru.length,
    diperbarui: ubah.length,
    aktifKembali: p.aktifKembali.length,
    dinonaktifkan: nonaktif.length,
    dikecualikan: p.nonaktif.length - nonaktif.length,
    tercatatTahun: catat.length,
    galat: p.galat.length,
    dilewati: p.dilewati,
  };
}
