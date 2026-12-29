/**
 * P5.3a — Logika monitoring pendataan per kegiatan (MURNI, tanpa dependensi DB; aman di client & server).
 * Dipakai `api/kegiatan/[id]/sampel/route.ts` (GET ?lihat=monitoring[&tugas=]) dan UI P5.3c/P5.3e.
 *
 * Aturan 8 + 15: penyebut = sampel UTAMA milik petugas (TIDAK_DIGUNAKAN dikecualikan). "Ditangani" memakai
 * `analisisSampel` (progres.ts) agar angka sama persis dengan bar progres. Yang ditambahkan di sini hanyalah
 * pemisahan: ditangani SENDIRI vs DIALIHKAN (utama DIGANTI oleh cadangan titipan milik petugas lain / tanpa pemilik,
 * ditandai `dialihkan_dari_tugas_id`) supaya petugas yang tertinggal tetap terlihat.
 * Aturan 19a: `periksaPeranGanda` (dipakai api/kegiatan/[id]/penugasan/route.ts).
 * P5.3d: `kelompokPerKetuaTim` (dipakai api/kegiatan/monitoring/route.ts; Aturan 18c).
 * P5.3e: `statusTempo`, `ringkasKpi`, `AMBANG_WASPADA`, ekspor `persenDari` (tab Monitoring desktop; Aturan 18d).
 * P5.3f: `kelompokPerPengawas`, `sebaranPersen` + field opsional `pengawas_id`/`pengawas_nama` (drill-down kegiatan; Aturan 18d).
 */
import { analisisSampel } from "@/lib/progres";

const TANGANI = new Set(["BERHASIL", "NON_RESPON"]);

export const STATUS_TUGAS_SUPERVISI = "SUPERVISI";

export interface SampelMon {
  sampel_id: string;
  jenis_sampel: string;
  status_sampel: string;
  tugas_id: string | null;
  menggantikan_sampel_id: string | null;
  dialihkan_dari_tugas_id: string | null;
  nama_responden?: string | null;
  alasan_non_respon?: string | null;
}

export interface TugasMon {
  tugas_id: string;
  user_id: string;
  nama: string;
  /** P5.3f: pengawas binaan (users.user_id) dan namanya; opsional agar pemanggil lama tetap valid. */
  pengawas_id?: string | null;
  pengawas_nama?: string | null;
}

export interface RingkasMon {
  /** Jumlah sampel UTAMA (bukan TIDAK_DIGUNAKAN). */
  utama: number;
  /** Utama yang sudah ditangani (BERHASIL / NON_RESPON / DIGANTI dengan pengganti yang sudah diproses) = sendiri + dialihkan. */
  ditangani: number;
  /** Utama yang slotnya dialihkan ke cadangan titipan (apa pun status penggantinya). */
  dialihkan: number;
  /** Utama berstatus NON_RESPON yang belum diganti (subset `ditangani`). */
  non_respon: number;
  /** Utama berstatus DIGANTI (termasuk yang dialihkan). */
  diganti: number;
  /** Utama yang belum tuntas (BELUM, atau diganti tetapi pengganti belum diproses). */
  belum: number;
  /** Persen ditangani 0..100 (global: ditangani/utama). */
  persen: number;
}

export interface PetugasMon extends Omit<RingkasMon, "ditangani"> {
  tugas_id: string;
  user_id: string;
  nama: string;
  /** Ditangani sendiri (tanpa pengalihan). Persen per petugas dihitung dari angka ini. */
  ditangani_sendiri: number;
  /** ditangani_sendiri + utama dialihkan yang penggantinya sudah diproses. */
  ditangani: number;
  /** P5.3f: null = petugas tanpa pengawas. */
  pengawas_id?: string | null;
  pengawas_nama?: string | null;
}

export interface HasilMonitoring {
  global: RingkasMon;
  /** Urut persen naik (terendah dulu); petugas tanpa utama paling akhir; lalu nama. */
  per_petugas: PetugasMon[];
}

export function persenDari(selesai: number, total: number): number {
  if (!(total > 0)) return 0;
  const f = Math.max(0, Math.min(1, selesai / total));
  if (f >= 1) return 100;
  if (f <= 0) return 0;
  return Math.max(1, Math.min(99, Math.round(f * 100)));
}

function petaPengganti<S extends SampelMon>(sampel: S[]): Map<string, S[]> {
  const peta = new Map<string, S[]>();
  for (const s of sampel) {
    if (s.jenis_sampel === "CADANGAN" && s.menggantikan_sampel_id) {
      const arr = peta.get(s.menggantikan_sampel_id) ?? [];
      arr.push(s);
      peta.set(s.menggantikan_sampel_id, arr);
    }
  }
  return peta;
}

function utamaAktif<S extends SampelMon>(sampel: S[]): S[] {
  return sampel.filter((s) => s.jenis_sampel === "UTAMA" && s.status_sampel !== "TIDAK_DIGUNAKAN");
}

/** Pengganti titipan: cadangan berpenanda pengalihan yang pemiliknya bukan pemilik utama. */
function titipanDari<S extends SampelMon>(utama: S, pengganti: Map<string, S[]>): S[] {
  return (pengganti.get(utama.sampel_id) ?? []).filter((c) => !!c.dialihkan_dari_tugas_id && c.tugas_id !== utama.tugas_id);
}

function hitungKelompok<S extends SampelMon>(utama: S[], pengganti: Map<string, S[]>) {
  const lingkup: S[] = [...utama];
  for (const u of utama) for (const c of pengganti.get(u.sampel_id) ?? []) lingkup.push(c);
  const a = analisisSampel(lingkup);
  let dialihkan = 0;
  let dialihDitangani = 0;
  let nonRespon = 0;
  let diganti = 0;
  for (const u of utama) {
    if (u.status_sampel === "NON_RESPON") nonRespon++;
    if (u.status_sampel === "DIGANTI") {
      diganti++;
      const titip = titipanDari(u, pengganti);
      if (titip.length > 0) {
        dialihkan++;
        if (titip.some((c) => TANGANI.has(c.status_sampel))) dialihDitangani++;
      }
    }
  }
  return {
    utama: a.totalUtama,
    ditangani: a.ditangani,
    ditanganiSendiri: Math.max(0, a.ditangani - dialihDitangani),
    dialihkan,
    non_respon: nonRespon,
    diganti,
    belum: Math.max(0, a.totalUtama - a.ditangani),
  };
}

/**
 * Monitoring satu kegiatan. `sampel` = seluruh sampel dalam cakupan pemanggil (termasuk cadangan pengganti milik petugas lain
 * agar pengalihan terbaca); `tugas` = petugas yang ditampilkan (BUKAN baris SUPERVISI).
 */
export function hitungMonitoring<S extends SampelMon>(sampel: S[], tugas: TugasMon[]): HasilMonitoring {
  const pengganti = petaPengganti(sampel);
  const utama = utamaAktif(sampel);

  const g = hitungKelompok(utama, pengganti);
  const global: RingkasMon = {
    utama: g.utama,
    ditangani: g.ditangani,
    dialihkan: g.dialihkan,
    non_respon: g.non_respon,
    diganti: g.diganti,
    belum: g.belum,
    persen: persenDari(g.ditangani, g.utama),
  };

  const perPetugas: PetugasMon[] = tugas.map((t) => {
    const h = hitungKelompok(
      utama.filter((u) => u.tugas_id === t.tugas_id),
      pengganti,
    );
    return {
      tugas_id: t.tugas_id,
      user_id: t.user_id,
      nama: t.nama,
      pengawas_id: t.pengawas_id ?? null,
      pengawas_nama: t.pengawas_nama ?? null,
      utama: h.utama,
      ditangani_sendiri: h.ditanganiSendiri,
      ditangani: h.ditangani,
      dialihkan: h.dialihkan,
      non_respon: h.non_respon,
      diganti: h.diganti,
      belum: h.belum,
      persen: persenDari(h.ditanganiSendiri, h.utama),
    };
  });

  perPetugas.sort((a, b) => {
    if ((a.utama === 0) !== (b.utama === 0)) return a.utama === 0 ? 1 : -1;
    if (a.persen !== b.persen) return a.persen - b.persen;
    return a.nama.localeCompare(b.nama, "id") || a.tugas_id.localeCompare(b.tugas_id);
  });

  return { global, per_petugas: perPetugas };
}

export type ArahPergantian = "SENDIRI" | "DIALIHKAN_KELUAR" | "TITIPAN_MASUK";

export interface RiwayatPergantian {
  utama_id: string;
  utama: string;
  pengganti_id: string;
  pengganti: string;
  status_pengganti: string;
  alasan: string | null;
  /** Nama petugas asal slot (hanya pengalihan), selain itu null. */
  dialihkan_dari: string | null;
  arah: ArahPergantian;
}

/**
 * Riwayat pergantian UTAMA -> CADANGAN milik satu petugas: utama miliknya yang diganti (sendiri / dialihkan keluar)
 * dan cadangan miliknya yang dititipkan ke utama petugas lain. `namaPetugas` = tugas_id -> nama.
 */
export function riwayatPergantian<S extends SampelMon>(sampel: S[], tugasId: string, namaPetugas: ReadonlyMap<string, string>): RiwayatPergantian[] {
  const idx = new Map(sampel.map((s) => [s.sampel_id, s]));
  const hasil: RiwayatPergantian[] = [];
  for (const c of sampel) {
    if (c.jenis_sampel !== "CADANGAN" || !c.menggantikan_sampel_id) continue;
    const u = idx.get(c.menggantikan_sampel_id);
    if (!u) continue;
    const alih = !!c.dialihkan_dari_tugas_id && c.tugas_id !== u.tugas_id;
    const keluar = u.tugas_id === tugasId;
    const masuk = alih && c.tugas_id === tugasId;
    if (!keluar && !masuk) continue;
    hasil.push({
      utama_id: u.sampel_id,
      utama: String(u.nama_responden ?? ""),
      pengganti_id: c.sampel_id,
      pengganti: String(c.nama_responden ?? ""),
      status_pengganti: c.status_sampel,
      alasan: u.alasan_non_respon ?? null,
      dialihkan_dari: alih && c.dialihkan_dari_tugas_id ? namaPetugas.get(c.dialihkan_dari_tugas_id) || null : null,
      arah: !alih ? "SENDIRI" : keluar ? "DIALIHKAN_KELUAR" : "TITIPAN_MASUK",
    });
  }
  return hasil.sort((a, b) => a.utama.localeCompare(b.utama, "id") || a.utama_id.localeCompare(b.utama_id));
}

/* ------------------- P5.3d: lintas kegiatan per Ketua Tim ------------------- */

export interface KegiatanMonInput {
  kegiatan_id: string;
  nama_kegiatan: string;
  tipe_kegiatan: string;
  mode_cadangan?: string | null;
  ketua_tim_id: string | null;
  /** P5.3e: tanggal & status ditambahkan oleh route (dipakai untuk menentukan petugas tertinggal). */
  tgl_mulai?: string | null;
  tgl_selesai?: string | null;
  status_kegiatan?: string | null;
}

export interface KegiatanMonItem {
  kegiatan_id: string;
  nama_kegiatan: string;
  tipe_kegiatan: string;
  mode_cadangan: string;
  utama: number;
  ditangani: number;
  persen: number;
  non_respon: number;
  dialihkan: number;
  /** Jumlah petugas yang masih tertinggal (punya utama, ditangani sendiri < utama). */
  perlu_perhatian: number;
  /** P5.3e: diisi route (YYYY-MM-DD / status_kegiatan); opsional agar kompatibel mundur. */
  tgl_mulai?: string | null;
  tgl_selesai?: string | null;
  status_kegiatan?: string | null;
}

export interface KelompokKetuaTim {
  ketua_tim_id: string | null;
  ketua_tim_nama: string;
  kegiatan: KegiatanMonItem[];
}

/**
 * Ringkasan monitoring banyak kegiatan, dikelompokkan per `ketua_tim_id` (Aturan 18c). Murni.
 * `sampelPer` / `tugasPer` = kegiatan_id -> sampel / petugas (tanpa baris SUPERVISI); kegiatan tanpa isi dianggap kosong.
 * Urutan kegiatan dalam kelompok mengikuti urutan `kegiatan`; kelompok diurut nama Ketua Tim (tanpa Ketua Tim di akhir).
 * Angka tiap kegiatan = `hitungMonitoring(...).global` (identik dengan bar progres & monitoring per kegiatan).
 */
export function kelompokPerKetuaTim<S extends SampelMon>(
  kegiatan: KegiatanMonInput[],
  sampelPer: ReadonlyMap<string, S[]>,
  tugasPer: ReadonlyMap<string, TugasMon[]>,
  namaKetua: ReadonlyMap<string, string>,
): KelompokKetuaTim[] {
  const peta = new Map<string, KelompokKetuaTim>();
  const hariIni = hariIniWib();
  for (const k of kegiatan) {
    const h = hitungMonitoring(sampelPer.get(k.kegiatan_id) ?? [], tugasPer.get(k.kegiatan_id) ?? []);
    const kunci = k.ketua_tim_id ?? "";
    let kel = peta.get(kunci);
    if (!kel) {
      kel = {
        ketua_tim_id: k.ketua_tim_id,
        ketua_tim_nama: k.ketua_tim_id ? namaKetua.get(k.ketua_tim_id) || "-" : "Tanpa Ketua Tim",
        kegiatan: [],
      };
      peta.set(kunci, kel);
    }
    kel.kegiatan.push({
      kegiatan_id: k.kegiatan_id,
      nama_kegiatan: k.nama_kegiatan,
      tipe_kegiatan: k.tipe_kegiatan,
      mode_cadangan: k.mode_cadangan || "PER_PETUGAS",
      utama: h.global.utama,
      ditangani: h.global.ditangani,
      persen: h.global.persen,
      non_respon: h.global.non_respon,
      dialihkan: h.global.dialihkan,
      perlu_perhatian: h.per_petugas.filter((p) => petugasTertinggal(p, k, hariIni)).length,
    });
  }
  return [...peta.values()].sort((a, b) => {
    if ((a.ketua_tim_id === null) !== (b.ketua_tim_id === null)) return a.ketua_tim_id === null ? 1 : -1;
    return a.ketua_tim_nama.localeCompare(b.ketua_tim_nama, "id") || String(a.ketua_tim_id).localeCompare(String(b.ketua_tim_id));
  });
}

/* ------------------- P5.3e: status tempo & KPI (command center) ------------------- */

/** Selisih persen di bawah target yang masih dianggap "Waspada" (Aturan 18d). Ubah di sini bila asumsi linear berubah. */
export const AMBANG_WASPADA = 10;

export type KodeTempo = "AMAN" | "WASPADA" | "TERTINGGAL";

export interface HasilTempo {
  status: KodeTempo;
  /** Target persen 0..100 pada tanggal `hariIni` (progres linear tanggal kalender). */
  target: number;
}

const RE_TGL = /^\d{4}-\d{2}-\d{2}$/;

function hariKe(tgl: unknown): number | null {
  const t = String(tgl ?? "").slice(0, 10);
  if (!RE_TGL.test(t)) return null;
  const [y, m, d] = t.split("-").map(Number);
  const ms = Date.UTC(y, m - 1, d);
  const cek = new Date(ms);
  if (cek.getUTCFullYear() !== y || cek.getUTCMonth() !== m - 1 || cek.getUTCDate() !== d) return null;
  return Math.round(ms / 86400000);
}

/**
 * Status tempo satu kegiatan (MURNI; Aturan 18d). Tanggal `YYYY-MM-DD` (nilai lebih panjang dipotong 10 karakter);
 * `hariIni` diberikan pemanggil (zona WIB) agar mudah diuji. Target linear per hari kalender, inklusif:
 * sebelum `tglMulai` = 0, hari ke-n dari N hari = round(n/N*100) (hari terakhir = 100), sesudah `tglSelesai` = 100.
 * AMAN bila persen >= target; WASPADA bila persen >= target - AMBANG_WASPADA; selain itu TERTINGGAL.
 * Tanggal kosong/tidak valid/terbalik -> null (tanpa badge).
 */
export function statusTempo(i: {
  persen: number;
  tglMulai: string | null | undefined;
  tglSelesai: string | null | undefined;
  hariIni: string;
}): HasilTempo | null {
  const a = hariKe(i.tglMulai);
  const b = hariKe(i.tglSelesai);
  const h = hariKe(i.hariIni);
  if (a === null || b === null || h === null || b < a) return null;
  let target: number;
  if (h < a) target = 0;
  else if (h > b) target = 100;
  else target = Math.max(0, Math.min(100, Math.round(((h - a + 1) / (b - a + 1)) * 100)));
  const persen = Number.isFinite(i.persen) ? i.persen : 0;
  const status: KodeTempo = persen >= target ? "AMAN" : persen >= target - AMBANG_WASPADA ? "WASPADA" : "TERTINGGAL";
  return { status, target };
}

export interface RingkasKpi {
  kegiatan: number;
  utama: number;
  ditangani: number;
  non_respon: number;
  dialihkan: number;
  /** persenDari(ditangani, utama): TIDAK dirata-rata dari persen kegiatan. */
  persen: number;
  /** Persen non-respon terhadap utama (0 bila utama = 0). */
  rasio_non_respon: number;
  /** Kegiatan berstatus tempo TERTINGGAL (kegiatan tanpa tanggal tidak dihitung). */
  kegiatan_tertinggal: number;
  /** Jumlah petugas tertinggal = jumlah `perlu_perhatian` semua kegiatan. */
  petugas_tertinggal: number;
}

/** KPI gabungan beberapa kegiatan (MURNI). `hariIni` = YYYY-MM-DD (WIB). Kegiatan ARSIP tidak dinilai tempo. */
export function ringkasKpi(kegiatan: KegiatanMonItem[], hariIni: string): RingkasKpi {
  let utama = 0;
  let ditangani = 0;
  let nonRespon = 0;
  let dialihkan = 0;
  let tertinggal = 0;
  let petugas = 0;
  for (const k of kegiatan) {
    utama += k.utama;
    ditangani += k.ditangani;
    nonRespon += k.non_respon;
    dialihkan += k.dialihkan;
    petugas += k.perlu_perhatian;
    // 281: sama dengan saringan "Hanya yang tertinggal". Tanpa tempo (tanggal kosong/arsip) -> ada petugas yang belum selesai.
    const t = k.status_kegiatan === "ARSIP" ? null : statusTempo({ persen: k.persen, tglMulai: k.tgl_mulai, tglSelesai: k.tgl_selesai, hariIni });
    if (t ? t.status === "TERTINGGAL" : k.perlu_perhatian > 0) tertinggal++;
  }
  return {
    kegiatan: kegiatan.length,
    utama,
    ditangani,
    non_respon: nonRespon,
    dialihkan,
    persen: persenDari(ditangani, utama),
    rasio_non_respon: utama > 0 ? Math.round((nonRespon / utama) * 100) : 0,
    kegiatan_tertinggal: tertinggal,
    petugas_tertinggal: petugas,
  };
}

/* ------------------- P5.3f: drill-down per pengawas & sebaran ------------------- */

export const NAMA_TANPA_PENGAWAS = "Tanpa Pengawas";

export interface PengawasMon {
  /** null = kelompok "Tanpa Pengawas". */
  pengawas_id: string | null;
  pengawas_nama: string;
  /** Semua petugas binaan (termasuk yang belum punya sampel utama). */
  jumlah_petugas: number;
  utama: number;
  ditangani_sendiri: number;
  /** persenDari(sum ditangani_sendiri, sum utama): BUKAN rata-rata persen petugas (Aturan 18d). */
  persen: number;
  /** Petugas yang punya utama dan ditangani_sendiri < utama. */
  tertinggal: number;
}

/**
 * Kelompok petugas per pengawas (MURNI). Petugas tanpa `pengawas_id` -> "Tanpa Pengawas".
 * Urut persen naik; kelompok tanpa sampel utama paling akhir; lalu nama.
 */
export function kelompokPerPengawas(petugas: PetugasMon[]): PengawasMon[] {
  const peta = new Map<string, PengawasMon>();
  for (const p of petugas) {
    const id = p.pengawas_id ?? null;
    const kunci = id ?? "";
    let g = peta.get(kunci);
    if (!g) {
      g = { pengawas_id: id, pengawas_nama: id ? p.pengawas_nama || "-" : NAMA_TANPA_PENGAWAS, jumlah_petugas: 0, utama: 0, ditangani_sendiri: 0, persen: 0, tertinggal: 0 };
      peta.set(kunci, g);
    } else if (id && g.pengawas_nama === "-" && p.pengawas_nama) {
      g.pengawas_nama = p.pengawas_nama;
    }
    g.jumlah_petugas++;
    g.utama += p.utama;
    g.ditangani_sendiri += p.ditangani_sendiri;
    if (p.utama > 0 && p.ditangani_sendiri < p.utama) g.tertinggal++;
  }
  const hasil = [...peta.values()];
  for (const g of hasil) g.persen = persenDari(g.ditangani_sendiri, g.utama);
  return hasil.sort((a, b) => {
    if ((a.utama === 0) !== (b.utama === 0)) return a.utama === 0 ? 1 : -1;
    if (a.persen !== b.persen) return a.persen - b.persen;
    return a.pengawas_nama.localeCompare(b.pengawas_nama, "id") || String(a.pengawas_id).localeCompare(String(b.pengawas_id));
  });
}

export interface SebaranItem {
  rentang: string;
  jumlah: number;
}

/** Rentang sebaran persen petugas (Aturan 18d). Urutan = urutan keluaran `sebaranPersen`. */
export const RENTANG_SEBARAN = ["0–24", "25–49", "50–74", "75–99", "100"] as const;

/** Jumlah petugas per rentang persen; hanya petugas ber-`utama > 0`. Selalu 5 entri (jumlah 0 bila kosong). MURNI. */
export function sebaranPersen(petugas: { utama: number; persen: number }[]): SebaranItem[] {
  const jumlah = [0, 0, 0, 0, 0];
  for (const p of petugas) {
    if (!(p.utama > 0)) continue;
    const x = Number.isFinite(p.persen) ? p.persen : 0;
    jumlah[x >= 100 ? 4 : x >= 75 ? 3 : x >= 50 ? 2 : x >= 25 ? 1 : 0]++;
  }
  return RENTANG_SEBARAN.map((rentang, i) => ({ rentang, jumlah: jumlah[i] }));
}

/* ------------------------------ akses & peran ------------------------------ */

/** Supervisi = penugasan user ini di kegiatan berstatus SUPERVISI (Aturan 17). */
export function adalahSupervisi(tugas: { user_id: string; status_tugas?: string | null }[], userId: string): boolean {
  return tugas.some((t) => t.user_id === userId && String(t.status_tugas ?? "").toUpperCase() === STATUS_TUGAS_SUPERVISI);
}

/**
 * Cakupan monitoring: SEMUA (pengelola/Admin/Ketua Tim/Operator, Supervisi, Viewer), BINAAN (Pengawas), null = ditolak (403).
 * `viewer` disiapkan untuk P5.3b (default false).
 */
export function cakupanMonitoring(i: { lihatPengelola: boolean; supervisi: boolean; viewer?: boolean; jumlahBinaan: number }): "SEMUA" | "BINAAN" | null {
  if (i.lihatPengelola || i.supervisi || i.viewer) return "SEMUA";
  return i.jumlahBinaan > 0 ? "BINAAN" : null;
}

/* ------------------------- Aturan 19a: peran ganda ------------------------- */

export interface PenugasanLain {
  user_id: string;
  status_tugas?: string | null;
}

/**
 * Larangan peran ganda di KEGIATAN YANG SAMA (Aturan 19a). `userIds` = petugas yang akan ditugaskan/diubah,
 * `lain` = penugasan LAIN yang sudah ada di kegiatan itu (tanpa baris yang sedang diubah), `statusTugas` = status baris baru
 * (null bila tidak diubah). null = boleh. `SAMA` (422): pengawas = petugas yang sama. `GANDA` (409): Petugas + Supervisi.
 */
export function periksaPeranGanda(i: {
  userIds: string[];
  statusTugas: string | null;
  pengawasId: string | null;
  lain: PenugasanLain[];
  namaDari?: (userId: string) => string;
}): { kode: "SAMA" | "GANDA"; pesan: string } | null {
  if (i.pengawasId && i.userIds.includes(i.pengawasId)) {
    return { kode: "SAMA", pesan: "Pengawas tidak boleh sama dengan petugas yang ditugaskan." };
  }
  const baruSupervisi = String(i.statusTugas ?? "").toUpperCase() === STATUS_TUGAS_SUPERVISI;
  const nama = i.namaDari ?? ((u: string) => u);
  for (const u of i.userIds) {
    const ada = i.lain.filter((l) => l.user_id === u);
    if (ada.length === 0) continue;
    if (baruSupervisi || ada.some((l) => String(l.status_tugas ?? "").toUpperCase() === STATUS_TUGAS_SUPERVISI)) {
      return {
        kode: "GANDA",
        pesan: `${nama(u)} sudah punya penugasan di kegiatan ini; tidak boleh sekaligus menjadi petugas dan Supervisi pada kegiatan yang sama.`,
      };
    }
  }
  return null;
}

/* ------------------- P5.3h: penyegaran otomatis & tanggal WIB ------------------- */

/**
 * Jeda penyegaran otomatis (ms) untuk tab Monitoring dan `/pengawas/[id]`. SATU angka untuk semua tampilan (juga layar penuh).
 * Route `?lihat=monitoring` menarik semua baris sampel kegiatan lalu menghitung di JS, jadi tiap penyegaran memakan egress Supabase:
 * 10 menit. Turunkan (mis. 60_000) HANYA bila agregasi sudah dipindah ke database (RPC/count/group by).
 */
export const INTERVAL_REFRESH_MS = 10 * 60 * 1000;

/** Hari ini (YYYY-MM-DD) menurut WIB (UTC+7, tanpa DST). `sekarangMs` opsional agar mudah diuji. */
export function hariIniWib(sekarangMs: number = Date.now()): string {
  return new Date(sekarangMs + 7 * 3600 * 1000).toISOString().slice(0, 10);
}

/**
 * 281 — satu arti "tertinggal": belum selesai DAN di bawah target jadwal (tempo TERTINGGAL).
 * Tanpa tempo (tanggal kosong atau arsip) -> cukup belum selesai.
 */
export function petugasTertinggal(
  p: { utama: number; ditangani_sendiri: number; persen: number },
  kegiatan: { tgl_mulai?: string | null; tgl_selesai?: string | null; status_kegiatan?: string | null },
  hariIni: string,
): boolean {
  if (!(p.utama > 0) || p.ditangani_sendiri >= p.utama) return false;
  const t = kegiatan.status_kegiatan === "ARSIP" ? null : statusTempo({ persen: p.persen, tglMulai: kegiatan.tgl_mulai, tglSelesai: kegiatan.tgl_selesai, hariIni });
  return t ? t.status === "TERTINGGAL" : true;
}
