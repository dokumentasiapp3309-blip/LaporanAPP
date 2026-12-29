// P6.1/P6.1b — Laporan perjalanan dinas (laporan_perjadin + perjadin_kegiatan + perjadin_hari). Aturan 20 (Bagian 2).
// GET (daftar sesuai hak + kuota + opsi form: desa, tanggal_terpakai, kegiatan) / POST (buat DRAFT) / PUT (ubah)
// / PATCH {aksi:"AJUKAN"} (memesan perjadin_hari; 409 bila tanggal bentrok) / DELETE (draf: pemilik; status lain: Admin/Ketua Tim kegiatan).
// tarif_rp/total_biaya hanya dikirim ke pengelola. no_spd/tgl_spd/tgl_kwitansi bukan isian petugas.
// P6.1d: PATCH {aksi:"NOMOR_SPD", items:[{perjadin_id, no_spd, tgl_spd, tgl_kwitansi}]} (1..20 item) khusus pengelola (Ketua Tim/Operator/Admin).
//  UI.3: `seragam: true` = satu nomor & tanggal SPD untuk semua laporan (nomor boleh sama).
// P6.5: PATCH {aksi:"SETUJUI"|"REVISI", perjadin_id, catatan_verifikasi?} = verifikasi laporan DIAJUKAN oleh pengelola (PN.1)
//  (REVISI wajib catatan; DISETUJUI -> REVISI hanya pengelola; laporan sendiri boleh). GET items memuat `aksi_verifikasi[]`.
// 13.1: PATCH {aksi:"TUTUP_SISA"} (petugas: sisa jatah tidak terealisasi) / {aksi:"BATAL_TUTUP", tugas_id} (pengelola).
//  Ditutup = POST laporan baru ditolak 409. GET: kuota{ditutup_at, tidak_terealisasi, bisa_tutup, alasan_tutup}.
// 13.4: GET rekap{jatah,kirim,tidak,belum,petugas[]} per perjalanan (pemantau saja).
// Tanpa `export const dynamic` (lihat Bagian 10, cacheComponents).
import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase";
import { tautanBerkas } from "@/lib/berkas";
import { ambilSemua, potong } from "@/lib/supabase-util";
import { trashDriveFile } from "@/lib/drive";
import { RE_UUID } from "@/lib/validators";
import { ambilSesi, ambilKonteksPerjadin, ambilKegiatanLaporanSaya, galat, type KonteksPerjadin } from "@/lib/perjadin-akses";
import {
  validatePerjadinInput,
  hitungLamaHari,
  hitungTotalBiaya,
  tarifBerangkat,
  periksaTanggalTugas,
  nomorBerikut,
  periksaKuota,
  periksaTutupSisa,
  hitungRekapPerjalanan,
  type RekapPerjalanan,
  bolehUbahLaporan,
  periksaAjukan,
  aksiVerifikasiValid,
  aksiVerifikasiTersedia,
  normalisasiCatatan,
  periksaHakVerifikasi,
  periksaVerifikasi,
  statusSetelahVerifikasi,
  type AksiVerifikasi,
  normJam,
  urlFotoPerjadin,
  hariDalamRentang,
  tanggalBentrok,
  pesanBentrok,
  type PerjadinInput,
  type TarifBaris,
} from "@/lib/perjadin";
import { hariIniWIB } from "@/lib/tanggal";
import { catatAudit, ipDari } from "@/lib/audit";

type Params = { params: Promise<{ id: string }> };
type Sb = ReturnType<typeof getSupabaseAdmin>;

const KOLOM_LAPORAN =
  "perjadin_id, kegiatan_id, tugas_id, user_id, perjadin_ke, no_spd, tgl_spd, tgl_kwitansi, tgl_berangkat, tgl_kembali, lama_hari, kec_asal_id, kec_tujuan_id, desa_tujuan_id, tarif_rp, total_biaya, nama_dikunjungi, status_laporan, catatan_verifikasi, created_at";

const PESAN_MIGRASI = "Skema database belum diperbarui. Jalankan migrations/p6-1b-revisi-perjadin.sql di Supabase SQL Editor.";

const PESAN_MIGRASI_SISA = "Skema database belum diperbarui. Jalankan migrations/p8-6-sisa-perjadin.sql di Supabase SQL Editor.";

/** 13.1: waktu sisa jatah ditutup. galat = kolom belum ada / gagal baca. */
async function bacaDitutup(sb: Sb, tugasId: string): Promise<{ at: string | null; galat: boolean }> {
  const { data, error } = await sb.from("penugasan_petugas").select("sisa_ditutup_at").eq("tugas_id", tugasId).maybeSingle();
  return { at: (data?.sisa_ditutup_at as string | null | undefined) ?? null, galat: Boolean(error) };
}

const tgl10 = (x: unknown) => String(x ?? "").slice(0, 10);

/** Galat query tidak boleh dianggap "data kosong". */
function cek<T extends { error: { message: string } | null }>(r: T): T {
  if (r.error) throw new Error(r.error.message);
  return r;
}

/** Galat tak terduga -> 500 berbentuk JSON. */
async function aman(label: string, kerja: () => Promise<NextResponse>): Promise<NextResponse> {
  try {
    return await kerja();
  } catch (e) {
    console.error(`[perjadin ${label}]`, e);
    return galat(500, "Gagal membaca/menyimpan data. Coba lagi.");
  }
}

/** Siapkan konteks dari sesi + id; kembalikan respons galat bila gagal. */
async function siap(params: Params["params"]): Promise<{ res: NextResponse } | { k: KonteksPerjadin }> {
  const s = await ambilSesi();
  if ("res" in s) return s;
  const { id } = await params;
  return ambilKonteksPerjadin(s.uid, id);
}

async function ambilLaporanSaya(sb: Sb, k: KonteksPerjadin, perjadinId: unknown) {
  if (typeof perjadinId !== "string" || !RE_UUID.test(perjadinId)) return { res: galat(422, "perjadin_id tidak valid.") };
  const { data } = cek(await sb
    .from("laporan_perjadin")
    .select(KOLOM_LAPORAN)
    .eq("perjadin_id", perjadinId)
    .eq("kegiatan_id", k.kegiatanId)
    .maybeSingle());
  if (!data) return { res: galat(404, "Laporan tidak ditemukan.") };
  if (data.user_id !== k.uid) return { res: galat(403, "Hanya pemilik laporan yang boleh mengubahnya.") };
  return { row: data as Record<string, any> }; // eslint-disable-line @typescript-eslint/no-explicit-any
}

/** Aturan 20a: desa harus ada, anak kecamatan tujuan, dan aktif. `is_aktif` dibaca bila kolomnya ada. */
async function periksaDesa(sb: Sb, data: PerjadinInput): Promise<{ error: NextResponse } | { namaDesa: string }> {
  let d: { kec_id: string; nama_desa: string; is_aktif?: boolean | null } | null = null;
  const a = await sb.from("master_desa").select("desa_id, kec_id, nama_desa, is_aktif").eq("desa_id", data.desa_tujuan_id).maybeSingle();
  if (!a.error) d = a.data;
  else {
    const b = await sb.from("master_desa").select("desa_id, kec_id, nama_desa").eq("desa_id", data.desa_tujuan_id).maybeSingle();
    d = cek(b).data;
  }
  if (!d || d.kec_id !== data.kec_tujuan_id) return { error: galat(422, "Desa tujuan tidak ditemukan atau bukan bagian dari kecamatan tujuan.") };
  if (d.is_aktif === false) return { error: galat(422, "Desa tujuan sudah nonaktif. Pilih desa lain.") };
  return { namaDesa: String(d.nama_desa) };
}

/** Validasi rujukan kecamatan + hitung tarif/lama/total. */
async function hitungBiaya(sb: Sb, data: PerjadinInput) {
  let asal = data.kec_asal_id;
  if (!asal) {
    const { data: ins } = cek(await sb.from("pengaturan_instansi").select("default_kec_asal_id").eq("id", 1).maybeSingle());
    asal = (ins?.default_kec_asal_id as string | null) ?? null;
  }
  if (!asal) return { error: galat(422, "Kecamatan asal belum diisi dan default instansi belum diatur Admin.") };
  const ids = Array.from(new Set([asal, data.kec_tujuan_id]));
  const { data: kec } = cek(await sb.from("master_kecamatan").select("kec_id").in("kec_id", ids).eq("is_aktif", true));
  if ((kec ?? []).length !== ids.length) return { error: galat(422, "Kecamatan asal/tujuan tidak ditemukan atau nonaktif.") };
  const { data: tarifRows, error: eTarif } = await sb
    .from("master_tarif_transport")
    .select("kec_asal_id, kec_tujuan_id, tarif_rp, berlaku_mulai")
    .eq("kec_asal_id", asal)
    .eq("kec_tujuan_id", data.kec_tujuan_id)
    .eq("is_aktif", true);
  if (eTarif) throw new Error(eTarif.message);
  const tarif = tarifBerangkat((tarifRows ?? []) as TarifBaris[], asal, data.kec_tujuan_id, data.tgl_berangkat);
  if (tarif === null) return { error: galat(409, "Tarif transport untuk kecamatan itu belum ada. Minta Admin membuatnya (menu Tarif & Anggaran).") };
  const lama = hitungLamaHari(data.tgl_berangkat, data.tgl_kembali);
  if (lama === null) return { error: galat(422, "Tanggal perjalanan tidak valid.") };
  return { asal, tarif, lama, total: hitungTotalBiaya(lama, tarif) };
}

function barisButir(perjadinId: string, kegiatan: PerjadinInput["kegiatan"]) {
  return kegiatan.map((b, i) => ({
    perjadin_id: perjadinId,
    urutan: i + 1,
    jam_mulai: normJam(b.jam_mulai),
    jam_selesai: normJam(b.jam_selesai),
    uraian: b.uraian,
  }));
}

// ------------------------------------------------ perjadin_hari (Aturan 20g)

/** Tanggal dalam `rentang` yang sudah dipesan laporan LAIN milik `uid` (lintas kegiatan). */
async function bentrokDi(sb: Sb, uid: string, rentang: string[], kecuali?: string): Promise<string[]> {
  if (rentang.length === 0) return [];
  const { data } = cek(await sb.from("perjadin_hari").select("tanggal, perjadin_id").eq("user_id", uid).in("tanggal", rentang));
  const baris = ((data ?? []) as { tanggal: string; perjadin_id: string }[]).filter((r) => r.perjadin_id !== kecuali);
  return tanggalBentrok(rentang, baris.map((r) => tgl10(r.tanggal)));
}

async function hariLaporan(sb: Sb, perjadinId: string): Promise<string[]> {
  const { data } = cek(await sb.from("perjadin_hari").select("tanggal").eq("perjadin_id", perjadinId).order("tanggal"));
  return ((data ?? []) as { tanggal: string }[]).map((r) => tgl10(r.tanggal));
}

const samaIsi = (a: string[], b: string[]) => a.length === b.length && [...a].sort().join("|") === [...b].sort().join("|");

/**
 * Menukar seluruh baris perjadin_hari milik satu laporan. Hapus lalu sisip (sisip banyak-baris atomik; UNIQUE(user_id, tanggal)
 * menolak tanggal yang dipakai laporan lain = "bentrok"). Bila sisip gagal, baris lama dikembalikan (best-effort).
 */
async function tukarHari(sb: Sb, uid: string, perjadinId: string, baru: string[], lama: string[]): Promise<"ok" | "bentrok" | "galat"> {
  const baris = (ts: string[]) => ts.map((t) => ({ user_id: uid, tanggal: t, perjadin_id: perjadinId }));
  const { error: eDel } = await sb.from("perjadin_hari").delete().eq("perjadin_id", perjadinId);
  if (eDel) return "galat";
  if (baru.length === 0) return "ok";
  const { error: eIns } = await sb.from("perjadin_hari").insert(baris(baru));
  if (eIns) {
    if (lama.length) await sb.from("perjadin_hari").insert(baris(lama));
    return (eIns as { code?: string }).code === "23505" ? "bentrok" : "galat";
  }
  return "ok";
}

/** Nominal hanya untuk pengelola (Aturan 20f). */
function nominal(k: KonteksPerjadin, tarif: number, total: number) {
  return k.lihatNominal ? { tarif_rp: tarif, total_biaya: total } : {};
}

type DesaOpsi = { desa_id: string; kec_id: string; kode_desa: string; nama_desa: string };

/** Desa aktif untuk dropdown; bila kolom is_aktif tidak ada / hasil kosong, ulangi tanpa filter. */
async function daftarDesa(sb: Sb): Promise<DesaOpsi[]> {
  const ambil = (aktif: boolean) =>
    ambilSemua<DesaOpsi>((dari, sampai) => {
      const q = sb.from("master_desa").select("desa_id, kec_id, kode_desa, nama_desa");
      return (aktif ? q.eq("is_aktif", true) : q).order("nama_desa").order("desa_id").range(dari, sampai);
    });
  let hasil: DesaOpsi[] = [];
  try {
    hasil = await ambil(true);
  } catch {
    hasil = [];
  }
  return hasil.length ? hasil : ambil(false);
}

// ---------------------------------------------------------------- GET
export async function GET(req: Request, ctx: Params) {
  return aman("GET", () => tanganiGet(req, ctx));
}

async function tanganiGet(req: Request, { params }: Params): Promise<NextResponse> {
  const a = await siap(params);
  if ("res" in a) return a.res;
  const k = a.k;
  const sb = getSupabaseAdmin();

  const lihatBinaan = k.tugasBinaan.length > 0;
  if (!k.lihatSemua && !k.tugasSaya && !lihatBinaan) return galat(403, "Anda tidak punya akses ke laporan kegiatan ini.");

  // ?milik=1 (tab "Laporan saya"): laporan binaan/anggota tidak ikut diambil.
  const milik = new URL(req.url).searchParams.get("milik") === "1";
  const idTugas = [...(k.tugasSaya ? [k.tugasSaya.tugas_id] : []), ...k.tugasBinaan];
  const laporan = await ambilSemua<Record<string, any>>((dari, sampai) => { // eslint-disable-line @typescript-eslint/no-explicit-any
    let q = sb.from("laporan_perjadin").select(KOLOM_LAPORAN).eq("kegiatan_id", k.kegiatanId);
    if (milik) q = q.eq("user_id", k.uid);
    else if (!k.lihatSemua) q = q.in("tugas_id", idTugas);
    return q.order("created_at", { ascending: false }).order("perjadin_id").range(dari, sampai);
  });
  const ids = laporan.map((r) => r.perjadin_id as string);
  // ?ringkas=1 (panel Nomor SPD): tanpa butir, foto, kuota, opsi, dan rekap.
  const ringkas = new URL(req.url).searchParams.get("ringkas") === "1";
  const idsIsi = ringkas ? [] : ids;

  const butirPer = new Map<string, { urutan: number; jam_mulai: string; jam_selesai: string; uraian: string }[]>();
  const fotoPer = new Map<string, { foto_id: string; urutan: number; drive_url: string; thumb_url: string }[]>();
  const idKec = Array.from(new Set(laporan.flatMap((r) => [r.kec_asal_id, r.kec_tujuan_id]).filter(Boolean))) as string[];
  const idDesa = Array.from(new Set(laporan.map((r) => r.desa_tujuan_id).filter(Boolean))) as string[];
  const idUser = Array.from(new Set(laporan.map((r) => r.user_id as string)));
  const namaKec = new Map<string, string>();
  const namaDesa = new Map<string, string>();
  const namaUser = new Map<string, string>();
  // A3: butir, foto, dan nama tidak saling bergantung.
  await Promise.all([
    ...potong(idsIsi, 100).map(async (bagian) => {
      const bt = await ambilSemua<{ perjadin_id: string; urutan: number; jam_mulai: string; jam_selesai: string; uraian: string }>((dari, sampai) =>
        sb.from("perjadin_kegiatan").select("perjadin_id, urutan, jam_mulai, jam_selesai, uraian").in("perjadin_id", bagian).order("perjadin_id").order("urutan").range(dari, sampai),
      );
      for (const b of bt) {
        const arr = butirPer.get(b.perjadin_id) ?? [];
        arr.push({ urutan: b.urutan, jam_mulai: normJam(b.jam_mulai) ?? "", jam_selesai: normJam(b.jam_selesai) ?? "", uraian: b.uraian });
        butirPer.set(b.perjadin_id, arr);
      }
    }),
    ...potong(idsIsi, 100).map(async (bagian) => {
      const { data: ft } = cek(await sb
        .from("perjadin_foto")
        .select("foto_id, perjadin_id, drive_file_id, drive_url, urutan")
        .in("perjadin_id", bagian)
        .order("urutan"));
      for (const f of ft ?? []) {
        const arr = fotoPer.get(f.perjadin_id) ?? [];
        arr.push({ foto_id: f.foto_id, urutan: f.urutan, drive_url: tautanBerkas(k.uid, f.drive_file_id), thumb_url: `${urlFotoPerjadin(k.kegiatanId, f.perjadin_id, f.foto_id)}&ukuran=kecil` });
        fotoPer.set(f.perjadin_id, arr);
      }
    }),
    (async () => {
      if (!idKec.length) return;
      const { data } = cek(await sb.from("master_kecamatan").select("kec_id, nama_kec").in("kec_id", idKec.slice(0, 200)));
      for (const r of data ?? []) namaKec.set(r.kec_id, r.nama_kec);
    })(),
    ...potong(idDesa, 100).map(async (bagian) => {
      const { data } = cek(await sb.from("master_desa").select("desa_id, nama_desa").in("desa_id", bagian));
      for (const r of data ?? []) namaDesa.set(r.desa_id, r.nama_desa);
    }),
    ...(k.lihatSemua || lihatBinaan ? potong(idUser, 100) : []).map(async (bagian) => {
      const { data } = cek(await sb.from("users").select("user_id, nama_lengkap").in("user_id", bagian));
      for (const r of data ?? []) namaUser.set(r.user_id, r.nama_lengkap);
    }),
  ]);

  const items = laporan.map((r) => ({
    perjadin_id: r.perjadin_id,
    perjadin_ke: r.perjadin_ke,
    milik_saya: r.user_id === k.uid,
    petugas_nama: namaUser.get(r.user_id) ?? null,
    no_spd: r.no_spd ?? null,
    tgl_spd: r.tgl_spd ?? null,
    tgl_kwitansi: r.tgl_kwitansi ?? null,
    tgl_berangkat: r.tgl_berangkat,
    tgl_kembali: r.tgl_kembali,
    lama_hari: r.lama_hari,
    kec_asal_id: r.kec_asal_id,
    kec_asal_nama: namaKec.get(r.kec_asal_id) ?? "",
    kec_tujuan_id: r.kec_tujuan_id,
    kec_tujuan_nama: namaKec.get(r.kec_tujuan_id) ?? "",
    desa_tujuan_id: r.desa_tujuan_id ?? null,
    desa_tujuan_nama: namaDesa.get(r.desa_tujuan_id) ?? "",
    ...nominal(k, Number(r.tarif_rp ?? 0), Number(r.total_biaya ?? 0)),
    nama_dikunjungi: r.nama_dikunjungi,
    status_laporan: r.status_laporan,
    catatan_verifikasi: r.catatan_verifikasi ?? null,
    bisa_ubah: r.user_id === k.uid && !k.arsip && bolehUbahLaporan(r.status_laporan),
    aksi_verifikasi: aksiVerifikasiTersedia({
      status: r.status_laporan,
      uidPemanggil: k.uid,
      uidPemilik: r.user_id,
      pengelola: k.pengelola,
      arsip: k.arsip,
    }),
    kegiatan: butirPer.get(r.perjadin_id) ?? [],
    foto: fotoPer.get(r.perjadin_id) ?? [],
  }));

  // Kuota & opsi form hanya untuk pemilik penugasan (bisa menulis).
  const bisaTulis = Boolean(k.tugasSaya) && !k.arsip;
  let kuota: {
    maks: number;
    terpakai: number;
    sisa: number;
    perjadin_ke_berikut: number | null;
    ditutup_at: string | null;
    tidak_terealisasi: number;
    bisa_tutup: boolean;
    alasan_tutup: string | null;
  } | null = null;
  let opsi: unknown = null;
  const muatKuota = async () => {
  if (k.tugasSaya) {
    const [{ data: milik }, tutup] = await Promise.all([
      sb.from("laporan_perjadin").select("perjadin_ke, status_laporan").eq("tugas_id", k.tugasSaya.tugas_id).then(cek),
      bacaDitutup(sb, k.tugasSaya.tugas_id),
    ]);
    const ada = (milik ?? []).map((m: { perjadin_ke: number }) => m.perjadin_ke);
    const maks = k.tugasSaya.max_perjadin;
    const sisa = Math.max(0, maks - ada.length);
    const alasan = periksaTutupSisa({ maks, statusLaporan: (milik ?? []).map((m: { status_laporan: string }) => m.status_laporan), ditutup: Boolean(tutup.at) });
    kuota = {
      maks,
      terpakai: ada.length,
      sisa: tutup.at ? 0 : sisa,
      perjadin_ke_berikut: tutup.at ? null : nomorBerikut(ada, maks),
      ditutup_at: tutup.at,
      tidak_terealisasi: tutup.at ? sisa : 0,
      bisa_tutup: !k.arsip && !tutup.galat && alasan === null,
      alasan_tutup: alasan,
    };
    if (bisaTulis) {
      const hariIni = hariIniWIB();
      const [{ data: ins }, { data: kec }, tarif, desa, hariPakai, kegiatanSaya] = await Promise.all([
        sb.from("pengaturan_instansi").select("default_kec_asal_id").eq("id", 1).maybeSingle().then(cek),
        sb.from("master_kecamatan").select("kec_id, kode_kec, nama_kec").eq("is_aktif", true).order("kode_kec").then(cek),
        ambilSemua<TarifBaris>((dari, sampai) =>
          sb.from("master_tarif_transport").select("kec_asal_id, kec_tujuan_id, tarif_rp, berlaku_mulai").eq("is_aktif", true).order("kec_asal_id").order("kec_tujuan_id").order("berlaku_mulai").range(dari, sampai),
        ),
        daftarDesa(sb),
        ambilSemua<{ tanggal: string }>((dari, sampai) =>
          sb.from("perjadin_hari").select("tanggal").eq("user_id", k.uid).order("tanggal").range(dari, sampai),
        ),
        ambilKegiatanLaporanSaya(k.uid),
      ]);
      // Pasangan asal-tujuan yang punya tarif aktif (nominal tidak ikut): untuk peringatan dini di wizard.
      const pasangan = new Map<string, { kec_asal_id: string; kec_tujuan_id: string }>();
      for (const t of tarif) pasangan.set(`${t.kec_asal_id}|${t.kec_tujuan_id}`, { kec_asal_id: t.kec_asal_id, kec_tujuan_id: t.kec_tujuan_id });
      const tarifTersedia = Array.from(pasangan.values());
      opsi = {
        kec_asal_id: ins?.default_kec_asal_id ?? null,
        kecamatan: kec ?? [],
        desa, // datar: filter di klien dengan kec_id = kecamatan tujuan
        tarif_tersedia: tarifTersedia,
        tarif: k.pengelola ? tarif : [], // nominal hanya pengelola
        tanggal_terpakai: Array.from(new Set(hariPakai.map((h) => tgl10(h.tanggal)))), // milik user, lintas kegiatan; klien mengurangi tanggal laporan REVISI yang sedang diubah
        kegiatan: kegiatanSaya, // dropdown di wizard bila lebih dari satu
        hari_ini: hariIni,
        uid: k.uid, // C1: pemisah draf & riwayat di perangkat
      };
    }
  }
  };

  // 13.4: rekap per perjalanan (pemantau). Gagal baca (mis. kolom p8-6 belum ada) -> tanpa rekap.
  let rekap: (Omit<RekapPerjalanan, "draf" | "revisi"> & { petugas: (RekapPerjalanan & { tugas_id: string; petugas_nama: string; bisa_batal: boolean })[] }) | null = null;
  const muatRekap = async () => {
  if (k.lihatSemua && !milik) {
    try {
      const tugas = await ambilSemua<{ tugas_id: string; user_id: string; max_perjadin: number | null; sisa_ditutup_at: string | null }>((dari, sampai) =>
        sb.from("penugasan_petugas").select("tugas_id, user_id, max_perjadin, sisa_ditutup_at").eq("kegiatan_id", k.kegiatanId).order("tugas_id").range(dari, sampai),
      );
      // Pemantau sudah memegang SEMUA laporan kegiatan di atas: tidak dibaca ulang.
      const lap = laporan as { tugas_id: string; status_laporan: string }[];
      const statusPer = new Map<string, string[]>();
      for (const l of lap) statusPer.set(l.tugas_id, [...(statusPer.get(l.tugas_id) ?? []), l.status_laporan]);
      const baris = tugas
        .map((t) => ({ t, r: hitungRekapPerjalanan(Number(t.max_perjadin ?? 0), statusPer.get(t.tugas_id) ?? [], Boolean(t.sisa_ditutup_at)) }))
        .filter((x) => x.r.jatah > 0);
      const nama = new Map<string, string>();
      for (const bagian of potong(Array.from(new Set(baris.map((x) => x.t.user_id))), 100)) {
        const { data: us } = await sb.from("users").select("user_id, nama_lengkap").in("user_id", bagian);
        for (const u of us ?? []) nama.set(u.user_id, u.nama_lengkap);
      }
      const petugas = baris.map((x) => ({
        tugas_id: x.t.tugas_id,
        petugas_nama: nama.get(x.t.user_id) ?? "",
        ...x.r,
        bisa_batal: Boolean(x.t.sisa_ditutup_at) && x.r.tidak > 0 && k.pengelola && !k.arsip,
      }));
      petugas.sort((x, y) => y.belum - x.belum || x.petugas_nama.localeCompare(y.petugas_nama, "id"));
      const jumlah = (f: "jatah" | "kirim" | "tidak" | "belum") => petugas.reduce((n, p) => n + p[f], 0);
      rekap = { jatah: jumlah("jatah"), kirim: jumlah("kirim"), tidak: jumlah("tidak"), belum: jumlah("belum"), petugas };
    } catch {
      rekap = null;
    }
  }
  };
  if (!ringkas) await Promise.all([muatKuota(), muatRekap()]);

  return NextResponse.json({
    rekap,
    kegiatan: {
      kegiatan_id: k.kegiatan.kegiatan_id,
      kode_kegiatan: k.kegiatan.kode_kegiatan,
      nama_kegiatan: k.kegiatan.nama_kegiatan,
      status_kegiatan: k.kegiatan.status_kegiatan,
    },
    arsip: k.arsip,
    peran: { petugas: Boolean(k.tugasSaya), pengawas: lihatBinaan, lihat_semua: k.lihatSemua, bisa_hapus: k.bisaHapusLaporan, pengelola: k.pengelola },
    bisa_tulis: bisaTulis,
    kuota,
    opsi,
    items,
  });
}

// ---------------------------------------------------------------- POST
export async function POST(req: Request, ctx: Params) {
  return aman("POST", () => tanganiPost(req, ctx));
}

async function tanganiPost(req: Request, { params }: Params): Promise<NextResponse> {
  const a = await siap(params);
  if ("res" in a) return a.res;
  const k = a.k;
  if (k.arsip) return galat(409, "Kegiatan diarsipkan: laporan tidak bisa ditambah.");
  if (!k.tugasSaya) return galat(403, "Anda tidak memiliki penugasan pada kegiatan ini.");
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return galat(400, "Body JSON tidak valid.");
  }
  const v = validatePerjadinInput(body);
  if (!v.ok) return galat(422, v.errors.join(" "));
  const luar = periksaTanggalTugas(v.data.tgl_berangkat, v.data.tgl_kembali, k.tugasSaya.masa, hariIniWIB());
  if (luar) return galat(422, luar);

  const sb = getSupabaseAdmin();
  const desa = await periksaDesa(sb, v.data);
  if ("error" in desa) return desa.error!;
  const biaya = await hitungBiaya(sb, v.data);
  if ("error" in biaya && biaya.error) return biaya.error;
  const b = biaya as { asal: string; tarif: number; lama: number; total: number };
  const bentrok = await bentrokDi(sb, k.uid, hariDalamRentang(v.data.tgl_berangkat, v.data.tgl_kembali));
  if (bentrok.length) return galat(409, pesanBentrok(bentrok));

  const maks = k.tugasSaya.max_perjadin;
  const tutup = await bacaDitutup(sb, k.tugasSaya.tugas_id);
  if (tutup.galat) return galat(500, PESAN_MIGRASI_SISA);
  for (let coba = 0; coba < 3; coba++) {
    const { data: milik } = cek(await sb.from("laporan_perjadin").select("perjadin_ke").eq("tugas_id", k.tugasSaya.tugas_id));
    const ada = (milik ?? []).map((m: { perjadin_ke: number }) => m.perjadin_ke);
    const pesan = periksaKuota(maks, ada.length, Boolean(tutup.at));
    if (pesan) return galat(409, pesan);
    const ke = nomorBerikut(ada, maks);
    if (ke === null) return galat(409, "Kuota laporan perjalanan dinas sudah penuh.");

    // no_spd/tgl_spd/tgl_kwitansi diisi pengelola (P6.1d); judul = kegiatan.nama_kegiatan; kendaraan_dinas default false.
    const { data: baru, error } = await sb
      .from("laporan_perjadin")
      .insert({
        kegiatan_id: k.kegiatanId,
        tugas_id: k.tugasSaya.tugas_id,
        user_id: k.uid,
        perjadin_ke: ke,
        tgl_berangkat: v.data.tgl_berangkat,
        tgl_kembali: v.data.tgl_kembali,
        lama_hari: b.lama,
        kec_asal_id: b.asal,
        kec_tujuan_id: v.data.kec_tujuan_id,
        desa_tujuan_id: v.data.desa_tujuan_id,
        tarif_rp: b.tarif,
        total_biaya: b.total,
        lokasi_spesifik: desa.namaDesa, // salinan nama desa (Aturan 20a)
        nama_dikunjungi: v.data.nama_dikunjungi,
        status_laporan: "DRAFT",
      })
      .select("perjadin_id, perjadin_ke")
      .single();
    if (error) {
      const kode = (error as { code?: string }).code;
      if (kode === "23505") continue; // balapan nomor: coba lagi
      if (kode === "23502" || kode === "42703") return galat(500, PESAN_MIGRASI);
      return galat(500, "Gagal menyimpan laporan.");
    }
    const { error: eButir } = await sb.from("perjadin_kegiatan").insert(barisButir(baru.perjadin_id, v.data.kegiatan));
    if (eButir) {
      await sb.from("laporan_perjadin").delete().eq("perjadin_id", baru.perjadin_id);
      return galat(500, "Gagal menyimpan butir kegiatan. Pastikan migrasi p6-1-perjadin-kegiatan.sql sudah dijalankan.");
    }
    return NextResponse.json(
      { ok: true, item: { perjadin_id: baru.perjadin_id, perjadin_ke: baru.perjadin_ke, lama_hari: b.lama, ...nominal(k, b.tarif, b.total) } },
      { status: 201 },
    );
  }
  return galat(409, "Nomor laporan bentrok, coba simpan ulang.");
}

// ---------------------------------------------------------------- PUT
export async function PUT(req: Request, ctx: Params) {
  return aman("PUT", () => tanganiPut(req, ctx));
}

async function tanganiPut(req: Request, { params }: Params): Promise<NextResponse> {
  const a = await siap(params);
  if ("res" in a) return a.res;
  const k = a.k;
  if (k.arsip) return galat(409, "Kegiatan diarsipkan: laporan tidak bisa diubah.");
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return galat(400, "Body JSON tidak valid.");
  }
  const sb = getSupabaseAdmin();
  const l = await ambilLaporanSaya(sb, k, body?.perjadin_id);
  if ("res" in l) return l.res!;
  if (!bolehUbahLaporan(l.row.status_laporan)) return galat(409, "Laporan yang sudah diajukan/disetujui tidak bisa diubah.");

  const v = validatePerjadinInput(body);
  if (!v.ok) return galat(422, v.errors.join(" "));
  if (!k.tugasSaya) return galat(403, "Anda tidak memiliki penugasan pada kegiatan ini.");
  const luar = periksaTanggalTugas(v.data.tgl_berangkat, v.data.tgl_kembali, k.tugasSaya.masa, hariIniWIB());
  if (luar) return galat(422, luar);
  const desa = await periksaDesa(sb, v.data);
  if ("error" in desa) return desa.error!;
  const biaya = await hitungBiaya(sb, v.data);
  if ("error" in biaya && biaya.error) return biaya.error;
  const b = biaya as { asal: string; tarif: number; lama: number; total: number };

  const rentang = hariDalamRentang(v.data.tgl_berangkat, v.data.tgl_kembali);
  const bentrok = await bentrokDi(sb, k.uid, rentang, l.row.perjadin_id);
  if (bentrok.length) return galat(409, pesanBentrok(bentrok));

  // Laporan, butir, dan (status REVISI) tanggal terpakai disimpan dalam satu transaksi (p8-22).
  const { error } = await sb.rpc("simpan_laporan_perjadin", {
    p_data: {
      perjadin_id: l.row.perjadin_id,
      tgl_berangkat: v.data.tgl_berangkat,
      tgl_kembali: v.data.tgl_kembali,
      lama_hari: b.lama,
      kec_asal_id: b.asal,
      kec_tujuan_id: v.data.kec_tujuan_id,
      desa_tujuan_id: v.data.desa_tujuan_id,
      tarif_rp: b.tarif,
      total_biaya: b.total,
      lokasi_spesifik: desa.namaDesa,
      nama_dikunjungi: v.data.nama_dikunjungi,
    },
    p_butir: barisButir(l.row.perjadin_id, v.data.kegiatan),
    p_hari: rentang.map((tanggal) => ({ user_id: k.uid, tanggal, perjadin_id: l.row.perjadin_id })),
  });
  if (error) {
    if (error.message === "PJ_STATUS") return galat(409, "Status laporan berubah, muat ulang halaman.");
    if (error.code === "23505") return galat(409, "Tanggal perjalanan bentrok dengan laporan lain.");
    console.error("[perjadin PUT]", error);
    return galat(500, "Gagal menyimpan laporan. Tidak ada yang berubah.");
  }
  return NextResponse.json({ ok: true, item: { perjadin_id: l.row.perjadin_id, lama_hari: b.lama, ...nominal(k, b.tarif, b.total) } });
}

// ---------------------------------------------------------------- PATCH NOMOR_SPD (P6.1d, Aturan 20c)
const MAKS_ITEM_NOMOR_SPD = 500; // satu transaksi (p8-22): menggeser banyak nomor tidak bentrok antar-batch
const MAKS_PANJANG_NO_SPD = 100;
const kunciNomor = (s: string) => s.replace(/\s+/g, " ").trim().toLowerCase();

/** Tanggal opsional "YYYY-MM-DD": kosong -> null; tidak valid -> undefined. */
function tglOpsional(x: unknown): string | null | undefined {
  if (x === undefined || x === null) return null;
  const s = String(x).trim();
  if (s === "") return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return undefined;
  const th = Number(m[1]);
  const d = new Date(Date.UTC(th, Number(m[2]) - 1, Number(m[3])));
  if (th < 2000 || th > 2100 || d.getUTCFullYear() !== th || d.getUTCMonth() !== Number(m[2]) - 1 || d.getUTCDate() !== Number(m[3])) return undefined;
  return s;
}

/**
 * Pengelola (Ketua Tim/Operator/Admin; bukan Viewer) mengisi no_spd/tgl_spd/tgl_kwitansi per laporan.
 * Setiap item menimpa ketiga kolom (kosong = dikosongkan). Semua item divalidasi dulu (tanpa penyimpanan sebagian karena validasi);
 * laporan harus non-DRAFT dan milik kegiatan ini; no_spd yang DIUBAH harus unik dalam kegiatan (tanpa membedakan huruf besar/kecil & spasi ganda),
 * Disimpan sekaligus lewat fungsi database p8-22 (semua atau tidak sama sekali),
 * kecuali `seragam: true` (semua nomor & tgl_spd dalam permintaan harus sama).
 */
async function nomorSpd(k: KonteksPerjadin, body: Record<string, unknown>, ip: string) {
  if (!k.pengelola) return galat(403, "Hanya Ketua Tim/Operator yang boleh mengisi nomor SPD.");
  const mentah = body.items;
  if (!Array.isArray(mentah) || mentah.length === 0) return galat(422, "items harus berupa daftar laporan (tidak boleh kosong).");
  if (mentah.length > MAKS_ITEM_NOMOR_SPD) return galat(422, `Maksimal ${MAKS_ITEM_NOMOR_SPD} laporan per permintaan.`);

  const item: { perjadin_id: string; no_spd: string | null; tgl_spd: string | null; tgl_kwitansi: string | null }[] = [];
  const sudahId = new Set<string>();
  for (let i = 0; i < mentah.length; i++) {
    const r = (mentah[i] ?? {}) as Record<string, unknown>;
    const no = i + 1;
    const id = typeof r.perjadin_id === "string" ? r.perjadin_id : "";
    if (!RE_UUID.test(id)) return galat(422, `Item ${no}: perjadin_id tidak valid.`);
    if (sudahId.has(id)) return galat(422, `Item ${no}: laporan yang sama dikirim dua kali.`);
    sudahId.add(id);
    const nomorMentah = r.no_spd === undefined || r.no_spd === null ? "" : typeof r.no_spd === "string" ? r.no_spd : "\u0000";
    const nomor = nomorMentah.replace(/\s+/g, " ").trim();
    if (nomorMentah === "\u0000") return galat(422, `Item ${no}: no_spd harus berupa teks.`);
    if (nomor.length > MAKS_PANJANG_NO_SPD) return galat(422, `Item ${no}: no_spd maksimal ${MAKS_PANJANG_NO_SPD} karakter.`);
    const tSpd = tglOpsional(r.tgl_spd);
    if (tSpd === undefined) return galat(422, `Item ${no}: tgl_spd harus berformat YYYY-MM-DD yang valid.`);
    const tKw = tglOpsional(r.tgl_kwitansi);
    if (tKw === undefined) return galat(422, `Item ${no}: tgl_kwitansi harus berformat YYYY-MM-DD yang valid.`);
    item.push({ perjadin_id: id, no_spd: nomor === "" ? null : nomor, tgl_spd: tSpd, tgl_kwitansi: tKw });
  }

  const seragam = body.seragam === true;
  if (seragam) {
    const nomorBeda = new Set(item.filter((it) => it.no_spd).map((it) => kunciNomor(it.no_spd!))).size > 1;
    const tglBeda = new Set(item.filter((it) => it.tgl_spd).map((it) => it.tgl_spd)).size > 1;
    if (nomorBeda || tglBeda) return galat(422, "Mode seragam: nomor dan tanggal SPD harus sama untuk semua laporan.");
  }

  const sb = getSupabaseAdmin();
  let semua: { perjadin_id: string; status_laporan: string; no_spd: string | null; tgl_spd: string | null; tgl_kwitansi: string | null }[];
  try {
    semua = await ambilSemua<(typeof semua)[number]>((dari, sampai) =>
      sb.from("laporan_perjadin").select("perjadin_id, status_laporan, no_spd, tgl_spd, tgl_kwitansi").eq("kegiatan_id", k.kegiatanId).order("perjadin_id").range(dari, sampai),
    );
  } catch {
    return galat(500, "Gagal membaca laporan.");
  }
  const peta = new Map(semua.map((l) => [l.perjadin_id, l]));
  for (let i = 0; i < item.length; i++) {
    const l = peta.get(item[i].perjadin_id);
    if (!l) return galat(404, `Item ${i + 1}: laporan tidak ditemukan pada kegiatan ini.`);
    if (l.status_laporan === "DRAFT") return galat(409, `Item ${i + 1}: laporan masih Draf; nomor SPD baru bisa diisi setelah petugas mengajukan.`);
  }
  // Mode pola: nomor yang DIUBAH tidak boleh dipakai laporan mana pun. Nomor yang tidak diubah dibiarkan
  // (bisa kembar karena pernah disimpan seragam), agar tanggal kwitansi tetap bisa diperbarui.
  if (!seragam) {
    const akhir = new Map(semua.map((l) => [l.perjadin_id, l.no_spd ?? ""]));
    for (const it of item) akhir.set(it.perjadin_id, it.no_spd ?? "");
    const jumlah = new Map<string, number>();
    for (const n of akhir.values()) {
      if (n) jumlah.set(kunciNomor(n), (jumlah.get(kunciNomor(n)) ?? 0) + 1);
    }
    for (const it of item) {
      if (!it.no_spd || kunciNomor(it.no_spd) === kunciNomor(peta.get(it.perjadin_id)?.no_spd ?? "")) continue;
      if ((jumlah.get(kunciNomor(it.no_spd)) ?? 0) > 1) return galat(409, `Nomor SPD "${it.no_spd}" sudah dipakai laporan lain di kegiatan ini.`);
    }
  }

  // Semua tersimpan atau tidak sama sekali; nomor diperiksa ulang di dalam antrean database (p8-22).
  const { error } = await sb.rpc("simpan_nomor_spd", { p_kegiatan: k.kegiatanId, p_items: item, p_seragam: seragam });
  if (error) {
    if (error.message === "SPD_NOMOR") return galat(409, "Nomor SPD baru saja dipakai laporan lain. Muat ulang lalu ganti nomornya.");
    if (error.message === "SPD_STATUS") return galat(409, "Status laporan berubah (kembali Draf atau dihapus), muat ulang halaman.");
    if (error.code === "23505") {
      const saran = seragam ? " Database masih mewajibkan nomor unik: jalankan migrasi p8-2-spd-seragam.sql." : "";
      return galat(409, `Nomor SPD sudah dipakai laporan lain.${saran}`);
    }
    console.error("[perjadin NOMOR_SPD]", error);
    return galat(500, "Gagal menyimpan nomor SPD. Tidak ada yang berubah.");
  }
  const tersimpan = item.length;
  catatAudit(ip, { userId: k.uid, aksi: "SPD_NOMOR", entitas: "laporan_perjadin", entitasId: null, kegiatanId: k.kegiatanId, ringkasan: `Isi nomor SPD ${tersimpan} laporan`, metadata: null });
  return NextResponse.json({ ok: true, diubah: tersimpan, items: item });
}

/**
 * P6.5 — Verifikasi laporan: SETUJUI (DIAJUKAN -> DISETUJUI) / REVISI (DIAJUKAN -> REVISI, atau DISETUJUI -> REVISI oleh pengelola).
 * Hak: pengelola saja (PN.1); laporan milik sendiri boleh (periksaHakVerifikasi). Catatan disimpan di
 * `catatan_verifikasi` (SETUJUI tanpa catatan mengosongkannya). Pembaruan bersyarat status lama (409 bila berubah di tengah jalan).
 */
async function verifikasi(k: KonteksPerjadin, body: Record<string, unknown>, ip: string) {
  const aksi = body.aksi as AksiVerifikasi;
  const perjadinId = body.perjadin_id;
  if (typeof perjadinId !== "string" || !RE_UUID.test(perjadinId)) return galat(422, "perjadin_id tidak valid.");
  const catatan = normalisasiCatatan(body.catatan_verifikasi);

  const sb = getSupabaseAdmin();
  const { data, error } = await sb
    .from("laporan_perjadin")
    .select("perjadin_id, tugas_id, user_id, status_laporan")
    .eq("perjadin_id", perjadinId)
    .eq("kegiatan_id", k.kegiatanId)
    .maybeSingle();
  if (error) return galat(500, "Gagal membaca laporan.");
  const l = data as { perjadin_id: string; tugas_id: string; user_id: string; status_laporan: string } | null;
  if (!l) return galat(404, "Laporan tidak ditemukan.");

  const tolakHak = periksaHakVerifikasi({ uidPemanggil: k.uid, uidPemilik: l.user_id, pengelola: k.pengelola });
  if (tolakHak) return galat(403, tolakHak);
  const tolak = periksaVerifikasi({ status: l.status_laporan, aksi, catatan, pengelola: k.pengelola });
  if (tolak) return galat(tolak.kode, tolak.pesan);

  const baru = statusSetelahVerifikasi(aksi);
  const { data: upd, error: errUpd } = await sb
    .from("laporan_perjadin")
    .update({ status_laporan: baru, catatan_verifikasi: catatan || null })
    .eq("perjadin_id", l.perjadin_id)
    .eq("status_laporan", l.status_laporan)
    .select("perjadin_id");
  if (errUpd) return galat(500, "Gagal menyimpan hasil verifikasi.");
  if (!upd || upd.length === 0) return galat(409, "Status laporan berubah, muat ulang halaman.");
  catatAudit(ip, { userId: k.uid, aksi: "PERJADIN_VERIFIKASI", entitas: "laporan_perjadin", entitasId: perjadinId, kegiatanId: k.kegiatanId, ringkasan: `Verifikasi laporan: ${baru}`, metadata: { status: baru, catatan } });
  return NextResponse.json({ ok: true, status_laporan: baru, catatan_verifikasi: catatan || null });
}

// ---------------------------------------------------------------- PATCH
/** 13.1: petugas menandai sisa jatahnya tidak terealisasi (tanpa alasan, tidak dialihkan). */
async function tutupSisa(k: KonteksPerjadin, ip: string) {
  if (!k.tugasSaya) return galat(403, "Anda tidak memiliki penugasan pada kegiatan ini.");
  const sb = getSupabaseAdmin();
  const tugasId = k.tugasSaya.tugas_id;
  const tutup = await bacaDitutup(sb, tugasId);
  if (tutup.galat) return galat(500, PESAN_MIGRASI_SISA);
  const { data, error } = await sb.from("laporan_perjadin").select("status_laporan").eq("tugas_id", tugasId);
  if (error) return galat(500, "Gagal membaca laporan.");
  const pesan = periksaTutupSisa({ maks: k.tugasSaya.max_perjadin, statusLaporan: (data ?? []).map((r) => String(r.status_laporan)), ditutup: Boolean(tutup.at) });
  if (pesan) return galat(409, pesan);
  const { error: e2 } = await sb.from("penugasan_petugas").update({ sisa_ditutup_at: new Date().toISOString() }).eq("tugas_id", tugasId).is("sisa_ditutup_at", null);
  if (e2) return galat(500, "Gagal menyimpan.");
  catatAudit(ip, { userId: k.uid, aksi: "PERJADIN_TUTUP_SISA", entitas: "penugasan_petugas", entitasId: tugasId, kegiatanId: k.kegiatanId, ringkasan: "Tutup sisa perjalanan", metadata: null });
  return NextResponse.json({ ok: true });
}

/** 13.1: pengelola membatalkan penutupan sisa. */
async function batalTutup(k: KonteksPerjadin, body: Record<string, unknown>, ip: string) {
  if (!k.pengelola) return galat(403, "Hanya pengelola yang dapat membatalkan.");
  const tugasId = body.tugas_id;
  if (typeof tugasId !== "string" || !RE_UUID.test(tugasId)) return galat(422, "tugas_id tidak valid.");
  const sb = getSupabaseAdmin();
  const { data, error } = await sb
    .from("penugasan_petugas")
    .update({ sisa_ditutup_at: null })
    .eq("tugas_id", tugasId)
    .eq("kegiatan_id", k.kegiatanId)
    .not("sisa_ditutup_at", "is", null)
    .select("tugas_id");
  if (error) return galat(500, PESAN_MIGRASI_SISA);
  if (!data || data.length === 0) return galat(404, "Tidak ada sisa yang ditutup untuk penugasan ini.");
  catatAudit(ip, { userId: k.uid, aksi: "PERJADIN_BATAL_TUTUP", entitas: "penugasan_petugas", entitasId: tugasId, kegiatanId: k.kegiatanId, ringkasan: "Batalkan tutup sisa", metadata: null });
  return NextResponse.json({ ok: true });
}

export async function PATCH(req: Request, ctx: Params) {
  return aman("PATCH", () => tanganiPatch(req, ctx));
}

async function tanganiPatch(req: Request, { params }: Params): Promise<NextResponse> {
  const a = await siap(params);
  if ("res" in a) return a.res;
  const k = a.k;
  if (k.arsip) return galat(409, "Kegiatan diarsipkan.");
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return galat(400, "Body JSON tidak valid.");
  }
  if (body?.aksi === "NOMOR_SPD") return nomorSpd(k, body, ipDari(req));
  if (aksiVerifikasiValid(body?.aksi)) return verifikasi(k, body, ipDari(req));
  if (body?.aksi === "TUTUP_SISA") return tutupSisa(k, ipDari(req));
  if (body?.aksi === "BATAL_TUTUP") return batalTutup(k, body, ipDari(req));
  if (body?.aksi !== "AJUKAN") return galat(422, "Aksi tidak dikenal.");
  const sb = getSupabaseAdmin();
  const l = await ambilLaporanSaya(sb, k, body.perjadin_id);
  if ("res" in l) return l.res!;

  const [{ count: nFoto }, { count: nButir }] = (await Promise.all([
    sb.from("perjadin_foto").select("foto_id", { count: "exact", head: true }).eq("perjadin_id", l.row.perjadin_id),
    sb.from("perjadin_kegiatan").select("kegiatan_perjadin_id", { count: "exact", head: true }).eq("perjadin_id", l.row.perjadin_id),
  ])).map(cek);
  const pesan = periksaAjukan({ status: l.row.status_laporan, jumlahFoto: nFoto ?? 0, jumlahButir: nButir ?? 0 });
  if (pesan) return galat(409, pesan);

  // Pesan tanggal (Aturan 20g): kunci atomik UNIQUE(user_id, tanggal) di perjadin_hari; bentrok -> 409.
  const rentang = hariDalamRentang(tgl10(l.row.tgl_berangkat), tgl10(l.row.tgl_kembali));
  if (rentang.length === 0) return galat(409, "Tanggal perjalanan pada laporan tidak valid. Simpan ulang laporan.");
  if (!k.tugasSaya) return galat(403, "Anda tidak memiliki penugasan pada kegiatan ini.");
  const luar = periksaTanggalTugas(tgl10(l.row.tgl_berangkat), tgl10(l.row.tgl_kembali), k.tugasSaya.masa, hariIniWIB());
  if (luar) return galat(409, `${luar} Ubah tanggal laporan lebih dulu.`);
  const awalDraf = l.row.status_laporan === "DRAFT";
  const sudahAda = await hariLaporan(sb, l.row.perjadin_id);
  if (!samaIsi(sudahAda, rentang)) {
    const dulu = await bentrokDi(sb, k.uid, rentang, l.row.perjadin_id);
    if (dulu.length) return galat(409, pesanBentrok(dulu));
    const r = await tukarHari(sb, k.uid, l.row.perjadin_id, rentang, sudahAda);
    if (r === "bentrok") {
      const lagi = await bentrokDi(sb, k.uid, rentang, l.row.perjadin_id);
      return galat(409, lagi.length ? pesanBentrok(lagi) : "Tanggal perjalanan bentrok dengan laporan lain.");
    }
    if (r === "galat") return galat(500, "Gagal memesan tanggal perjalanan. Pastikan migrasi p6-1b-revisi-perjadin.sql sudah dijalankan.");
  }

  const { data: upd, error } = await sb
    .from("laporan_perjadin")
    .update({ status_laporan: "DIAJUKAN", updated_at: new Date().toISOString() }) // FD.6: isi hanya berubah lewat ajukan ulang
    .eq("perjadin_id", l.row.perjadin_id)
    .in("status_laporan", ["DRAFT", "REVISI"])
    .select("perjadin_id");
  if (error) {
    if (awalDraf) await sb.from("perjadin_hari").delete().eq("perjadin_id", l.row.perjadin_id); // lepas pesanan; DRAFT tidak memesan tanggal
    return galat(500, "Gagal mengajukan laporan.");
  }
  if (!upd || upd.length === 0) return galat(409, "Status laporan berubah, muat ulang halaman.");
  catatAudit(req, { userId: k.uid, aksi: "PERJADIN_AJUKAN", entitas: "laporan_perjadin", entitasId: l.row.perjadin_id, kegiatanId: k.kegiatanId, ringkasan: "Ajukan laporan perjadin", metadata: null });
  return NextResponse.json({ ok: true, status_laporan: "DIAJUKAN" });
}

// ---------------------------------------------------------------- DELETE
export async function DELETE(req: Request, ctx: Params) {
  return aman("DELETE", () => tanganiDelete(req, ctx));
}

async function tanganiDelete(req: Request, { params }: Params): Promise<NextResponse> {
  const a = await siap(params);
  if ("res" in a) return a.res;
  const k = a.k;
  if (k.arsip) return galat(409, "Kegiatan diarsipkan.");
  const perjadinId = new URL(req.url).searchParams.get("perjadin_id");
  if (!perjadinId || !RE_UUID.test(perjadinId)) return galat(422, "perjadin_id tidak valid.");
  const sb = getSupabaseAdmin();
  const { data: l } = cek(await sb
    .from("laporan_perjadin")
    .select("user_id, status_laporan, no_spd")
    .eq("perjadin_id", perjadinId)
    .eq("kegiatan_id", k.kegiatanId)
    .maybeSingle());
  if (!l) return galat(404, "Laporan tidak ditemukan.");

  // D1: DRAFT hanya oleh pemiliknya; status lain hanya oleh Admin / Ketua Tim kegiatan ini.
  if (l.status_laporan === "DRAFT") {
    if (l.user_id !== k.uid) return galat(403, "Laporan Draf hanya bisa dihapus pemiliknya.");
  } else if (!k.bisaHapusLaporan) {
    return galat(403, "Laporan yang sudah diajukan hanya bisa dihapus Admin atau Ketua Tim kegiatan ini.");
  }

  // Kumpulkan file Drive dulu; barisnya ikut hilang (ON DELETE CASCADE) bersama laporan.
  const [foto, spj] = await Promise.all([
    sb.from("perjadin_foto").select("drive_file_id").eq("perjadin_id", perjadinId),
    sb.from("dokumen_spj").select("drive_pdf_id, drive_docx_id").eq("perjadin_id", perjadinId),
  ]);
  if (foto.error || spj.error) return galat(500, "Gagal membaca berkas laporan. Belum ada yang dihapus.");

  // Satu perintah: foto, butir, pesanan tanggal, dan dokumen SPJ ikut terhapus atau tidak sama sekali.
  const { data: terhapus, error } = await sb
    .from("laporan_perjadin")
    .delete()
    .eq("perjadin_id", perjadinId)
    .eq("status_laporan", l.status_laporan)
    .select("perjadin_id");
  if (error) return galat(500, "Gagal menghapus laporan.");
  if (!terhapus || terhapus.length === 0) return galat(409, "Status laporan baru saja berubah. Muat ulang lalu coba lagi.");

  const berkas = [
    ...(foto.data ?? []).map((f) => f.drive_file_id),
    ...(spj.data ?? []).flatMap((d) => [d.drive_pdf_id, d.drive_docx_id]),
  ].filter(Boolean) as string[];
  let driveDihapus = true;
  for (const fileId of berkas) {
    try {
      await trashDriveFile(fileId);
    } catch {
      driveDihapus = false;
    }
  }
  catatAudit(req, { userId: k.uid, aksi: "PERJADIN_HAPUS", entitas: "laporan_perjadin", entitasId: perjadinId, kegiatanId: k.kegiatanId, ringkasan: `Hapus laporan perjadin (${l.status_laporan})`, metadata: { pemilik: l.user_id, no_spd: l.no_spd } });
  return NextResponse.json({ ok: true, driveDihapus });
}
