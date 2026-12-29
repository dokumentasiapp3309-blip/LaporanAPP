import { ambilKolomPetugas } from "@/lib/data-kolom-petugas";
import { Readable } from "node:stream";
import { NextRequest, NextResponse } from "next/server";
import { getKegiatanHak, requireSession } from "@/lib/auth";
import { ensureDriveFolderTree, getDriveClient, trashDriveFile, pesanGalatDrive } from "@/lib/drive";
import { renderDocFromTemplate } from "@/lib/docgen";
import { pengambilField } from "@/lib/data-field-dokumen";
import { rakitDokumen } from "@/lib/field-dokumen";
import { getSupabaseAdmin } from "@/lib/supabase";
import { tautanBerkas } from "@/lib/berkas";
import { ambilSemua, idPengguna, potong } from "@/lib/supabase-util";
import { RE_UUID, bersihkanNamaFile } from "@/lib/validators";
import {
  KODE_BERNOMINAL,
  KODE_SPJ_AKTIF,
  NAMA_SPJ,
  bangunDataDpRiil,
  bangunDataKwitansi,
  bangunDataLapPerjadin,
  bangunDataPernyataan,
  bangunDataSpdBelakang,
  bangunDataSpdDepan,
  galatSyaratNomor,
  bolehCetak,
  namaBerkasSpj,
  nominalKwitansi,
  validasiKodeSpj,
  type HasilDokumen,
  type KodeSpj,
} from "@/lib/spj";
import { catatAudit } from "@/lib/audit";

/**
 * P6.2 — Paket SPJ: generator LAP_PERJADIN & PERNYATAAN_KENDARAAN; P6.3 menambah SPD_DEPAN & SPD_BELAKANG (P6.4 Kwitansi/DP Riil menambah kode di lib/spj.ts).
 * P6.3: SPD butuh no_spd & tgl_spd; `templates` eksplisit memuat SPD tanpa keduanya -> 409; default (tanpa `templates`) -> SPD dilewati + peringatan.
 * P6.4: KWITANSI & DP_RIIL (nominal = laporan_perjadin.total_biaya, dibaca hanya di server) butuh no_spd, tgl_spd DAN tgl_kwitansi (pola 409 eksplisit /
 *  default-lewati yang sama, lewat galatSyaratNomor); memuat nominal: boleh dicetak/dilihat pengelola dan pemilik laporan (FD.4);
 *  bendahara/PPK dari pengaturan_instansi.bendahara_id / ppk_id.
 *  GET  ?perjadin_id? -> { kegiatan, hak{bisaUbah, lihat_semua}, template_siap{kode:boolean}, items[{perjadin_id, perjadin_ke, petugas_nama,
 *        status_laporan, tgl_berangkat, tgl_kembali, milik_saya, bisa_cetak, terkunci{kode:alasan}, surat_tugas{pdf_url,docx_url}|null, dokumen[{kode_template, pdf_url, docx_url, generated_at, usang}]}] }
 *  POST { perjadin_id, templates?: string[] } (default semua kode aktif) -> { ok, berhasil[{kode, nama, pdf_url, docx_url}], gagal[{kode, nama, error}], peringatan[] }
 * P6.1b (Aturan 20): judul = kegiatan.nama_kegiatan, lokasi = "Desa X, Kecamatan Y", PERNYATAAN_KENDARAAN tanpa syarat kendaraan_dinas.
 * Hak cetak: pengelola (bisaUbah) untuk semua laporan, atau petugas pemilik laporan; kegiatan ARSIP ditolak; laporan harus DIAJUKAN/DISETUJUI.
 * Hasil ke sub-folder Drive "4 - Perjadin & SPJ" + baris dokumen_spj (satu baris per perjadin_id + kode_template; cetak ulang = baris diperbarui).
 */

export const maxDuration = 60;

/** Dokumen yang memuat nomor/tanggal surat tugas. */
const KODE_PAKAI_ST = ["SPD_BELAKANG", "PERNYATAAN_KENDARAAN"];
const PERAN_LIHAT_SEMUA = ["Admin", "Ketua Tim", "Pembuat", "Operator"];
const KOLOM_LAP = "perjadin_id, kegiatan_id, tugas_id, user_id, perjadin_ke, tgl_berangkat, tgl_kembali, lama_hari, kec_asal_id, no_spd, tgl_spd, tgl_kwitansi, kec_tujuan_id, desa_tujuan_id, lokasi_spesifik, nama_dikunjungi, status_laporan";
/** `total_biaya` tidak pernah dikirim balik ke klien (Aturan 20f), hanya masuk dokumen KWITANSI/DP_RIIL (GET: hanya untuk alasan terkunci). */
const KOLOM_LAP_POST = `${KOLOM_LAP}, total_biaya`;
/** Sisa waktu aman dalam satu POST (maxDuration 60 dtk): dokumen yang belum dimulai sesudah batas ini dilaporkan `gagal` agar bisa diulang. */
const BATAS_MULAI_DOKUMEN_MS = 40_000;

interface KegRow {
  kegiatan_id: string;
  kode_kegiatan: string;
  nama_kegiatan: string;
  tahun_anggaran: number;
  tipe_kegiatan: string;
  ada_translok?: boolean;
  status_kegiatan: string;
  folder_drive_id: string | null;
  anggaran_id: string | null;
}
interface LapRow {
  perjadin_id: string;
  kegiatan_id: string;
  tugas_id: string;
  user_id: string;
  perjadin_ke: number;
  tgl_berangkat: string;
  tgl_kembali: string;
  lama_hari: number | null;
  updated_at?: string | null; // hanya GET
  kec_asal_id: string | null;
  no_spd: string | null;
  tgl_spd: string | null;
  tgl_kwitansi: string | null;
  total_biaya?: number | string | null; // hanya terisi di POST (KOLOM_LAP_POST)
  kec_tujuan_id: string | null;
  desa_tujuan_id: string | null;
  lokasi_spesifik: string | null; // hanya cadangan untuk laporan lama P6.1 tanpa desa
  nama_dikunjungi: string | null;
  status_laporan: string;
}
interface SpjRow {
  spj_id: string;
  perjadin_id: string;
  kode_template: string;
  drive_pdf_id: string | null;
  drive_docx_id: string | null;
  generated_at: string | null;
}

const tgl10 = (x: string | null | undefined) => String(x ?? "").slice(0, 10);

async function sesiAtauGalat(): Promise<{ userId: string } | NextResponse> {
  try {
    const sesi = await requireSession();
    const userId = idPengguna(sesi);
    if (!userId) return NextResponse.json({ ok: false, error: "Sesi tidak valid." }, { status: 401 });
    return { userId };
  } catch (e) {
    const pesan = e instanceof Error ? e.message : "";
    if (pesan === "MUST_CHANGE_PASSWORD") return NextResponse.json({ ok: false, error: "Anda harus mengganti password terlebih dahulu." }, { status: 403 });
    if (pesan === "FORBIDDEN") return NextResponse.json({ ok: false, error: "Akses ditolak." }, { status: 403 });
    return NextResponse.json({ ok: false, error: "Sesi berakhir. Silakan login ulang." }, { status: 401 });
  }
}

async function bacaKegiatan(id: string): Promise<KegRow | null> {
  const { data, error } = await getSupabaseAdmin()
    .from("kegiatan")
    .select("kegiatan_id, kode_kegiatan, nama_kegiatan, tahun_anggaran, tipe_kegiatan, status_kegiatan, folder_drive_id, anggaran_id, ada_translok")
    .eq("kegiatan_id", id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return (data as KegRow | null) ?? null;
}

async function bacaTemplateId(kode: string): Promise<string | null> {
  const { data, error } = await getSupabaseAdmin().from("master_template_doc").select("google_doc_id").eq("kode_template", kode).eq("is_aktif", true).limit(1);
  if (error) throw new Error(error.message);
  const r = (data as { google_doc_id: string | null }[] | null)?.[0];
  return r?.google_doc_id ? String(r.google_doc_id) : null;
}

function cakupan(akses: NonNullable<Awaited<ReturnType<typeof getKegiatanHak>>>, arsip: boolean): { bisaUbah: boolean; lihatSemua: boolean; lihatNominal: boolean } {
  const a = akses as unknown as { isAdmin?: boolean; isViewer?: boolean; hak: { bisaUbah?: boolean; isViewer?: boolean; peranSaya?: string[] } };
  const viewer = !!(a.isViewer || a.hak.isViewer);
  return {
    bisaUbah: !!a.hak.bisaUbah && !arsip && !viewer,
    lihatSemua: viewer || !!a.isAdmin || (a.hak.peranSaya ?? []).some((p) => PERAN_LIHAT_SEMUA.includes(p)),
    // Sama dengan perjadin (temuan 143): peran pengelola, termasuk di kegiatan arsip; Viewer tidak.
    lihatNominal: !viewer && (!!a.isAdmin || (a.hak.peranSaya ?? []).some((p) => PERAN_LIHAT_SEMUA.includes(p))),
  };
}

/** FD.6B: PDF untuk preview/cetak (?perjadin_id&file=KODE|SURAT_TUGAS). Hak sama seperti cetak; dialirkan agar tidak kena batas ukuran respons. */
async function kirimPdf(kegiatanId: string, userId: string, perjadinId: string, kode: string, bolehLihat: boolean): Promise<Response> {
  const tolak = (error: string, status: number) => NextResponse.json({ ok: false, error }, { status });
  if (kode !== "SURAT_TUGAS" && !(KODE_SPJ_AKTIF as readonly string[]).includes(kode)) return tolak("Jenis dokumen tidak valid.", 422);
  const sb = getSupabaseAdmin();
  const { data: l, error } = await sb.from("laporan_perjadin").select("user_id, tugas_id, status_laporan").eq("perjadin_id", perjadinId).eq("kegiatan_id", kegiatanId).maybeSingle();
  if (error) throw new Error(error.message);
  if (!l) return tolak("Laporan tidak ditemukan.", 404);
  if (!bolehLihat && l.user_id !== userId) return tolak("Anda tidak berhak melihat dokumen laporan ini.", 403);
  if (!bolehCetak(l.status_laporan)) return tolak("Dokumen laporan ini tidak dapat dicetak.", 409);

  let fileId: string | null = null;
  if (kode === "SURAT_TUGAS") {
    const { data: t, error: eT } = await sb.from("penugasan_petugas").select("st_id").eq("tugas_id", l.tugas_id).maybeSingle();
    if (eT) throw new Error(eT.message);
    if (t?.st_id) {
      const { data: st, error: eSt } = await sb.from("surat_tugas").select("drive_pdf_id").eq("st_id", t.st_id).maybeSingle();
      if (eSt) throw new Error(eSt.message);
      fileId = st?.drive_pdf_id ?? null;
    }
  } else {
    const { data: d, error: eD } = await sb.from("dokumen_spj").select("drive_pdf_id").eq("perjadin_id", perjadinId).eq("kode_template", kode).limit(1);
    if (eD) throw new Error(eD.message);
    fileId = d?.[0]?.drive_pdf_id ?? null;
  }
  if (!fileId) return tolak("File PDF belum ada.", 404);

  const res = await getDriveClient().files.get({ fileId, alt: "media", supportsAllDrives: true }, { responseType: "stream" });
  return new Response(Readable.toWeb(res.data as Readable) as ReadableStream, {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${kode}.pdf"`, "Cache-Control": "private, no-store" },
  });
}

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const s = await sesiAtauGalat();
  if (s instanceof NextResponse) return s;
  if (!RE_UUID.test(id)) return NextResponse.json({ ok: false, error: "Kegiatan tidak ditemukan." }, { status: 404 });
  const filterId = req.nextUrl.searchParams.get("perjadin_id");
  if (filterId && !RE_UUID.test(filterId)) return NextResponse.json({ ok: false, error: "perjadin_id tidak valid." }, { status: 422 });

  try {
    const akses = await getKegiatanHak(s.userId, id);
    if (!akses) return NextResponse.json({ ok: false, error: "Kegiatan tidak ditemukan." }, { status: 404 });
    const keg = await bacaKegiatan(id);
    if (!keg) return NextResponse.json({ ok: false, error: "Kegiatan tidak ditemukan." }, { status: 404 });
    const sb = getSupabaseAdmin();
    const arsip = keg.status_kegiatan === "ARSIP";
    const { bisaUbah, lihatSemua, lihatNominal } = cakupan(akses, arsip);
    const file = req.nextUrl.searchParams.get("file");
    if (file) {
      if (!filterId) return NextResponse.json({ ok: false, error: "perjadin_id wajib diisi." }, { status: 422 });
      return await kirimPdf(id, s.userId, filterId, file, bisaUbah || lihatNominal);
    }

    const lap = await ambilSemua<LapRow>((a, b) => {
      let q = sb.from("laporan_perjadin").select(`${KOLOM_LAP_POST}, updated_at`).eq("kegiatan_id", id);
      if (!lihatSemua) q = q.eq("user_id", s.userId);
      if (filterId) q = q.eq("perjadin_id", filterId);
      return q.order("created_at").order("perjadin_id").range(a, b);
    });

    const nama = new Map<string, string>();
    const dok = new Map<string, SpjRow[]>();
    const templateSiap: Record<string, boolean> = {};
    await Promise.all([
      ...potong(Array.from(new Set(lap.map((l) => l.user_id))), 100).map(async (bagian) => {
        const { data, error } = await sb.from("users").select("user_id, nama_lengkap").in("user_id", bagian);
        if (error) throw new Error(error.message);
        for (const u of (data ?? []) as { user_id: string; nama_lengkap: string }[]) nama.set(u.user_id, u.nama_lengkap);
      }),
      ...potong(lap.map((l) => l.perjadin_id), 100).map(async (bagian) => {
        const { data, error } = await sb
          .from("dokumen_spj")
          .select("spj_id, perjadin_id, kode_template, drive_pdf_id, drive_docx_id, generated_at")
          .in("perjadin_id", bagian)
          .in("kode_template", [...KODE_SPJ_AKTIF]);
        if (error) throw new Error(error.message);
        for (const r of (data ?? []) as SpjRow[]) dok.set(r.perjadin_id, [...(dok.get(r.perjadin_id) ?? []), r]);
      }),
      ...KODE_SPJ_AKTIF.map(async (k) => {
        templateSiap[k] = !!(await bacaTemplateId(k));
      }),
    ]);

    // FD.6: bahan alasan terkunci per dokumen + Surat Tugas yang sudah dibuat.
    const { data: ins, error: insErr } = await sb.from("pengaturan_instansi").select("bendahara_id, ppk_id").eq("id", 1).maybeSingle();
    if (insErr) throw new Error(insErr.message);
    const pejabat = ins as { bendahara_id: string | null; ppk_id: string | null } | null;
    const stTugas = new Map<string, string>();
    for (const bagian of potong(Array.from(new Set(lap.map((l) => l.tugas_id))), 100)) {
      const { data, error } = await sb.from("penugasan_petugas").select("tugas_id, st_id").in("tugas_id", bagian);
      if (error) throw new Error(error.message);
      for (const t of (data ?? []) as { tugas_id: string; st_id: string | null }[]) if (t.st_id) stTugas.set(t.tugas_id, t.st_id);
    }
    const surat = new Map<string, { pdf_url: string | null; docx_url: string | null }>();
    const stDiubah = new Map<string, string>();
    for (const bagian of potong(Array.from(new Set(stTugas.values())), 100)) {
      const { data, error } = await sb.from("surat_tugas").select("st_id, drive_pdf_id, drive_docx_id, diubah_at").in("st_id", bagian);
      if (error) throw new Error(error.message);
      for (const r of (data ?? []) as { st_id: string; drive_pdf_id: string | null; drive_docx_id: string | null; diubah_at: string | null }[]) {
        if (r.diubah_at) stDiubah.set(r.st_id, r.diubah_at);
        surat.set(r.st_id, { pdf_url: tautanBerkas(s.userId, r.drive_pdf_id), docx_url: tautanBerkas(s.userId, r.drive_docx_id) });
      }
    }
    const lebihBaru = (a: string | null | undefined, b: string) => !!a && Date.parse(a) > Date.parse(b);
    const alasanTerkunci = (l: LapRow) => {
      const hasil: Partial<Record<KodeSpj, string>> = {};
      const stId = stTugas.get(l.tugas_id);
      for (const k of KODE_SPJ_AKTIF) {
        const bernominal = k === "KWITANSI" || k === "DP_RIIL";
        let a = galatSyaratNomor(k, l);
        if (!a && (k === "SPD_BELAKANG" || k === "PERNYATAAN_KENDARAAN") && !(stId && surat.has(stId))) a = "Surat tugas belum dibuat.";
        if (!a && bernominal && nominalKwitansi(l.total_biaya) === null) a = "Nominal biaya laporan belum tersedia. Hubungi pengelola.";
        if (!a && bernominal && !pejabat?.ppk_id) a = "PPK belum diatur Admin.";
        if (!a && k === "KWITANSI" && !pejabat?.bendahara_id) a = "Bendahara belum diatur Admin.";
        if (!a && !templateSiap[k]) a = "Template belum diisi Admin.";
        if (a) hasil[k] = a;
      }
      return hasil;
    };

    const items = lap.map((l) => {
      const milik = l.user_id === s.userId;
      return {
        perjadin_id: l.perjadin_id,
        perjadin_ke: l.perjadin_ke,
        petugas_nama: nama.get(l.user_id) ?? "-",
        user_id: l.user_id,
        status_laporan: l.status_laporan,
        tgl_berangkat: tgl10(l.tgl_berangkat),
        tgl_kembali: tgl10(l.tgl_kembali),
        milik_saya: milik,
        terkunci: alasanTerkunci(l),
        surat_tugas: surat.get(stTugas.get(l.tugas_id) ?? "") ?? null,
        bisa_cetak: !arsip && bolehCetak(l.status_laporan) && (bisaUbah || milik),
        dokumen: (dok.get(l.perjadin_id) ?? [])
          .filter((d) => lihatNominal || milik || !(KODE_BERNOMINAL as readonly string[]).includes(d.kode_template)) // nominal: hanya pengelola & pemilik laporan
          .map((d) => ({
          kode_template: d.kode_template,
          pdf_url: tautanBerkas(s.userId, d.drive_pdf_id),
          docx_url: tautanBerkas(s.userId, d.drive_docx_id),
          generated_at: d.generated_at,
          // Usang: laporan diubah, atau (dokumen yang memuat nomor surat tugas) surat tugasnya dibuat ulang sesudah dicetak.
          usang:
            !!d.generated_at &&
            (lebihBaru(l.updated_at, d.generated_at) ||
              (KODE_PAKAI_ST.includes(d.kode_template) && lebihBaru(stDiubah.get(stTugas.get(l.tugas_id) ?? ""), d.generated_at))),
        })),
      };
    });

    return NextResponse.json({
      kegiatan: { kegiatan_id: keg.kegiatan_id, kode_kegiatan: keg.kode_kegiatan, nama_kegiatan: keg.nama_kegiatan },
      hak: { bisaUbah, lihat_semua: lihatSemua },
      template_siap: templateSiap,
      items,
    });
  } catch (e) {
    console.error("[spj GET]", e);
    return NextResponse.json({ ok: false, error: "Gagal membaca data SPJ." }, { status: 500 });
  }
}

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const s = await sesiAtauGalat();
  if (s instanceof NextResponse) return s;
  if (!RE_UUID.test(id)) return NextResponse.json({ ok: false, error: "Kegiatan tidak ditemukan." }, { status: 404 });

  let body: { perjadin_id?: unknown; templates?: unknown };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ ok: false, error: "Body harus JSON." }, { status: 400 });
  }
  const perjadinId = String(body?.perjadin_id ?? "");
  if (!RE_UUID.test(perjadinId)) return NextResponse.json({ ok: false, error: "perjadin_id tidak valid." }, { status: 422 });
  const kodeAda = validasiKodeSpj(body?.templates);
  const eksplisit = body?.templates !== undefined && body?.templates !== null;
  if (kodeAda.galat) return NextResponse.json({ ok: false, error: kodeAda.galat }, { status: 422 });

  try {
    const akses = await getKegiatanHak(s.userId, id);
    if (!akses) return NextResponse.json({ ok: false, error: "Kegiatan tidak ditemukan." }, { status: 404 });
    const keg = await bacaKegiatan(id);
    if (!keg) return NextResponse.json({ ok: false, error: "Kegiatan tidak ditemukan." }, { status: 404 });
    if (keg.tipe_kegiatan !== "LAPANGAN") return NextResponse.json({ ok: false, error: "Paket SPJ hanya untuk kegiatan Lapangan." }, { status: 409 });
    if (keg.ada_translok === false) return NextResponse.json({ ok: false, error: "Translok nonaktif untuk kegiatan ini." }, { status: 409 });
    if (keg.status_kegiatan === "ARSIP") return NextResponse.json({ ok: false, error: "Kegiatan sudah diarsipkan." }, { status: 409 });

    const sb = getSupabaseAdmin();
    const { data: lapData, error: lapErr } = await sb.from("laporan_perjadin").select(KOLOM_LAP_POST).eq("perjadin_id", perjadinId).eq("kegiatan_id", id).maybeSingle();
    if (lapErr) throw new Error(lapErr.message);
    const lap = lapData as LapRow | null;
    if (!lap) return NextResponse.json({ ok: false, error: "Laporan perjalanan dinas tidak ditemukan." }, { status: 404 });

    const { bisaUbah } = cakupan(akses, false);
    if (!bisaUbah && lap.user_id !== s.userId) return NextResponse.json({ ok: false, error: "Anda tidak berhak mencetak dokumen laporan ini." }, { status: 403 });
    if (!bolehCetak(lap.status_laporan)) {
      return NextResponse.json({ ok: false, error: "Dokumen hanya dapat dicetak setelah laporan diajukan (status DIAJUKAN atau DISETUJUI)." }, { status: 409 });
    }

    // FD.4: petugas pemilik laporan boleh mencetak semua dokumen SPJ, termasuk yang memuat nominal (hak pemilik sudah dicek di atas).
    const kodeDiminta = kodeAda.kode;

    // P6.3/P6.4: SPD butuh no_spd & tgl_spd; Kwitansi/DP Riil butuh ditambah tgl_kwitansi (galatSyaratNomor).
    // Diminta eksplisit (templates) -> 409 seluruh permintaan; default (tanpa templates) -> kode itu dilewati + peringatan.
    const peringatanAwal: string[] = [];
    const galatPerKode = new Map<KodeSpj, string>();
    for (const k of kodeDiminta) {
      const g = galatSyaratNomor(k, lap);
      if (g) galatPerKode.set(k, g);
    }
    const pesanNomor = Array.from(new Set(galatPerKode.values()));
    if (eksplisit && pesanNomor.length > 0) return NextResponse.json({ ok: false, error: pesanNomor.join(" ") }, { status: 409 });
    const kodeProses = kodeDiminta.filter((k) => !galatPerKode.has(k));
    for (const g of pesanNomor) peringatanAwal.push(g);

    // Data bersama.
    // Galat query TIDAK boleh menjadi isian kosong pada dokumen.
    const hasilBaca = await Promise.all([
      sb.from("users").select("user_id, nama_lengkap, id_pegawai, nik, status_pegawai, pangkat, golongan, jabatan").eq("user_id", lap.user_id).maybeSingle(),
      sb.from("perjadin_kegiatan").select("urutan, jam_mulai, jam_selesai, uraian").eq("perjadin_id", perjadinId).order("urutan"),
      sb.from("perjadin_foto").select("urutan, drive_file_id").eq("perjadin_id", perjadinId).order("urutan"),
      lap.kec_tujuan_id ? sb.from("master_kecamatan").select("nama_kec").eq("kec_id", lap.kec_tujuan_id).maybeSingle() : Promise.resolve({ data: null }),
      lap.desa_tujuan_id ? sb.from("master_desa").select("nama_desa").eq("desa_id", lap.desa_tujuan_id).maybeSingle() : Promise.resolve({ data: null }),
      sb.from("penugasan_petugas").select("st_id").eq("tugas_id", lap.tugas_id).maybeSingle(),
    ]);
    for (const r of hasilBaca) {
      const e = (r as { error?: { message: string } | null }).error;
      if (e) throw new Error(e.message);
    }
    const [{ data: uData }, { data: butirData }, { data: fotoData }, { data: kecData }, { data: desaData }, { data: tugasData }] = hasilBaca;
    const user = uData as { nama_lengkap: string; id_pegawai: string | null; nik: string | null; status_pegawai: string | null; pangkat: string | null; golongan: string | null; jabatan: string | null } | null;
    if (!user) return NextResponse.json({ ok: false, error: "Data pelaksana tidak ditemukan." }, { status: 409 });

    let akun: string | null = null;
    type AnggaranRow = { program: string | null; kegiatan_anggaran: string | null; komponen: string | null; akun: string | null };
    let anggaran: AnggaranRow | null = null;
    if (keg.anggaran_id) {
      const { data: ang, error: eAng } = await sb.from("master_anggaran").select("program, kegiatan_anggaran, komponen, akun").eq("anggaran_id", keg.anggaran_id).maybeSingle();
      if (eAng) throw new Error(eAng.message);
      anggaran = (ang as AnggaranRow | null) ?? null;
      akun = anggaran?.akun ?? null;
    }
    let namaInstansi: string | null = null;
    let namaKecAsal: string | null = null;
    type Pejabat = { nama_lengkap: string; id_pegawai: string | null; nik: string | null; status_pegawai: string | null };
    let bendahara: Pejabat | null = null;
    let ppk: Pejabat | null = null;
    const perluKwitansi = kodeProses.includes("KWITANSI") || kodeProses.includes("DP_RIIL");
    if (kodeProses.includes("SPD_DEPAN") || perluKwitansi) {
      const { data: ins, error: eIns } = await sb.from("pengaturan_instansi").select("nama_instansi, default_kec_asal_id, bendahara_id, ppk_id").eq("id", 1).maybeSingle();
      if (eIns) throw new Error(eIns.message);
      const insR = ins as { nama_instansi: string | null; default_kec_asal_id: string | null; bendahara_id: string | null; ppk_id: string | null } | null;
      namaInstansi = insR?.nama_instansi ?? null;
      if (kodeProses.includes("SPD_DEPAN") || kodeProses.includes("KWITANSI")) {
        const kecAsalId = lap.kec_asal_id ?? insR?.default_kec_asal_id ?? null;
        if (kecAsalId) {
          const { data: ka, error: eKa } = await sb.from("master_kecamatan").select("nama_kec").eq("kec_id", kecAsalId).maybeSingle();
          if (eKa) throw new Error(eKa.message);
          namaKecAsal = (ka as { nama_kec: string } | null)?.nama_kec ?? null;
        }
      }
      if (perluKwitansi) {
        const idPejabat = [insR?.bendahara_id, insR?.ppk_id].filter((x): x is string => !!x);
        if (idPejabat.length > 0) {
          const { data: pj, error: ePj } = await sb.from("users").select("user_id, nama_lengkap, id_pegawai, nik, status_pegawai").in("user_id", idPejabat);
          if (ePj) throw new Error(ePj.message);
          const peta = new Map(((pj ?? []) as (Pejabat & { user_id: string })[]).map((u) => [u.user_id, u]));
          bendahara = insR?.bendahara_id ? peta.get(insR.bendahara_id) ?? null : null;
          ppk = insR?.ppk_id ? peta.get(insR.ppk_id) ?? null : null;
        }
      }
    }
    const nominal = nominalKwitansi(lap.total_biaya); // dibaca di server saja; tidak pernah masuk respons JSON
    let st: { no_surat: string; tgl_surat: string } | null = null;
    const stId = (tugasData as { st_id: string | null } | null)?.st_id;
    if (stId) {
      const { data: stData, error: eStData } = await sb.from("surat_tugas").select("no_surat, tgl_surat").eq("st_id", stId).maybeSingle();
      if (eStData) throw new Error(eStData.message);
      st = (stData as { no_surat: string; tgl_surat: string } | null) ?? null;
    }

    // Kolom petugas global ({{status_tugas}}, {{periode}}, dst.). Placeholder khusus dokumen menang bila namanya sama.
    const kolomOrang = (await ambilKolomPetugas(sb, [{ user_id: lap.user_id, tugas_id: lap.tugas_id }])).get(lap.tugas_id);

    // FD.1: field terpadu (semua dokumen SPJ boleh memakai field apa pun).
    const fieldUntuk = pengambilField(sb, id, perjadinId);

    // Folder Drive: sub-folder "4 - Perjadin & SPJ".
    let folderId: string;
    try {
      const peta = await ensureDriveFolderTree({
        tahunAnggaran: keg.tahun_anggaran,
        kodeKegiatan: keg.kode_kegiatan,
        namaKegiatan: keg.nama_kegiatan,
        kegiatanFolderId: keg.folder_drive_id ?? undefined,
      });
      folderId = peta.subfolders.perjadin;
      if (peta.kegiatanFolderId && peta.kegiatanFolderId !== keg.folder_drive_id) {
        await sb.from("kegiatan").update({ folder_drive_id: peta.kegiatanFolderId }).eq("kegiatan_id", id);
      }
    } catch (e) {
      console.error("[spj] drive", e);
      return NextResponse.json({ ok: false, error: pesanGalatDrive(e, "Gagal menyiapkan folder Google Drive.") }, { status: 502 });
    }

    const berhasil: { kode: KodeSpj; nama: string; pdf_url: string; docx_url: string }[] = [];
    const gagal: { kode: KodeSpj; nama: string; error: string }[] = [];
    const peringatan = new Set<string>(peringatanAwal);

    const mulaiMs = Date.now();
    for (const kode of kodeProses) {
      const namaDok = NAMA_SPJ[kode];
      const tolak = (error: string) => gagal.push({ kode, nama: namaDok, error });
      if (Date.now() - mulaiMs > BATAS_MULAI_DOKUMEN_MS) {
        tolak("Waktu permintaan hampir habis sebelum dokumen ini dimulai. Cetak ulang dokumen ini saja (pilih satu per satu).");
        continue;
      }

      // Syarat per dokumen.
      let hasil: HasilDokumen;
      if (kode === "LAP_PERJADIN") {
        const butir = (butirData ?? []) as { urutan: number; jam_mulai: string; jam_selesai: string; uraian: string }[];
        if (butir.length === 0) {
          tolak("Laporan belum memiliki butir kegiatan berjam.");
          continue;
        }
        if (!akun) peringatan.add("Kegiatan belum memiliki mata anggaran (master_anggaran.akun): {{kode_anggaran}} di Laporan Perjadin dikosongkan.");
        hasil = bangunDataLapPerjadin({
          namaPelaksana: user.nama_lengkap,
          namaDesaTujuan: (desaData as { nama_desa: string } | null)?.nama_desa ?? null,
          lokasiSpesifik: lap.lokasi_spesifik,
          namaKecTujuan: (kecData as { nama_kec: string } | null)?.nama_kec ?? null,
          tglBerangkat: tgl10(lap.tgl_berangkat),
          tglKembali: tgl10(lap.tgl_kembali),
          akun,
          judul: keg.nama_kegiatan,
          namaDikunjungi: lap.nama_dikunjungi,
          butir,
          foto: (fotoData ?? []) as { urutan: number; drive_file_id: string | null }[],
        });
      } else if (kode === "SPD_DEPAN") {
        if (!anggaran) peringatan.add("Kegiatan belum memiliki anggaran: program, kegiatan anggaran, komponen, dan mata anggaran di SPD dikosongkan.");
        if (!namaKecAsal) peringatan.add("Kecamatan asal belum ditentukan (laporan maupun default instansi): {{tempat_berangkat}} di SPD dikosongkan.");
        hasil = bangunDataSpdDepan({
          noSpd: String(lap.no_spd ?? ""),
          tglSpd: lap.tgl_spd,
          namaInstansi,
          namaPelaksana: user.nama_lengkap,
          maksud: keg.nama_kegiatan,
          namaKecAsal,
          namaDesaTujuan: (desaData as { nama_desa: string } | null)?.nama_desa ?? null,
          lokasiSpesifik: lap.lokasi_spesifik,
          namaKecTujuan: (kecData as { nama_kec: string } | null)?.nama_kec ?? null,
          tglBerangkat: tgl10(lap.tgl_berangkat),
          tglKembali: tgl10(lap.tgl_kembali),
          lamaHari: lap.lama_hari == null ? null : Number(lap.lama_hari),
          anggaran,
        });
      } else if (kode === "SPD_BELAKANG") {
        if (!st) {
          tolak("Surat tugas petugas ini belum dibuat (menu Surat Tugas). Nomor dan tanggal surat tugas dibutuhkan.");
          continue;
        }
        hasil = bangunDataSpdBelakang({ noSuratTugas: st.no_surat, tglSuratTugas: tgl10(st.tgl_surat), namaKegiatan: keg.nama_kegiatan });
      } else if (kode === "KWITANSI" || kode === "DP_RIIL") {
        if (nominal === null) {
          tolak("Nominal biaya laporan ini belum tersedia atau nol (total_biaya). Periksa tarif transport di menu Admin > Tarif & Anggaran, lalu buat ulang laporan/tanggalnya.");
          continue;
        }
        if (!ppk) {
          tolak("PPK belum diatur di Pengaturan Instansi (menu Admin > Instansi).");
          continue;
        }
        if (kode === "KWITANSI" && !bendahara) {
          tolak("Bendahara belum diatur di Pengaturan Instansi (menu Admin > Instansi).");
          continue;
        }
        if (kode === "KWITANSI") {
          if (!namaKecAsal) peringatan.add("Kecamatan asal belum ditentukan (laporan maupun default instansi): {{kec_asal}} di Kwitansi dikosongkan.");
          hasil = bangunDataKwitansi({
            nominal,
            lamaHari: lap.lama_hari == null ? null : Number(lap.lama_hari),
            namaKegiatan: keg.nama_kegiatan,
            namaKecAsal,
            namaKecTujuan: (kecData as { nama_kec: string } | null)?.nama_kec ?? null,
            tglKwitansi: lap.tgl_kwitansi,
            bendahara: bendahara as Pejabat,
            ppk,
            pelaksana: user,
          });
        } else {
          hasil = bangunDataDpRiil({ nominal, noSpd: String(lap.no_spd ?? ""), tglSpd: lap.tgl_spd, ppk, pelaksana: user });
        }
      } else {
        if (!st) {
          tolak("Surat tugas petugas ini belum dibuat (menu Surat Tugas). Nomor dan tanggal surat tugas dibutuhkan.");
          continue;
        }
        hasil = bangunDataPernyataan({
          user,
          noSuratTugas: st.no_surat,
          tglSuratTugas: tgl10(st.tgl_surat),
          tglBerangkat: tgl10(lap.tgl_berangkat),
          tglKembali: tgl10(lap.tgl_kembali),
        });
      }

      let templateId: string | null;
      try {
        templateId = await bacaTemplateId(kode);
      } catch (e) {
        console.error("[spj] template", kode, e);
        tolak("Gagal membaca template.");
        continue;
      }
      if (!templateId) {
        tolak(`Template ${kode} belum diisi Admin (menu Admin > Template Docs).`);
        continue;
      }

      let rendered: Awaited<ReturnType<typeof renderDocFromTemplate>> | null = null;
      try {
        rendered = await renderDocFromTemplate({
          templateId,
          outName: bersihkanNamaFile(namaBerkasSpj(kode, user.nama_lengkap, keg.kode_kegiatan, lap.perjadin_ke), namaDok),
          folderId,
          ...rakitDokumen({ ...(await fieldUntuk(templateId)), orang: kolomOrang, khusus: hasil.dataMap, tables: hasil.tables }),
          photos: hasil.photos,
        });

        // Satu baris dokumen_spj per (perjadin_id, kode_template): ada -> diperbarui, file lama baris ITU ke Sampah.
        const kolom = { drive_pdf_id: rendered.pdfId, drive_docx_id: rendered.docxId, generated_at: new Date().toISOString() };
        for (let coba = 0; ; coba++) {
          const { data: lamaData, error: lamaErr } = await sb
            .from("dokumen_spj")
            .select("spj_id, drive_pdf_id, drive_docx_id")
            .eq("perjadin_id", perjadinId)
            .eq("kode_template", kode)
            .limit(1);
          if (lamaErr) throw new Error(lamaErr.message);
          const lama = (lamaData as { spj_id: string; drive_pdf_id: string | null; drive_docx_id: string | null }[] | null)?.[0];
          if (lama) {
            const { error } = await sb.from("dokumen_spj").update(kolom).eq("spj_id", lama.spj_id);
            if (error) throw new Error(error.message);
            for (const fid of [lama.drive_pdf_id, lama.drive_docx_id]) {
              if (fid) await trashDriveFile(fid).catch((e) => console.error("[spj] trash lama", e));
            }
            break;
          }
          const { error } = await sb.from("dokumen_spj").insert({ perjadin_id: perjadinId, kegiatan_id: id, kode_template: kode, pembuat_daftar_id: null, ...kolom });
          if (!error) break;
          // Cetakan lain menyisipkan lebih dulu (indeks unik p8-23): ulangi sebagai pembaruan.
          if (error.code !== "23505" || coba > 0) throw new Error(error.message);
        }

        const hilang = (rendered.placeholderTidakDitemukan ?? []).filter((k) => hasil.kunciWajib.includes(k));
        if (hilang.length) peringatan.add(`Template ${kode} belum memuat placeholder: ${hilang.map((k) => `{{${k}}}`).join(", ")}.`);
        if (rendered.tabelTidakDitemukan?.length) peringatan.add(`Template ${kode}: baris tabel dengan {{${rendered.tabelTidakDitemukan.join("}}, {{")}}} tidak ditemukan.`);
        if (rendered.fotoTidakDitemukan?.length) peringatan.add(`Template ${kode}: placeholder foto tidak ditemukan (${rendered.fotoTidakDitemukan.join(", ")}).`);
        if (rendered.fotoGagal?.length) peringatan.add(`Template ${kode}: foto gagal disisipkan (${rendered.fotoGagal.join(", ")}). Pastikan file foto di Drive dapat dilihat dengan tautan.`);
        berhasil.push({ kode, nama: namaDok, pdf_url: tautanBerkas(s.userId, rendered.pdfId), docx_url: tautanBerkas(s.userId, rendered.docxId) });
      } catch (e) {
        console.error("[spj] item", kode, perjadinId, e);
        if (rendered) {
          for (const fid of [rendered.pdfId, rendered.docxId]) await trashDriveFile(fid).catch(() => undefined);
        }
        tolak(`Gagal membuat dokumen. Pastikan template ${kode} benar dan dapat diakses akun Drive penyimpan.`);
      }
    }

    catatAudit(req, { userId: s.userId, aksi: "SPJ_CETAK", entitas: "dokumen_spj", entitasId: perjadinId, kegiatanId: id, ringkasan: `Cetak SPJ: ${berhasil.length} berhasil, ${gagal.length} gagal`, metadata: { berhasil: berhasil.map((x) => x.kode), gagal: gagal.map((x) => x.kode) } });
    return NextResponse.json({ ok: berhasil.length > 0 || gagal.length === 0, berhasil, gagal, peringatan: Array.from(peringatan) });
  } catch (e) {
    console.error("[spj POST]", e);
    return NextResponse.json({ ok: false, error: "Gagal membuat dokumen SPJ." }, { status: 500 });
  }
}
