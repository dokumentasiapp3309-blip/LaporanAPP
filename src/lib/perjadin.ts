// P6.1/P6.1b — Logika MURNI laporan perjalanan dinas (aman dipakai di client & server).
// Tanpa import server. Aturan: Bagian 2 butir 10 & 20, Bagian 4 butir 17/18/18b/18c.
// P6.5: alur verifikasi (SETUJUI/REVISI + catatan_verifikasi): AKSI_VERIFIKASI, periksaVerifikasi, periksaHakVerifikasi, aksiVerifikasiTersedia.
// P6.1b (Aturan 20): petugas TIDAK lagi mengisi judul, lokasi teks, kendaraan dinas, no_spd/tgl_spd/tgl_kwitansi;
// desa tujuan wajib; tgl_kembali opsional (default = tgl_berangkat).

export const STATUS_LAPORAN = ["DRAFT", "DIAJUKAN", "DISETUJUI", "REVISI"] as const;
export type StatusLaporan = (typeof STATUS_LAPORAN)[number];
export const NAMA_STATUS_LAPORAN: Record<StatusLaporan, string> = {
  DRAFT: "Draf",
  DIAJUKAN: "Menunggu persetujuan",
  DISETUJUI: "Disetujui",
  REVISI: "Perlu revisi",
};

export const MAKS_FOTO_PERJADIN = 5;
export const MAKS_BUTIR_PERJADIN = 30;
export const MAKS_LAMA_HARI = 31;
export const MAKS_TEKS_PENDEK = 200;
export const MAKS_URAIAN_BUTIR = 300;

export interface ButirKegiatan {
  jam_mulai: string; // HH:MM
  jam_selesai: string; // HH:MM
  uraian: string;
}

export interface PerjadinInput {
  tgl_berangkat: string;
  tgl_kembali: string; // kosong di input mentah -> sama dengan tgl_berangkat (normalisasiForm)
  kec_asal_id: string | null; // null = default instansi (diisi server)
  kec_tujuan_id: string;
  desa_tujuan_id: string; // wajib, harus anak kec_tujuan_id (dicek server)
  nama_dikunjungi: string;
  kegiatan: ButirKegiatan[];
}

export interface TarifBaris {
  kec_asal_id: string;
  kec_tujuan_id: string;
  tarif_rp: number | string;
  berlaku_mulai?: string | null;
}

const RE_TGL = /^\d{4}-\d{2}-\d{2}$/;
const RE_JAM = /^(\d{2}):(\d{2})(?::\d{2}(?:\.\d+)?)?$/;
const RE_UUID_LONGGAR = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

export function tanggalValid(s: unknown): s is string {
  if (typeof s !== "string" || !RE_TGL.test(s)) return false;
  const [y, m, d] = s.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
}

/** lama_hari = (kembali - berangkat) + 1; null bila tanggal tak valid / terbalik. */
export function hitungLamaHari(berangkat: string, kembali: string): number | null {
  if (!tanggalValid(berangkat) || !tanggalValid(kembali)) return null;
  const a = Date.UTC(+berangkat.slice(0, 4), +berangkat.slice(5, 7) - 1, +berangkat.slice(8, 10));
  const b = Date.UTC(+kembali.slice(0, 4), +kembali.slice(5, 7) - 1, +kembali.slice(8, 10));
  if (b < a) return null;
  return Math.round((b - a) / 86400000) + 1;
}

/** Daftar tanggal ISO inklusif berangkat..kembali; [] bila tak valid/terbalik/lebih dari MAKS_LAMA_HARI. */
export function hariDalamRentang(berangkat: string, kembali: string): string[] {
  const lama = hitungLamaHari(berangkat, kembali);
  if (lama === null || lama > MAKS_LAMA_HARI) return [];
  const awal = Date.UTC(+berangkat.slice(0, 4), +berangkat.slice(5, 7) - 1, +berangkat.slice(8, 10));
  const hasil: string[] = [];
  for (let i = 0; i < lama; i++) hasil.push(new Date(awal + i * 86400000).toISOString().slice(0, 10));
  return hasil;
}

/** Tanggal pada `rentang` yang juga ada di `terpakai` (urutan mengikuti rentang). */
export function tanggalBentrok(rentang: string[], terpakai: string[]): string[] {
  const set = new Set(terpakai.map((x) => String(x).slice(0, 10)));
  return rentang.filter((x) => set.has(x));
}

/** "2026-11-25" -> "25-11-2026". */
function tglPendek(iso: string): string {
  return `${iso.slice(8, 10)}-${iso.slice(5, 7)}-${iso.slice(0, 4)}`;
}

/** Pesan 409 untuk tanggal bentrok (Aturan 20g); menampilkan maks 5 tanggal. */
export function pesanBentrok(tanggal: string[]): string {
  const tampil = tanggal.slice(0, 5).map(tglPendek).join(", ");
  const sisa = tanggal.length > 5 ? ` dan ${tanggal.length - 5} tanggal lain` : "";
  return `Tanggal ${tampil}${sisa} sudah dipakai laporan perjalanan dinas lain milik Anda (satu orang satu transport per hari).`;
}

/** total_biaya = lama_hari x tarif_rp (bilangan bulat). */
export function hitungTotalBiaya(lamaHari: number, tarifRp: number): number {
  return Math.round(lamaHari * tarifRp);
}

/** Tarif terbaru (berlaku_mulai terbesar, tidak melewati hariIni) untuk pasangan asal-tujuan; null bila tak ada. */
export function pilihTarif(rows: TarifBaris[], asal: string, tujuan: string, hariIni?: string): number | null {
  let terbaik: TarifBaris | null = null;
  for (const r of rows) {
    if (r.kec_asal_id !== asal || r.kec_tujuan_id !== tujuan) continue;
    if (hariIni && r.berlaku_mulai && r.berlaku_mulai > hariIni) continue;
    if (!terbaik || (r.berlaku_mulai ?? "") > (terbaik.berlaku_mulai ?? "")) terbaik = r;
  }
  if (!terbaik) return null;
  const n = Number(terbaik.tarif_rp);
  return Number.isFinite(n) ? n : null;
}

/** Nomor perjadin_ke terkecil yang belum terpakai (1..maks); null bila kuota penuh. */
export function nomorBerikut(sudahAda: number[], maks: number): number | null {
  for (let i = 1; i <= maks; i++) if (!sudahAda.includes(i)) return i;
  return null;
}

export function periksaKuota(maks: number, jumlahAda: number, ditutup = false): string | null {
  if (!(maks > 0)) return "Penugasan Anda tidak memerlukan laporan perjalanan dinas.";
  if (ditutup) return "Sisa perjalanan sudah ditandai tidak terealisasi. Minta pengelola membatalkannya bila perlu membuat laporan lagi.";
  if (jumlahAda >= maks) return `Kuota laporan perjalanan dinas sudah penuh (${maks}).`;
  return null;
}

/** 13.1: petugas menutup sisa jatah (jatah = batas maksimum). null = boleh. */
export function periksaTutupSisa(p: { maks: number; statusLaporan: string[]; ditutup: boolean }): string | null {
  if (!(p.maks > 0)) return "Penugasan Anda tidak memerlukan laporan perjalanan dinas.";
  if (p.ditutup) return "Sisa perjalanan sudah ditandai tidak terealisasi.";
  if (p.statusLaporan.length >= p.maks) return "Tidak ada sisa perjalanan.";
  if (p.statusLaporan.some(bolehUbahLaporan)) return "Ajukan dulu laporan yang masih Draf/Revisi (laporan Draf juga bisa dihapus).";
  return null;
}

/** 13.4: rekap per perjalanan. kirim + tidak + belum selalu = jatah; Draf/Revisi masuk "belum". */
export interface RekapPerjalanan {
  jatah: number;
  kirim: number;
  tidak: number;
  belum: number;
  draf: number;
  revisi: number;
}

export function hitungRekapPerjalanan(maks: number, statusLaporan: string[], ditutup: boolean): RekapPerjalanan {
  const n = statusLaporan.length;
  const jatah = Math.max(maks > 0 ? maks : 0, n);
  const kirim = statusLaporan.filter((s) => s === "DIAJUKAN" || s === "DISETUJUI").length;
  const tidak = ditutup ? jatah - n : 0;
  return {
    jatah,
    kirim,
    tidak,
    belum: jatah - kirim - tidak,
    draf: statusLaporan.filter((s) => s === "DRAFT").length,
    revisi: statusLaporan.filter((s) => s === "REVISI").length,
  };
}

export const urlFotoPerjadin = (kegiatanId: string, perjadinId: string, fotoId: string) =>
  `/api/kegiatan/${kegiatanId}/perjadin/foto?perjadin_id=${perjadinId}&lihat=${fotoId}`;

export interface MasaTugas {
  mulai: string | null;
  selesai: string | null;
}

/** Perjalanan harus di dalam masa tugas dan tidak di masa depan. Batas yang kosong dilewati. null = boleh. */
export function periksaTanggalTugas(berangkat: string, kembali: string, masa: MasaTugas, hariIni: string): string | null {
  if (kembali > hariIni) return "Tanggal perjalanan tidak boleh di masa depan.";
  if ((masa.mulai && berangkat < masa.mulai) || (masa.selesai && kembali > masa.selesai)) {
    const rentang = [masa.mulai && `mulai ${tglPendek(masa.mulai)}`, masa.selesai && `sampai ${tglPendek(masa.selesai)}`].filter(Boolean).join(" ");
    return `Tanggal perjalanan harus di dalam masa tugas Anda (${rentang}).`;
  }
  return null;
}

/** Tarif yang berlaku pada tanggal berangkat; bila semua tarif dibuat sesudahnya, pakai yang paling awal. */
export function tarifBerangkat(rows: TarifBaris[], asal: string, tujuan: string, berangkat: string): number | null {
  const pas = pilihTarif(rows, asal, tujuan, berangkat);
  if (pas !== null) return pas;
  const awal = rows
    .filter((r) => r.kec_asal_id === asal && r.kec_tujuan_id === tujuan)
    .sort((a, b) => (a.berlaku_mulai ?? "").localeCompare(b.berlaku_mulai ?? ""))[0];
  return awal ? pilihTarif([awal], asal, tujuan) : null;
}

export function bolehUbahLaporan(status: string): boolean {
  return status === "DRAFT" || status === "REVISI";
}

export const MIN_FOTO_PERJADIN = 2;

export function periksaAjukan(p: { status: string; jumlahFoto: number; jumlahButir: number }): string | null {
  if (!bolehUbahLaporan(p.status)) return "Laporan ini tidak bisa diajukan pada status sekarang.";
  if (p.jumlahButir < 1) return "Isi minimal 1 butir kegiatan berjam.";
  if (p.jumlahFoto < MIN_FOTO_PERJADIN) return `Unggah minimal ${MIN_FOTO_PERJADIN} foto dokumentasi.`;
  if (p.jumlahFoto > MAKS_FOTO_PERJADIN) return `Foto maksimal ${MAKS_FOTO_PERJADIN}.`;
  return null;
}

/** "08:00:00" -> "08:00"; null bila bukan jam valid. */
export function normJam(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const m = RE_JAM.exec(v.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const mn = Number(m[2]);
  if (h > 23 || mn > 59) return null;
  return `${m[1]}:${m[2]}`;
}

function teks(v: unknown, maks: number): string {
  if (typeof v !== "string") return "";
  return v.replace(/\s+/g, " ").trim().slice(0, maks + 1); // +1 agar pelanggaran panjang terdeteksi
}

export function normalisasiForm(raw: unknown): PerjadinInput {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const berangkat = teks(o.tgl_berangkat, 10);
  const butirRaw = Array.isArray(o.kegiatan) ? o.kegiatan : [];
  return {
    tgl_berangkat: berangkat,
    tgl_kembali: teks(o.tgl_kembali, 10) || berangkat, // Aturan 20b: default 1 hari
    kec_asal_id: teks(o.kec_asal_id, 40) || null,
    kec_tujuan_id: teks(o.kec_tujuan_id, 40),
    desa_tujuan_id: teks(o.desa_tujuan_id, 40),
    nama_dikunjungi: teks(o.nama_dikunjungi, MAKS_TEKS_PENDEK),
    kegiatan: butirRaw.slice(0, MAKS_BUTIR_PERJADIN + 1).map((b) => {
      const x = (b && typeof b === "object" ? b : {}) as Record<string, unknown>;
      return {
        jam_mulai: normJam(x.jam_mulai) ?? (typeof x.jam_mulai === "string" ? x.jam_mulai.trim() : ""),
        jam_selesai: normJam(x.jam_selesai) ?? (typeof x.jam_selesai === "string" ? x.jam_selesai.trim() : ""),
        uraian: teks(x.uraian, MAKS_URAIAN_BUTIR),
      };
    }),
  };
}

export function galatPerjalanan(f: PerjadinInput): string[] {
  const e: string[] = [];
  if (!tanggalValid(f.tgl_berangkat)) e.push("Tanggal berangkat tidak valid.");
  if (!tanggalValid(f.tgl_kembali)) e.push("Tanggal kembali tidak valid.");
  if (tanggalValid(f.tgl_berangkat) && tanggalValid(f.tgl_kembali)) {
    const lama = hitungLamaHari(f.tgl_berangkat, f.tgl_kembali);
    if (lama === null) e.push("Tanggal kembali tidak boleh sebelum tanggal berangkat.");
    else if (lama > MAKS_LAMA_HARI) e.push(`Lama perjalanan maksimal ${MAKS_LAMA_HARI} hari.`);
  }
  if (f.kec_asal_id && !RE_UUID_LONGGAR.test(f.kec_asal_id)) e.push("Kecamatan asal tidak valid.");
  if (!f.kec_tujuan_id) e.push("Pilih kecamatan tujuan.");
  else if (!RE_UUID_LONGGAR.test(f.kec_tujuan_id)) e.push("Kecamatan tujuan tidak valid.");
  if (!f.desa_tujuan_id) e.push("Pilih desa tujuan.");
  else if (!RE_UUID_LONGGAR.test(f.desa_tujuan_id)) e.push("Desa tujuan tidak valid.");
  return e;
}

export function galatKegiatan(f: PerjadinInput): string[] {
  const e: string[] = [];
  if (!f.nama_dikunjungi) e.push("Nama pihak yang dikunjungi wajib diisi.");
  else if (f.nama_dikunjungi.length > MAKS_TEKS_PENDEK) e.push(`Nama yang dikunjungi maksimal ${MAKS_TEKS_PENDEK} karakter.`);
  if (f.kegiatan.length < 1) e.push("Isi minimal 1 butir kegiatan berjam.");
  if (f.kegiatan.length > MAKS_BUTIR_PERJADIN) e.push(`Butir kegiatan maksimal ${MAKS_BUTIR_PERJADIN}.`);
  f.kegiatan.slice(0, MAKS_BUTIR_PERJADIN).forEach((b, i) => {
    const n = i + 1;
    const m = normJam(b.jam_mulai);
    const s = normJam(b.jam_selesai);
    if (!m || !s) e.push(`Butir ${n}: jam mulai/selesai tidak valid.`);
    else if (s <= m) e.push(`Butir ${n}: jam selesai harus setelah jam mulai.`);
    if (!b.uraian) e.push(`Butir ${n}: uraian wajib diisi.`);
    else if (b.uraian.length > MAKS_URAIAN_BUTIR) e.push(`Butir ${n}: uraian maksimal ${MAKS_URAIAN_BUTIR} karakter.`);
  });
  return e;
}

/** Galat untuk satu langkah formulir (0 perjalanan, 1 kegiatan berjam); langkah lain (foto, tinjau) tanpa galat. */
export function galatLangkah(langkah: number, raw: unknown): string | null {
  const f = normalisasiForm(raw);
  const e = langkah === 0 ? galatPerjalanan(f) : langkah === 1 ? galatKegiatan(f) : [];
  return e[0] ?? null;
}

export type HasilValidasi = { ok: true; data: PerjadinInput } | { ok: false; errors: string[] };

export function validatePerjadinInput(raw: unknown): HasilValidasi {
  const f = normalisasiForm(raw);
  const errors = [...galatPerjalanan(f), ...galatKegiatan(f)];
  return errors.length ? { ok: false, errors } : { ok: true, data: f };
}

// ---------------------------------------------------------------- P6.5: verifikasi laporan

export const AKSI_VERIFIKASI = ["SETUJUI", "REVISI"] as const;
export type AksiVerifikasi = (typeof AKSI_VERIFIKASI)[number];
export const MAKS_CATATAN_VERIFIKASI = 500;
export const MIN_CATATAN_REVISI = 3;

export function aksiVerifikasiValid(x: unknown): x is AksiVerifikasi {
  return typeof x === "string" && (AKSI_VERIFIKASI as readonly string[]).includes(x);
}

/** Status hasil verifikasi: SETUJUI -> DISETUJUI, REVISI -> REVISI. */
export function statusSetelahVerifikasi(aksi: AksiVerifikasi): StatusLaporan {
  return aksi === "SETUJUI" ? "DISETUJUI" : "REVISI";
}

/** Catatan verifikasi dirapikan seperti isian teks lain (spasi tunggal); lebih dari MAKS terdeteksi (+1 karakter). */
export function normalisasiCatatan(v: unknown): string {
  return teks(v, MAKS_CATATAN_VERIFIKASI);
}

/**
 * PN.1: hak memverifikasi hanya pengelola (Operator/Ketua Tim/Admin, bukan Viewer); Pengawas tidak lagi memverifikasi.
 * Keputusan PN.1 (revisi): pengelola boleh memverifikasi laporan miliknya sendiri.
 */
export function periksaHakVerifikasi(i: { uidPemanggil: string; uidPemilik: string; pengelola: boolean }): string | null {
  if (!i.pengelola) return "Hanya Operator/Ketua Tim/Admin yang boleh memverifikasi laporan.";
  return null;
}

export interface GalatVerifikasi {
  /** 403 = tidak berhak pada status ini; 409 = status laporan tidak memungkinkan; 422 = catatan tidak valid. */
  kode: 403 | 409 | 422;
  pesan: string;
}

/**
 * Aturan transisi: DIAJUKAN -> DISETUJUI | REVISI. DISETUJUI hanya bisa dikembalikan ke REVISI oleh pengelola
 * (koreksi persetujuan keliru). DRAFT/REVISI (`bolehUbahLaporan`) = masih di tangan petugas, belum bisa diverifikasi.
 * REVISI wajib catatan (>= MIN_CATATAN_REVISI karakter); catatan maksimal MAKS_CATATAN_VERIFIKASI. null = boleh.
 */
export function periksaVerifikasi(p: { status: string; aksi: AksiVerifikasi; catatan: string; pengelola: boolean }): GalatVerifikasi | null {
  if (p.status === "DISETUJUI") {
    if (p.aksi === "SETUJUI") return { kode: 409, pesan: "Laporan ini sudah disetujui." };
    if (!p.pengelola) return { kode: 403, pesan: "Laporan yang sudah disetujui hanya dapat dikembalikan untuk revisi oleh Ketua Tim/Operator." };
  } else if (bolehUbahLaporan(p.status)) {
    return {
      kode: 409,
      pesan: p.status === "DRAFT" ? "Laporan masih Draf: petugas belum mengajukannya." : "Laporan sedang direvisi petugas; tunggu sampai diajukan kembali.",
    };
  } else if (p.status !== "DIAJUKAN") {
    return { kode: 409, pesan: "Status laporan tidak dikenal." };
  }
  if (p.catatan.length > MAKS_CATATAN_VERIFIKASI) return { kode: 422, pesan: `Catatan maksimal ${MAKS_CATATAN_VERIFIKASI} karakter.` };
  if (p.aksi === "REVISI" && p.catatan.length < MIN_CATATAN_REVISI) {
    return { kode: 422, pesan: `Catatan revisi wajib diisi (minimal ${MIN_CATATAN_REVISI} karakter) agar petugas tahu bagian yang harus diperbaiki.` };
  }
  return null;
}

/** Aksi yang boleh ditekan pemanggil untuk satu laporan (kosong = tidak ada tombol); dipakai GET untuk UI. */
export function aksiVerifikasiTersedia(i: {
  status: string;
  uidPemanggil: string;
  uidPemilik: string;
  pengelola: boolean;
  arsip: boolean;
}): AksiVerifikasi[] {
  if (i.arsip || periksaHakVerifikasi(i)) return [];
  return AKSI_VERIFIKASI.filter((aksi) => !periksaVerifikasi({ status: i.status, aksi, catatan: "x".repeat(MIN_CATATAN_REVISI), pengelola: i.pengelola }));
}
