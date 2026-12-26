/**
 * P3.3 — Rancangan "Progres Tahap" (murni, hanya memakai lib/perjadin; aman dipakai di client & server).
 *
 * Satu kegiatan punya tahap 1..5 (Rapat Rutin hanya tahap 1). Tiap tahap berisi beberapa
 * ITEM checklist (mis. "Dokumen wajib diunggah", "Penugasan petugas dibuat"). Persen tahap =
 * rata-rata pecahan selesai/total semua item yang modulnya SUDAH tersedia. Item yang modulnya
 * belum dibangun tetap ditampilkan (abu-abu "Menyusul") tetapi tidak ikut dihitung.
 */

import { formatTanggalKegiatan } from "@/lib/format-tanggal";
import { hitungRekapPerjalanan } from "./perjadin";

export type StatusTahap = "LENGKAP" | "SEBAGIAN" | "BELUM" | "TIDAK_ADA_TARGET" | "MENYUSUL";

/** Item mentah hasil pengambilan data (server). */
export interface ItemMentah {
  kode: string;
  label: string;
  selesai: number;
  /** 0 = target belum ada (mis. belum ada sampel): dihitung 0 dari 1 agar tahap tidak tampak selesai. */
  total: number;
  /** Nama dokumen wajib yang belum diunggah (maks 8). */
  kurang?: string[];
  /** Jumlah nama lain yang tidak ikut ditampilkan di `kurang`. */
  kurangSisa?: number;
  catatan?: string;
}

export interface ItemProgres extends ItemMentah {
  /** false = modul pengisi item ini belum dibangun: tidak dihitung ke persen. */
  tersedia: boolean;
  /** 0..100 */
  persen: number;
}

export interface TahapProgres {
  tahap: number;
  nama: string;
  status: StatusTahap;
  /** null = tidak ada target yang bisa dihitung (TIDAK_ADA_TARGET / MENYUSUL). */
  persen: number | null;
  items: ItemProgres[];
  /** Jumlah file terunggah pada jenis dokumen tahap ini (info, termasuk dokumen opsional). */
  jumlah_file: number;
}

export interface ProgresKegiatan {
  kegiatan_id: string;
  tahap: TahapProgres[];
  /** Rata-rata persen tahap yang punya persen; null bila tidak ada. */
  persen_total: number | null;
  /** Jumlah tahap berstatus BELUM atau SEBAGIAN (yang perlu diisi). */
  perlu_perhatian: number;
}

/**
 * Item yang modul pengisinya sudah ada. Kode yang tidak tercantum dianggap tersedia (mis. `DOK_T1`..`DOK_T5`).
 * SAAT MODUL SELESAI, ubah nilainya menjadi true (satu baris), mis. P4.1 -> T2_PENUGASAN.
 */
export const MODUL_TERSEDIA: Record<string, boolean> = {
  T2_PENUGASAN: true, // P4.1 (selesai)
  T2_ST: true, // P4.2 (per orang) + P4.3 (lampiran) selesai
  T2_SAMPEL: true, // P4.4 (selesai)
  T3_SAMPEL: true, // P5.1 (selesai)
  T3_FOTO: true, // P5.2 (selesai)
  T4_LAPORAN: true, // P6.1
  T4_DISETUJUI: true, // P6.5 (selesai)
  T4_REKAP: true, // P6.5 (selesai)
  T5_NILAI: true, // P7.1 (selesai)
  T5_KETUA: true,
  T5_SUPERVISI: true, // P7.1 (selesai)
};

export function itemTersedia(kode: string): boolean {
  return MODUL_TERSEDIA[kode] !== false;
}

/** Pecahan 0..1 untuk satu item. total = 0 dihitung 0 (target belum ada). */
export function pecahanItem(i: Pick<ItemMentah, "selesai" | "total">): number {
  if (!(i.total > 0)) return 0;
  const f = i.selesai / i.total;
  return Math.max(0, Math.min(1, f));
}

export function persenItem(i: Pick<ItemMentah, "selesai" | "total">): number {
  const f = pecahanItem(i);
  if (f >= 1) return 100;
  if (f <= 0) return 0;
  return Math.max(1, Math.min(99, Math.round(f * 100)));
}

export function hitungTahap(tahap: number, nama: string, mentah: ItemMentah[], jumlahFile: number): TahapProgres {
  const items: ItemProgres[] = mentah.map((m) => ({ ...m, tersedia: itemTersedia(m.kode), persen: persenItem(m) }));
  const dihitung = items.filter((i) => i.tersedia);

  if (items.length === 0) return { tahap, nama, status: "TIDAK_ADA_TARGET", persen: null, items, jumlah_file: jumlahFile };
  if (dihitung.length === 0) return { tahap, nama, status: "MENYUSUL", persen: null, items, jumlah_file: jumlahFile };

  const lengkap = dihitung.every((i) => i.total > 0 && i.selesai >= i.total);
  if (lengkap) return { tahap, nama, status: "LENGKAP", persen: 100, items, jumlah_file: jumlahFile };

  const rata = dihitung.reduce((s, i) => s + pecahanItem(i), 0) / dihitung.length;
  const persen = rata <= 0 ? 0 : Math.max(1, Math.min(99, Math.round(rata * 100)));
  return { tahap, nama, status: persen === 0 ? "BELUM" : "SEBAGIAN", persen, items, jumlah_file: jumlahFile };
}

export function ringkasKegiatan(kegiatanId: string, tahap: TahapProgres[]): ProgresKegiatan {
  const berpersen = tahap.filter((t) => t.persen !== null);
  const persenTotal = berpersen.length
    ? (() => {
        const rata = berpersen.reduce((s, t) => s + (t.persen as number), 0) / berpersen.length;
        const bulat = Math.round(rata);
        return berpersen.every((t) => t.status === "LENGKAP") ? 100 : Math.min(99, bulat);
      })()
    : null;
  return {
    kegiatan_id: kegiatanId,
    tahap,
    persen_total: persenTotal,
    perlu_perhatian: tahap.filter((t) => t.status === "BELUM" || t.status === "SEBAGIAN").length,
  };
}

export const NAMA_STATUS_TAHAP: Record<StatusTahap, string> = {
  LENGKAP: "Lengkap",
  SEBAGIAN: "Sebagian",
  BELUM: "Belum diisi",
  TIDAK_ADA_TARGET: "Tanpa target",
  MENYUSUL: "Menyusul",
};

/** 11.4 — Label singkat sesi untuk pilihan unggah dan daftar kekurangan. */
export function labelSesi(s: { gelombang: string; kelas: string; lokasi: string; tgl_mulai: string | null; tgl_selesai: string | null }): string {
  return (
    [
      s.gelombang && `Gel. ${s.gelombang}`,
      s.kelas && `Kelas ${s.kelas}`,
      s.lokasi,
      s.tgl_mulai && formatTanggalKegiatan(s.tgl_mulai, s.tgl_selesai ?? s.tgl_mulai),
    ].filter(Boolean).join(", ") || "Sesi pertama"
  );
}

/* ------------------------------------------------------------------ */
/* Pembangun progres satu kegiatan dari data mentah (murni, bisa diuji) */
/* ------------------------------------------------------------------ */

export interface JenisRingkas {
  jenis_id: string;
  tipe_kegiatan: string;
  tahap: number;
  nama_dokumen: string;
  is_wajib: boolean;
}

export interface DataProgres {
  kegiatanId: string;
  tipe: "RAPAT_RUTIN" | "LAPANGAN";
  wajibFoto: boolean;
  /** Seluruh baris master_jenis_upload (difilter tipe/tahap di dalam). */
  jenis: JenisRingkas[];
  /** jenis_id dari tiap baris dokumen_kegiatan milik kegiatan ini (boleh berulang). */
  dokumenJenisIds: string[];
  /** 11.4 — sesi pelatihan urut (pertama = paling awal) dan sesi tiap dokumen; null = sesi pertama. */
  sesiPelatihan?: { sesi_id: string; label: string }[];
  dokumenSesi?: { jenis_id: string; sesi_id: string | null }[];
  /** Jumlah baris surat_tugas. */
  stJumlah: number;
  tugas: { tugas_id: string; user_id: string; pengawas_id: string | null; max_perjadin: number | null; asn?: boolean; /** 13.1: sisa jatah ditandai tidak terealisasi. */ sisaDitutup?: boolean }[];
  sampel: { sampel_id: string; jenis_sampel: string; status_sampel: string; menggantikan_sampel_id: string | null }[];
  /** sampel_id yang punya minimal 1 foto (hanya perlu diisi bila wajibFoto). */
  sampelDenganFoto: Set<string>;
  laporan: { tugas_id: string; status_laporan: string }[];
  /** Jumlah dokumen_spj ber-kode REKAP_TRANSLOK. */
  rekapJumlah: number;
  nilai: { dinilai_id: string; kategori: string; penilai_id: string }[];
  /** user_id Ketua Tim kegiatan. */
  ketua: string[];
}

const TANGANI = new Set(["BERHASIL", "NON_RESPON"]);
const MAKS_NAMA_KURANG = 8;

/**
 * P7.1 — user_id yang dinilai sebagai petugas: semua yang ditugaskan, kecuali yang hanya berperan
 * sebagai pengawas (ia disupervisi, bukan dinilai). Pengawas yang juga punya pengawas tetap dihitung.
 */
export function daftarPetugasDinilai(tugas: { user_id: string; pengawas_id: string | null; asn?: boolean }[]): string[] {
  const asn = new Set(tugas.filter((t) => t.asn).map((t) => t.user_id)); // PN.2: ASN tidak dinilai
  const pengawas = new Set(tugas.map((t) => t.pengawas_id).filter(Boolean));
  const binaan = new Set(tugas.filter((t) => t.pengawas_id).map((t) => t.user_id));
  return [...new Set(tugas.map((t) => t.user_id))].filter((u) => !asn.has(u) && (binaan.has(u) || !pengawas.has(u)));
}

/** Sampel UTAMA yang menjadi penyebut (TIDAK_DIGUNAKAN dikecualikan) + status "sudah ditangani". */
export function analisisSampel(sampel: DataProgres["sampel"]) {
  const pengganti = new Map<string, DataProgres["sampel"]>();
  for (const s of sampel) {
    if (s.jenis_sampel === "CADANGAN" && s.menggantikan_sampel_id) {
      const arr = pengganti.get(s.menggantikan_sampel_id) ?? [];
      arr.push(s);
      pengganti.set(s.menggantikan_sampel_id, arr);
    }
  }
  const utama = sampel.filter((s) => s.jenis_sampel === "UTAMA" && s.status_sampel !== "TIDAK_DIGUNAKAN");
  let ditangani = 0;
  const idBerhasil: string[] = []; // sampel final (utama / penggantinya) berstatus BERHASIL
  for (const u of utama) {
    const cad = (pengganti.get(u.sampel_id) ?? []).filter((c) => TANGANI.has(c.status_sampel));
    if (TANGANI.has(u.status_sampel) || (u.status_sampel === "DIGANTI" && cad.length > 0)) ditangani++;
    if (u.status_sampel === "BERHASIL") idBerhasil.push(u.sampel_id);
    else if (u.status_sampel === "DIGANTI") {
      const ok = cad.find((c) => c.status_sampel === "BERHASIL");
      if (ok) idBerhasil.push(ok.sampel_id);
    }
  }
  return { totalUtama: utama.length, ditangani, idBerhasil };
}

function itemDokumenWajib(d: DataProgres, tahap: number): ItemMentah | null {
  const wajib = d.jenis.filter(
    (j) => Number(j.tahap) === tahap && j.is_wajib && (j.tipe_kegiatan === d.tipe || j.tipe_kegiatan === "SEMUA"),
  );
  if (wajib.length === 0) return null;
  // 11.4: pelatihan lebih dari satu sesi -> dokumen wajib diminta di tiap sesi. Opsional tidak dihitung.
  const sesi = tahap === 1 && (d.sesiPelatihan?.length ?? 0) > 1 ? d.sesiPelatihan! : null;
  let total = wajib.length;
  let kurang: string[];
  if (sesi) {
    const ada = new Set((d.dokumenSesi ?? []).map((x) => `${x.jenis_id}|${x.sesi_id ?? sesi[0].sesi_id}`));
    total *= sesi.length;
    kurang = sesi.flatMap((s) => wajib.filter((j) => !ada.has(`${j.jenis_id}|${s.sesi_id}`)).map((j) => `${j.nama_dokumen} (${s.label})`));
  } else {
    const ada = new Set(d.dokumenJenisIds);
    kurang = wajib.filter((j) => !ada.has(j.jenis_id)).map((j) => j.nama_dokumen);
  }
  return {
    kode: `DOK_T${tahap}`,
    label: "Dokumen wajib diunggah",
    selesai: total - kurang.length,
    total,
    kurang: kurang.slice(0, MAKS_NAMA_KURANG),
    kurangSisa: Math.max(0, kurang.length - MAKS_NAMA_KURANG),
  };
}

function jumlahFileTahap(d: DataProgres, tahap: number): number {
  const idTahap = new Set(
    d.jenis
      .filter((j) => Number(j.tahap) === tahap && (j.tipe_kegiatan === d.tipe || j.tipe_kegiatan === "SEMUA"))
      .map((j) => j.jenis_id),
  );
  return d.dokumenJenisIds.filter((id) => idTahap.has(id)).length;
}

function biner(kode: string, label: string, ada: boolean, catatan?: string): ItemMentah {
  return { kode, label, selesai: ada ? 1 : 0, total: 1, catatan };
}

export function bangunProgresKegiatan(d: DataProgres, namaTahap: (t: number) => string): ProgresKegiatan {
  const daftarTahap = d.tipe === "LAPANGAN" ? [1, 2, 3, 4, 5] : [1];
  const hasil: TahapProgres[] = [];

  const tugasPetugas = new Set(daftarPetugasDinilai(d.tugas));
  const asn = new Set(d.tugas.filter((t) => t.asn).map((t) => t.user_id));
  const pengawas = new Set(d.tugas.map((t) => t.pengawas_id).filter((x): x is string => !!x && !asn.has(x)));
  const laporanKirim = d.laporan.filter((l) => l.status_laporan !== "DRAFT");
  // 13.4: dihitung per perjalanan; yang ditandai tidak diambil keluar dari pembagi.
  const statusPer = new Map<string, string[]>();
  for (const l of d.laporan) statusPer.set(l.tugas_id, [...(statusPer.get(l.tugas_id) ?? []), l.status_laporan]);
  const perjalanan = { jatah: 0, kirim: 0, tidak: 0 };
  for (const t of d.tugas) {
    const r = hitungRekapPerjalanan(Number(t.max_perjadin ?? 0), statusPer.get(t.tugas_id) ?? [], !!t.sisaDitutup);
    perjalanan.jatah += r.jatah;
    perjalanan.kirim += r.kirim;
    perjalanan.tidak += r.tidak;
  }
  const harusDilapor = perjalanan.jatah - perjalanan.tidak;

  for (const t of daftarTahap) {
    const items: ItemMentah[] = [];
    const dok = itemDokumenWajib(d, t);
    if (dok) items.push(dok);

    if (t === 2) {
      items.push(biner("T2_PENUGASAN", "Penugasan petugas dibuat", d.tugas.length > 0, `${d.tugas.length} penugasan`));
      items.push(biner("T2_ST", "Surat tugas dibuat", d.stJumlah > 0, `${d.stJumlah} surat tugas`));
      items.push(biner("T2_SAMPEL", "Sampel lapangan diimpor", d.sampel.length > 0, `${d.sampel.length} sampel`));
    }

    if (t === 3) {
      const a = analisisSampel(d.sampel);
      items.push({
        kode: "T3_SAMPEL",
        label: "Sampel utama selesai (termasuk non-respon)",
        selesai: a.ditangani,
        total: a.totalUtama,
        catatan: a.totalUtama === 0 ? "Belum ada sampel" : undefined,
      });
      if (d.wajibFoto) {
        const denganFoto = a.idBerhasil.filter((id) => d.sampelDenganFoto.has(id)).length;
        items.push({
          kode: "T3_FOTO",
          label: "Foto sampel berhasil terunggah",
          selesai: denganFoto,
          total: a.idBerhasil.length,
          catatan: a.idBerhasil.length === 0 ? "Belum ada sampel berhasil" : undefined,
        });
      }
    }

    if (t === 4) {
      if (perjalanan.jatah > 0 || d.tugas.length === 0) {
        const semuaDitutup = perjalanan.jatah > 0 && harusDilapor === 0;
        items.push({
          kode: "T4_LAPORAN",
          label: "Perjalanan sudah dilaporkan",
          selesai: semuaDitutup ? 1 : perjalanan.kirim,
          total: semuaDitutup ? 1 : harusDilapor,
          catatan: d.tugas.length === 0 ? "Belum ada penugasan" : perjalanan.tidak > 0 ? `${perjalanan.tidak} perjalanan tidak diambil` : undefined,
        });
      }
      if (laporanKirim.length > 0) {
        items.push({
          kode: "T4_DISETUJUI",
          label: "Laporan perjadin disetujui",
          selesai: laporanKirim.filter((l) => l.status_laporan === "DISETUJUI").length,
          total: laporanKirim.length,
        });
      }
      if (harusDilapor > 0 || laporanKirim.length > 0) {
        items.push(biner("T4_REKAP", "Rekap Translok dibuat", d.rekapJumlah > 0));
      }
    }

    if (t === 5) {
      // Lengkap bila tiap Pengawas menilai binaannya DAN Ketua Tim menilai semua petugas serta pengawas.
      const ketua = new Set(d.ketua);
      const sudah = (kategori: string, id: string, oleh: Set<string | null>) =>
        d.nilai.some((n) => n.kategori === kategori && n.dinilai_id === id && oleh.has(n.penilai_id));
      const pml = (id: string) => new Set(d.tugas.filter((x) => x.user_id === id && x.pengawas_id && x.pengawas_id !== id).map((x) => x.pengawas_id));
      const binaan = [...tugasPetugas].filter((id) => pml(id).size > 0);
      if (binaan.length > 0) {
        items.push({ kode: "T5_NILAI", label: "Petugas dinilai Pengawas", selesai: binaan.filter((id) => sudah("PENILAIAN", id, pml(id))).length, total: binaan.length });
      }
      items.push({
        kode: "T5_KETUA",
        label: "Petugas dinilai Ketua Tim",
        selesai: [...tugasPetugas].filter((id) => sudah("PENILAIAN", id, ketua)).length,
        total: tugasPetugas.size,
        catatan: tugasPetugas.size === 0 ? "Belum ada penugasan" : undefined,
      });
      if (pengawas.size > 0) {
        items.push({ kode: "T5_SUPERVISI", label: "Pengawas dinilai Ketua Tim", selesai: [...pengawas].filter((id) => sudah("SUPERVISI", id, ketua)).length, total: pengawas.size });
      }
    }

    hasil.push(hitungTahap(t, namaTahap(t), items, jumlahFileTahap(d, t)));
  }
  return ringkasKegiatan(d.kegiatanId, hasil);
}
