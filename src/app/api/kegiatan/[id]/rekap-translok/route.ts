import { NextRequest, NextResponse } from "next/server";
import { getKegiatanHak, requireSession } from "@/lib/auth";
import { ensureDriveFolderTree, pesanGalatDrive, trashDriveFile } from "@/lib/drive";
import { ambilKolomPetugas } from "@/lib/data-kolom-petugas";
import { renderDocFromTemplate } from "@/lib/docgen";
import { pengambilField } from "@/lib/data-field-dokumen";
import { rakitDokumen } from "@/lib/field-dokumen";
import { exportRekapTranslokExcel } from "@/lib/excel";
import { getSupabaseAdmin } from "@/lib/supabase";
import { tautanBerkas } from "@/lib/berkas";
import { ambilSemua, idPengguna, potong } from "@/lib/supabase-util";
import { RE_UUID, bersihkanNamaFile } from "@/lib/validators";
import {
  KODE_REKAP,
  NAMA_REKAP,
  bangunDataRekap,
  galatSyaratRekap,
  namaBerkasRekap,
  namaBerkasRekapXlsx,
  peringatanRekap,
  periksaPembuat,
  pilihPembuatDefault,
  susunBarisRekap,
  validasiFormatRekap,
  type AnggaranRekap,
  type KandidatPembuat,
  type LaporanRekap,
  type PejabatRekap,
  type PelaksanaRekap,
} from "@/lib/rekap-translok";
import { catatAudit } from "@/lib/audit";

/**
 * P6.5 — Rekap Translok (kumulatif per kegiatan; kontrak placeholder `REKAP_TRANSLOK`, Bagian 5).
 * Memuat nominal -> HANYA pengelola (bisaUbah, bukan Viewer; Aturan 20f / catatan Bagian 10). Petugas/Pengawas/Viewer -> 403.
 * Hanya laporan DISETUJUI yang direkap. Satu baris `dokumen_spj` per kegiatan (perjadin_id NULL, kode REKAP_TRANSLOK): buat ulang = diperbarui.
 *  GET  [?format=xlsx][&pembuat_daftar_id=]
 *        tanpa format -> { kegiatan, hak{bisaUbah, bisa_buat}, template_siap, siap{ppk, bendahara, pembuat}, ringkasan{jumlah_baris, total_biaya,
 *          belum_disetujui, dilewati}, pembuat{default, opsi[{user_id, nama_lengkap, peran}]}, dokumen{pdf_url, docx_url, generated_at, pembuat_daftar_id}|null, peringatan[] }
 *        format=xlsx   -> berkas .xlsx (angka saja, JUMLAH = SUM, TTD 3 pihak); tidak disimpan di Drive/DB.
 *  POST { pembuat_daftar_id?, format?: "PDF"|"DOCX"|"DOKUMEN"|"XLSX" }
 *        PDF/DOCX/DOKUMEN (default) -> { ok, nama_berkas, pdf_url, docx_url, jumlah_baris, total_biaya, peringatan[] } (keduanya selalu dibuat bersamaan)
 *        XLSX -> berkas .xlsx (sama dengan GET ?format=xlsx).
 * Tanpa `export const dynamic` (cacheComponents, Bagian 10).
 */

export const maxDuration = 60;

const MIME_XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

const KOLOM_LAP =
  "perjadin_id, perjadin_ke, user_id, tugas_id, tgl_berangkat, tgl_kembali, lama_hari, kec_asal_id, kec_tujuan_id, total_biaya, status_laporan";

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
  ketua_tim_id: string | null;
}
type UserRow = PelaksanaRekap & { user_id: string; is_aktif?: boolean | null };

type Galat = { status: number; error: string };
const galat = (status: number, error: string): Galat => ({ status, error });
const balasGalat = (g: Galat) => NextResponse.json({ ok: false, error: g.error }, { status: g.status });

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

/** Pengelola = Admin/Ketua Tim/Pembuat/Operator, bukan Viewer; tetap berlaku saat ARSIP (`bisaUbah` selalu false di sana). `bisaBuat` = pengelola & bukan ARSIP. */
function hakPengelola(akses: NonNullable<Awaited<ReturnType<typeof getKegiatanHak>>>, arsip: boolean): { pengelola: boolean; bisaBuat: boolean } {
  const pengelola = akses.isAdmin || akses.hak.peranSaya.some((p) => ["Ketua Tim", "Pembuat", "Operator"].includes(p));
  return { pengelola, bisaBuat: pengelola && !arsip };
}

async function bacaKegiatan(id: string): Promise<KegRow | null> {
  const { data, error } = await getSupabaseAdmin()
    .from("kegiatan")
    .select("kegiatan_id, kode_kegiatan, nama_kegiatan, tahun_anggaran, tipe_kegiatan, status_kegiatan, folder_drive_id, anggaran_id, ketua_tim_id, ada_translok")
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

async function bacaUsers(ids: string[]): Promise<Map<string, UserRow>> {
  const peta = new Map<string, UserRow>();
  const sb = getSupabaseAdmin();
  for (const bagian of potong(Array.from(new Set(ids.filter(Boolean))), 100)) {
    const { data, error } = await sb.from("users").select("user_id, nama_lengkap, id_pegawai, nik, status_pegawai, is_aktif").in("user_id", bagian);
    if (error) throw new Error(error.message);
    for (const u of (data ?? []) as UserRow[]) peta.set(u.user_id, u);
  }
  return peta;
}

interface DataRekap {
  keg: KegRow;
  anggaran: AnggaranRekap | null;
  kabupaten: string | null;
  ppk: PejabatRekap | null;
  bendahara: PejabatRekap | null;
  kandidat: KandidatPembuat[];
  pembuatId: string | null;
  pembuat: PejabatRekap | null;
  hasil: ReturnType<typeof susunBarisRekap>;
}

/** Baca semua data rekap (laporan kegiatan, referensi, pejabat, kandidat Pembuat Daftar). Pembuat diminta tak valid -> galat 422. */
async function muatRekap(keg: KegRow, pemanggilId: string, pembuatDiminta: string | null): Promise<{ galat: Galat } | { data: DataRekap }> {
  const sb = getSupabaseAdmin();
  const laporan = await ambilSemua<LaporanRekap>((a, b) =>
    sb.from("laporan_perjadin").select(KOLOM_LAP).eq("kegiatan_id", keg.kegiatan_id).order("created_at").order("perjadin_id").range(a, b),
  );

  const { data: insData, error: insErr } = await sb
    .from("pengaturan_instansi")
    .select("nama_kabupaten, default_kec_asal_id, bendahara_id, ppk_id")
    .eq("id", 1)
    .maybeSingle();
  if (insErr) throw new Error(insErr.message);
  const ins = insData as { nama_kabupaten: string | null; default_kec_asal_id: string | null; bendahara_id: string | null; ppk_id: string | null } | null;

  let anggaran: AnggaranRekap | null = null;
  if (keg.anggaran_id) {
    const { data, error } = await sb.from("master_anggaran").select("program, kegiatan_anggaran, output, komponen, akun").eq("anggaran_id", keg.anggaran_id).maybeSingle();
    if (error) throw new Error(error.message);
    anggaran = (data as AnggaranRekap | null) ?? null;
  }

  // Kandidat Pembuat Daftar = Ketua Tim kegiatan + kegiatan_role KETUA_TIM/OPERATOR (akun aktif).
  const { data: roleData, error: roleErr } = await sb.from("kegiatan_role").select("user_id, peran").eq("kegiatan_id", keg.kegiatan_id).in("peran", ["KETUA_TIM", "OPERATOR"]);
  if (roleErr) throw new Error(roleErr.message);
  const peranPer = new Map<string, "KETUA_TIM" | "OPERATOR">();
  if (keg.ketua_tim_id) peranPer.set(keg.ketua_tim_id, "KETUA_TIM");
  for (const r of (roleData ?? []) as { user_id: string; peran: "KETUA_TIM" | "OPERATOR" }[]) {
    if (!peranPer.has(r.user_id) || r.peran === "KETUA_TIM") peranPer.set(r.user_id, r.peran);
  }

  const semuaId = [
    ...laporan.map((l) => l.user_id),
    ...Array.from(peranPer.keys()),
    ...[ins?.ppk_id, ins?.bendahara_id].filter((x): x is string => !!x),
  ];
  const users = await bacaUsers(semuaId);

  const kandidat: KandidatPembuat[] = Array.from(peranPer.entries())
    .filter(([uid]) => users.get(uid)?.is_aktif !== false && users.has(uid))
    .map(([uid, peran]) => ({ user_id: uid, nama_lengkap: String(users.get(uid)?.nama_lengkap ?? ""), peran }))
    .sort((a, b) => (a.peran === b.peran ? a.nama_lengkap.localeCompare(b.nama_lengkap, "id") : a.peran === "KETUA_TIM" ? -1 : 1));

  let pembuatId = pembuatDiminta;
  if (pembuatId) {
    const tolak = periksaPembuat(pembuatId, kandidat);
    if (tolak) return { galat: galat(422, tolak) };
  } else {
    pembuatId = pilihPembuatDefault({ pemanggilId, ketuaTimId: keg.ketua_tim_id, kandidat });
  }

  const idKec = Array.from(
    new Set([...laporan.flatMap((l) => [l.kec_asal_id, l.kec_tujuan_id]), ins?.default_kec_asal_id].filter((x): x is string => !!x)),
  );
  const namaKec = new Map<string, string>();
  for (const bagian of potong(idKec, 100)) {
    const { data, error } = await sb.from("master_kecamatan").select("kec_id, nama_kec").in("kec_id", bagian);
    if (error) throw new Error(error.message);
    for (const k of (data ?? []) as { kec_id: string; nama_kec: string }[]) namaKec.set(k.kec_id, k.nama_kec);
  }

  const pelaksana = new Map<string, PelaksanaRekap>();
  for (const [uid, u] of users) pelaksana.set(uid, u);
  const hasil = susunBarisRekap(laporan, { pelaksana, namaKec, kecAsalDefaultId: ins?.default_kec_asal_id ?? null });

  return {
    data: {
      keg,
      anggaran,
      kabupaten: ins?.nama_kabupaten ?? null,
      ppk: ins?.ppk_id ? users.get(ins.ppk_id) ?? null : null,
      bendahara: ins?.bendahara_id ? users.get(ins.bendahara_id) ?? null : null,
      kandidat,
      pembuatId,
      pembuat: pembuatId ? users.get(pembuatId) ?? null : null,
      hasil,
    },
  };
}

/** Sesi -> UUID -> hak lihat (404) -> Lapangan (409) -> pengelola (403). Kembalikan konteks atau respons galat. */
async function siapkan(id: string, perluBuat: boolean): Promise<NextResponse | { userId: string; keg: KegRow; arsip: boolean }> {
  const s = await sesiAtauGalat();
  if (s instanceof NextResponse) return s;
  if (!RE_UUID.test(id)) return balasGalat(galat(404, "Kegiatan tidak ditemukan."));
  const akses = await getKegiatanHak(s.userId, id);
  if (!akses) return balasGalat(galat(404, "Kegiatan tidak ditemukan."));
  const keg = await bacaKegiatan(id);
  if (!keg) return balasGalat(galat(404, "Kegiatan tidak ditemukan."));
  if (keg.tipe_kegiatan !== "LAPANGAN") return balasGalat(galat(409, "Rekap Translok hanya untuk kegiatan Lapangan."));
  if (keg.ada_translok === false) return balasGalat(galat(409, "Translok nonaktif untuk kegiatan ini."));
  const arsip = keg.status_kegiatan === "ARSIP";
  const { pengelola, bisaBuat } = hakPengelola(akses, arsip);
  if (!pengelola) return balasGalat(galat(403, "Rekap Translok memuat nominal biaya dan hanya dapat diakses Ketua Tim/Operator."));
  if (perluBuat && !bisaBuat) return balasGalat(galat(409, "Kegiatan sudah diarsipkan."));
  return { userId: s.userId, keg, arsip };
}

function berkasXlsx(d: DataRekap): NextResponse {
  const bangun = bangunDataRekap({
    namaKegiatan: d.keg.nama_kegiatan,
    anggaran: d.anggaran,
    kabupaten: d.kabupaten,
    baris: d.hasil.baris,
    total: d.hasil.total,
    ppk: d.ppk as PejabatRekap,
    bendahara: d.bendahara as PejabatRekap,
    pembuat: d.pembuat as PejabatRekap,
  });
  const buf = exportRekapTranslokExcel(bangun.excel);
  const nama = bersihkanNamaFile(namaBerkasRekapXlsx(d.keg.kode_kegiatan), "Rekap Translok.xlsx");
  return new NextResponse(new Uint8Array(buf), {
    status: 200,
    headers: {
      "Content-Type": MIME_XLSX,
      "Content-Disposition": `attachment; filename="rekap-translok.xlsx"; filename*=UTF-8''${encodeURIComponent(nama)}`,
      "Cache-Control": "no-store",
    },
  });
}

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  try {
    const k = await siapkan(id, false);
    if (k instanceof NextResponse) return k;

    const fmt = req.nextUrl.searchParams.get("format");
    const f = validasiFormatRekap(fmt);
    if (f.galat) return balasGalat(galat(422, f.galat));
    const pembuatQ = req.nextUrl.searchParams.get("pembuat_daftar_id");
    if (pembuatQ && !RE_UUID.test(pembuatQ)) return balasGalat(galat(422, "pembuat_daftar_id tidak valid."));

    const m = await muatRekap(k.keg, k.userId, pembuatQ || null);
    if ("galat" in m) return balasGalat(m.galat);
    const d = m.data;

    if (fmt && f.format === "XLSX") {
      const tolak = galatSyaratRekap({ jumlahBaris: d.hasil.baris.length, ppk: d.ppk, bendahara: d.bendahara, pembuat: d.pembuat });
      if (tolak) return balasGalat(galat(409, tolak));
      return berkasXlsx(d);
    }

    const sb = getSupabaseAdmin();
    const { data: dokData, error: dokErr } = await sb
      .from("dokumen_spj")
      .select("drive_pdf_id, drive_docx_id, generated_at, pembuat_daftar_id")
      .eq("kegiatan_id", k.keg.kegiatan_id)
      .eq("kode_template", KODE_REKAP)
      .is("perjadin_id", null)
      .order("generated_at", { ascending: false })
      .limit(1);
    if (dokErr) throw new Error(dokErr.message);
    const dok = (dokData as { drive_pdf_id: string | null; drive_docx_id: string | null; generated_at: string | null; pembuat_daftar_id: string | null }[] | null)?.[0];

    return NextResponse.json({
      kegiatan: { kegiatan_id: k.keg.kegiatan_id, kode_kegiatan: k.keg.kode_kegiatan, nama_kegiatan: k.keg.nama_kegiatan },
      hak: { bisaUbah: true, bisa_buat: !k.arsip },
      template_siap: !!(await bacaTemplateId(KODE_REKAP)),
      siap: { ppk: !!d.ppk, bendahara: !!d.bendahara, pembuat: !!d.pembuat },
      ringkasan: {
        jumlah_baris: d.hasil.baris.length,
        total_biaya: d.hasil.total,
        belum_disetujui: d.hasil.belumDisetujui,
        dilewati: d.hasil.dilewati.length,
      },
      pembuat: { default: d.pembuatId, opsi: d.kandidat },
      dokumen: dok
        ? {
            pdf_url: tautanBerkas(k.userId, dok.drive_pdf_id),
            docx_url: tautanBerkas(k.userId, dok.drive_docx_id),
            generated_at: dok.generated_at,
            pembuat_daftar_id: dok.pembuat_daftar_id,
          }
        : null,
      peringatan: peringatanRekap(d.hasil),
    });
  } catch (e) {
    console.error("[rekap-translok GET]", e);
    return balasGalat(galat(500, "Gagal membaca data Rekap Translok."));
  }
}

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  let body: { pembuat_daftar_id?: unknown; format?: unknown };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    body = {};
  }
  try {
    const k = await siapkan(id, true);
    if (k instanceof NextResponse) return k;

    const f = validasiFormatRekap(body?.format);
    if (f.galat) return balasGalat(galat(422, f.galat));
    const pembuatId = body?.pembuat_daftar_id === undefined || body?.pembuat_daftar_id === null || body?.pembuat_daftar_id === "" ? null : String(body.pembuat_daftar_id);
    if (pembuatId && !RE_UUID.test(pembuatId)) return balasGalat(galat(422, "pembuat_daftar_id tidak valid."));

    const m = await muatRekap(k.keg, k.userId, pembuatId);
    if ("galat" in m) return balasGalat(m.galat);
    const d = m.data;
    const tolak = galatSyaratRekap({ jumlahBaris: d.hasil.baris.length, ppk: d.ppk, bendahara: d.bendahara, pembuat: d.pembuat });
    if (tolak) return balasGalat(galat(409, tolak));

    if (f.format === "XLSX") return berkasXlsx(d);

    const templateId = await bacaTemplateId(KODE_REKAP);
    if (!templateId) return balasGalat(galat(409, `Template ${KODE_REKAP} belum diisi Admin (menu Admin > Template Docs).`));

    const sb = getSupabaseAdmin();
    let folderId: string;
    try {
      const peta = await ensureDriveFolderTree({
        tahunAnggaran: k.keg.tahun_anggaran,
        kodeKegiatan: k.keg.kode_kegiatan,
        namaKegiatan: k.keg.nama_kegiatan,
        kegiatanFolderId: k.keg.folder_drive_id ?? undefined,
      });
      folderId = peta.subfolders.perjadin;
      if (peta.kegiatanFolderId && peta.kegiatanFolderId !== k.keg.folder_drive_id) {
        await sb.from("kegiatan").update({ folder_drive_id: peta.kegiatanFolderId }).eq("kegiatan_id", k.keg.kegiatan_id);
      }
    } catch (e) {
      console.error("[rekap-translok] drive", e);
      return balasGalat(galat(502, pesanGalatDrive(e, "Gagal menyiapkan folder Google Drive.")));
    }

    const kolom = await ambilKolomPetugas(sb, d.hasil.baris);
    const fieldUntuk = pengambilField(sb, k.keg.kegiatan_id);
    const bangun = bangunDataRekap({
      kolom,
      namaKegiatan: d.keg.nama_kegiatan,
      anggaran: d.anggaran,
      kabupaten: d.kabupaten,
      baris: d.hasil.baris,
      total: d.hasil.total,
      ppk: d.ppk as PejabatRekap,
      bendahara: d.bendahara as PejabatRekap,
      pembuat: d.pembuat as PejabatRekap,
    });
    const peringatan = new Set<string>(peringatanRekap(d.hasil));
    if (!d.anggaran) peringatan.add("Kegiatan belum memiliki anggaran: program, kegiatan, output, komponen, dan akun di Rekap dikosongkan.");
    if (!String(d.kabupaten ?? "").trim()) peringatan.add("Nama kabupaten belum diatur di Pengaturan Instansi: {{kabupaten}} dikosongkan.");

    const namaBerkas = bersihkanNamaFile(namaBerkasRekap(d.keg.kode_kegiatan), NAMA_REKAP);
    let rendered: Awaited<ReturnType<typeof renderDocFromTemplate>> | null = null;
    try {
      rendered = await renderDocFromTemplate({ templateId, outName: namaBerkas, folderId, ...rakitDokumen({ ...(await fieldUntuk(templateId)), khusus: bangun.dataMap, tables: bangun.tables }) });

      // Satu baris dokumen_spj per kegiatan (perjadin_id NULL): ada -> diperbarui, file lama ke Sampah.
      const { data: lamaData, error: lamaErr } = await sb
        .from("dokumen_spj")
        .select("spj_id, drive_pdf_id, drive_docx_id")
        .eq("kegiatan_id", k.keg.kegiatan_id)
        .eq("kode_template", KODE_REKAP)
        .is("perjadin_id", null);
      if (lamaErr) throw new Error(lamaErr.message);
      const lama = (lamaData ?? []) as { spj_id: string; drive_pdf_id: string | null; drive_docx_id: string | null }[];
      const kolom = { drive_pdf_id: rendered.pdfId, drive_docx_id: rendered.docxId, generated_at: new Date().toISOString(), pembuat_daftar_id: d.pembuatId };
      if (lama.length > 0) {
        const { error } = await sb.from("dokumen_spj").update(kolom).eq("spj_id", lama[0].spj_id);
        if (error) throw new Error(error.message);
        for (const baris of lama) {
          for (const fid of [baris.drive_pdf_id, baris.drive_docx_id]) {
            if (fid) await trashDriveFile(fid).catch((e) => console.error("[rekap-translok] trash lama", e));
          }
        }
      } else {
        const { error } = await sb.from("dokumen_spj").insert({ perjadin_id: null, kegiatan_id: k.keg.kegiatan_id, kode_template: KODE_REKAP, ...kolom });
        if (error) throw new Error(error.message);
      }

      const hilang = (rendered.placeholderTidakDitemukan ?? []).filter((x) => bangun.kunciWajib.includes(x));
      if (hilang.length) peringatan.add(`Template ${KODE_REKAP} belum memuat placeholder: ${hilang.map((x) => `{{${x}}}`).join(", ")}.`);
      if (rendered.tabelTidakDitemukan?.length) peringatan.add(`Template ${KODE_REKAP}: baris tabel dengan {{${rendered.tabelTidakDitemukan.join("}}, {{")}}} tidak ditemukan.`);
    } catch (e) {
      console.error("[rekap-translok] render", e);
      if (rendered) {
        for (const fid of [rendered.pdfId, rendered.docxId]) await trashDriveFile(fid).catch(() => undefined);
      }
      return balasGalat(galat(500, pesanGalatDrive(e, `Gagal membuat ${NAMA_REKAP}. Pastikan template ${KODE_REKAP} benar dan dapat diakses akun Drive penyimpan.`)));
    }

    catatAudit(req, { userId: k.userId, aksi: "REKAP_TRANSLOK_CETAK", entitas: "dokumen_spj", entitasId: null, kegiatanId: id, ringkasan: "Cetak rekap translok", metadata: { baris: d.hasil.baris.length, total: d.hasil.total } });
    return NextResponse.json({
      ok: true,
      nama_berkas: namaBerkas,
      pdf_url: tautanBerkas(k.userId, rendered.pdfId),
      docx_url: tautanBerkas(k.userId, rendered.docxId),
      jumlah_baris: d.hasil.baris.length,
      total_biaya: d.hasil.total,
      peringatan: Array.from(peringatan),
    });
  } catch (e) {
    console.error("[rekap-translok POST]", e);
    return balasGalat(galat(500, pesanGalatDrive(e, "Gagal membuat Rekap Translok.")));
  }
}
