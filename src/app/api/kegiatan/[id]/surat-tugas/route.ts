import { NextRequest, NextResponse } from "next/server";
import { getKegiatanHak, requireSession } from "@/lib/auth";
import { ensureDriveFolderTree, trashDriveFile } from "@/lib/drive";
import { renderDocFromTemplate } from "@/lib/docgen";
import { getSupabaseAdmin } from "@/lib/supabase";
import { ambilSemua, idPengguna, potong } from "@/lib/supabase-util";
import { formatTanggalKegiatan } from "@/lib/format-tanggal";
import {
  NAMA_STATUS_TUGAS,
  MAKS_ST_SEKALI,
  RE_UUID,
  STATUS_TUGAS,
  bersihkanNamaFile,
  validateSuratTugasLampiran,
  validateSuratTugasPerOrang,
  type JenisLampiran,
  type StatusTugas,
} from "@/lib/validators";

/**
 * P4.2 — Surat Tugas mode PER_ORANG (template Google Docs kode ST_INDIVIDU). Nomor ST beda per orang.
 * P4.3 — Surat Tugas mode LAMPIRAN (template ST_LAMPIRAN). Satu ST per status tugas (PENDATAAN / PENGAWASAN / SUPERVISI),
 *        nomor beda per kategori; semua petugas berstatus itu masuk tabel lampiran satu dokumen.
 *  GET  -> { kegiatan, hak{bisaUbah, lihat_semua}, template_siap, template_lampiran_siap, pejabat_default, users[], maks_sekali, items[], kelompok[] }
 *  POST (PER_ORANG) -> { tgl_surat, pejabat_ttd_id?, items:[{tugas_id, no_surat}] } (maks MAKS_ST_SEKALI)
 *          => { ok, berhasil[], gagal[], peringatan[] }. Penugasan yang sudah ber-ST PER_ORANG dibuat ulang
 *          (baris surat_tugas yang sama diperbarui, file Drive lama dipindah ke Sampah).
 *  POST (LAMPIRAN) -> { mode:"LAMPIRAN", tgl_surat, pejabat_ttd_id?, gabung?:false, items:[{status_tugas, jenis:"MITRA"|"ASN", no_surat}] } (maks 6)
 *          T1a: default satu surat per status tugas per jenis (Mitra/ASN, dari users.status_pegawai). gabung:true -> satu surat per status tugas (jenis dibaca "SEMUA", maks 3).
 *          Surat Lampiran lama berpola lain (pisah <-> gabung) ditolak; pengguna menghapusnya dulu (DELETE).
 *          => { ok, berhasil[{kunci, nama, jumlah, no_surat, pdf_url, docx_url}], gagal[{kunci, nama, error}], peringatan[] }.
 *          Membuat ulang = baris surat_tugas kelompok itu diperbarui (st_id tetap), semua petugas kelompok diarahkan ke st_id itu.
 * P4.3b — Dasar Surat Tugas (Menimbang) dari kolom kegiatan.dasar_surat_* + sebutan_tugas, dikirim sebagai placeholder
 *        {{dasar_surat_pengirim}}, {{dasar_surat_nomor}}, {{dasar_surat_tanggal}}, {{dasar_surat_perihal}}, {{sebutan_tugas}}.
 *        Belum lengkap -> 409 (kedua mode POST).
 * Hasil disimpan di sub-folder Drive "2 - Persiapan" + baris surat_tugas + penugasan_petugas.st_id.
 */

export const maxDuration = 60;

const KODE_TEMPLATE = "ST_INDIVIDU";
const KODE_TEMPLATE_LAMPIRAN = "ST_LAMPIRAN";
const KOLOM_TUGAS = "tugas_id, st_id, user_id, pengawas_id, status_tugas, uraian_kegiatan, tgl_mulai_tugas, tgl_selesai_tugas, kec_id, desa_id";
const KOLOM_ST = "st_id, no_surat, tgl_surat, mode_cetak, status_tugas_group, drive_pdf_id, drive_docx_id";
const PERAN_LIHAT_SEMUA = ["Admin", "Ketua Tim", "Pembuat", "Operator"];
const BULAN = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];

interface KegRow {
  kegiatan_id: string;
  kode_kegiatan: string;
  nama_kegiatan: string;
  tahun_anggaran: number;
  tipe_kegiatan: string;
  status_kegiatan: string;
  folder_drive_id: string | null;
  dasar_surat_pengirim: string | null;
  dasar_surat_nomor: string | null;
  dasar_surat_tanggal: string | null;
  dasar_surat_perihal: string | null;
  sebutan_tugas: string | null;
}
interface TugasRow {
  tugas_id: string;
  st_id: string | null;
  user_id: string;
  pengawas_id: string | null;
  status_tugas: StatusTugas;
  uraian_kegiatan: string;
  tgl_mulai_tugas: string;
  tgl_selesai_tugas: string;
  kec_id: string | null;
  desa_id: string | null;
}
interface StRow {
  st_id: string;
  no_surat: string;
  tgl_surat: string;
  mode_cetak: string;
  status_tugas_group: string | null;
  drive_pdf_id: string | null;
  drive_docx_id: string | null;
}

/** Urutan surat tugas: status tugas (Pendataan, Pengawasan, Supervisi), lalu Mitra sebelum ASN, lalu nama. */
const urutPegawai = (s: string | null | undefined) => (s === "MITRA" ? 0 : s === "ASN" ? 1 : 2);
type KunciUrut = { status_tugas: StatusTugas; status_pegawai: string | null | undefined; nama: string };
const bandingUrut = (a: KunciUrut, b: KunciUrut) =>
  STATUS_TUGAS.indexOf(a.status_tugas) - STATUS_TUGAS.indexOf(b.status_tugas) ||
  urutPegawai(a.status_pegawai) - urutPegawai(b.status_pegawai) ||
  a.nama.localeCompare(b.nama, "id");

/** T1a — jenis pegawai: bukan MITRA dianggap ASN. SEMUA = Mitra+ASN satu surat. */
const jenisDari = (sp: string | null | undefined): "MITRA" | "ASN" => (sp === "MITRA" ? "MITRA" : "ASN");
const cocokJenis = (j: JenisLampiran, sp: string | null | undefined) => j === "SEMUA" || jenisDari(sp) === j;
const LABEL_JENIS: Record<JenisLampiran, string> = { MITRA: "Mitra", ASN: "ASN", SEMUA: "ASN & Mitra" };
const namaKelompok = (status: StatusTugas, j: JenisLampiran) =>
  j === "SEMUA" ? NAMA_STATUS_TUGAS[status] : `${NAMA_STATUS_TUGAS[status]} (${LABEL_JENIS[j]})`;
/** Jenis tiap surat Lampiran = komposisi status_pegawai anggotanya saat ini. */
function hitungJenisSt(rows: { st_id: string | null; status_pegawai: string | null | undefined }[]): Map<string, JenisLampiran> {
  const m = new Map<string, Set<"MITRA" | "ASN">>();
  for (const r of rows) {
    if (!r.st_id) continue;
    if (!m.has(r.st_id)) m.set(r.st_id, new Set());
    m.get(r.st_id)!.add(jenisDari(r.status_pegawai));
  }
  const hasil = new Map<string, JenisLampiran>();
  for (const [k, set] of m) hasil.set(k, set.size > 1 ? "SEMUA" : (Array.from(set)[0] as JenisLampiran));
  return hasil;
}

const urlDrive = (id: string | null) => (id ? `https://drive.google.com/file/d/${id}/view` : null);

function tglIndo(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return `${d} ${BULAN[m - 1]} ${y}`;
}

const PESAN_DASAR_KOSONG = "Lengkapi Dasar Surat Tugas di data kegiatan (menu Kegiatan > Ubah: pengirim, nomor, tanggal, dan perihal surat) sebelum membuat surat tugas.";
const KUNCI_DASAR = ["dasar_surat_pengirim", "dasar_surat_nomor", "dasar_surat_tanggal", "dasar_surat_perihal", "sebutan_tugas"];

function dasarLengkap(k: KegRow): boolean {
  return !!(k.dasar_surat_pengirim && k.dasar_surat_nomor && k.dasar_surat_tanggal && k.dasar_surat_perihal);
}

function dataDasar(k: KegRow): Record<string, string> {
  return {
    dasar_surat_pengirim: k.dasar_surat_pengirim ?? "",
    dasar_surat_nomor: k.dasar_surat_nomor ?? "",
    dasar_surat_tanggal: k.dasar_surat_tanggal ? tglIndo(String(k.dasar_surat_tanggal).slice(0, 10)) : "",
    dasar_surat_perihal: k.dasar_surat_perihal ?? "",
    sebutan_tugas: k.sebutan_tugas || "Petugas",
  };
}

function peringatanDasar(r: { placeholderTidakDitemukan?: string[] }, kode: string): string | null {
  return r.placeholderTidakDitemukan?.some((x) => KUNCI_DASAR.includes(x))
    ? `Template ${kode} belum memuat sebagian placeholder Dasar Surat Tugas (${KUNCI_DASAR.map((x) => `{{${x}}}`).join(", ")}). Sunting kalimat "Menimbang" di template.`
    : null;
}

async function sesiAtauGalat(): Promise<{ userId: string } | NextResponse> {
  try {
    const sesi = await requireSession();
    const userId = idPengguna(sesi);
    if (!userId) return NextResponse.json({ ok: false, error: "Sesi tidak valid." }, { status: 401 });
    return { userId };
  } catch (e) {
    const pesan = e instanceof Error ? e.message : "";
    if (pesan === "MUST_CHANGE_PASSWORD") {
      return NextResponse.json({ ok: false, error: "Anda harus mengganti password terlebih dahulu." }, { status: 403 });
    }
    return NextResponse.json({ ok: false, error: "Sesi berakhir. Silakan login ulang." }, { status: 401 });
  }
}

async function bacaKegiatan(id: string): Promise<KegRow | null> {
  const { data, error } = await getSupabaseAdmin()
    .from("kegiatan")
    .select("kegiatan_id, kode_kegiatan, nama_kegiatan, tahun_anggaran, tipe_kegiatan, status_kegiatan, folder_drive_id, dasar_surat_pengirim, dasar_surat_nomor, dasar_surat_tanggal, dasar_surat_perihal, sebutan_tugas")
    .eq("kegiatan_id", id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return (data as KegRow | null) ?? null;
}

async function bacaTemplate(kode: string = KODE_TEMPLATE): Promise<{ template_id: string; google_doc_id: string } | null> {
  const { data, error } = await getSupabaseAdmin()
    .from("master_template_doc")
    .select("template_id, google_doc_id")
    .eq("kode_template", kode)
    .eq("is_aktif", true)
    .limit(1);
  if (error) throw new Error(error.message);
  const r = (data as { template_id: string; google_doc_id: string }[] | null)?.[0];
  return r?.google_doc_id ? { template_id: String(r.template_id), google_doc_id: String(r.google_doc_id) } : null;
}

async function bacaStByIds(ids: string[]): Promise<Map<string, StRow>> {
  const peta = new Map<string, StRow>();
  const sb = getSupabaseAdmin();
  for (const bagian of potong(Array.from(new Set(ids)), 100)) {
    const { data, error } = await sb
      .from("surat_tugas")
      .select(KOLOM_ST)
      .in("st_id", bagian);
    if (error) throw new Error(error.message);
    for (const r of (data ?? []) as StRow[]) peta.set(r.st_id, r);
  }
  return peta;
}

async function defaultPejabat(): Promise<{ user_id: string; nama: string } | null> {
  const sb = getSupabaseAdmin();
  const { data: ins } = await sb.from("pengaturan_instansi").select("default_pejabat_ttd_st_id").eq("id", 1).maybeSingle();
  const uid = (ins as { default_pejabat_ttd_st_id: string | null } | null)?.default_pejabat_ttd_st_id;
  if (!uid) return null;
  const { data: u } = await sb.from("users").select("user_id, nama_lengkap").eq("user_id", uid).maybeSingle();
  const r = u as { user_id: string; nama_lengkap: string } | null;
  return r ? { user_id: r.user_id, nama: r.nama_lengkap } : null;
}

export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const s = await sesiAtauGalat();
  if (s instanceof NextResponse) return s;
  if (!RE_UUID.test(id)) return NextResponse.json({ ok: false, error: "Kegiatan tidak ditemukan." }, { status: 404 });

  try {
    const akses = await getKegiatanHak(s.userId, id);
    if (!akses) return NextResponse.json({ ok: false, error: "Kegiatan tidak ditemukan." }, { status: 404 });
    const keg = await bacaKegiatan(id);
    if (!keg) return NextResponse.json({ ok: false, error: "Kegiatan tidak ditemukan." }, { status: 404 });

    const sb = getSupabaseAdmin();
    const bisaUbah = !!akses.hak.bisaUbah && keg.status_kegiatan !== "ARSIP";
    const lihatSemua = akses.isAdmin || akses.hak.peranSaya.some((p) => PERAN_LIHAT_SEMUA.includes(p));

    let tugas = await ambilSemua<TugasRow>((a, b) =>
      sb
        .from("penugasan_petugas")
        .select("tugas_id, st_id, user_id, pengawas_id, status_tugas, uraian_kegiatan, tgl_mulai_tugas, tgl_selesai_tugas, kec_id, desa_id")
        .eq("kegiatan_id", id)
        .order("created_at")
        .order("tugas_id")
        .range(a, b),
    );
    if (!lihatSemua) tugas = tugas.filter((t) => t.user_id === s.userId || t.pengawas_id === s.userId);

    const nama = new Map<string, string>();
    const statusPegawai = new Map<string, string | null>();
    for (const bagian of potong(Array.from(new Set(tugas.map((t) => t.user_id))), 100)) {
      const { data, error } = await sb.from("users").select("user_id, nama_lengkap, status_pegawai").in("user_id", bagian);
      if (error) throw new Error(error.message);
      for (const u of (data ?? []) as { user_id: string; nama_lengkap: string; status_pegawai: string | null }[]) {
        nama.set(u.user_id, u.nama_lengkap);
        statusPegawai.set(u.user_id, u.status_pegawai);
      }
    }
    const stMap = await bacaStByIds(tugas.map((t) => t.st_id).filter((x): x is string => !!x));

    const items = tugas
      .map((t) => {
        const st = t.st_id ? stMap.get(t.st_id) : null;
        return {
          tugas_id: t.tugas_id,
          user_id: t.user_id,
          nama: nama.get(t.user_id) ?? "-",
          status_tugas: t.status_tugas,
          status_pegawai: statusPegawai.get(t.user_id) ?? null,
          st: st
            ? {
                st_id: st.st_id,
                no_surat: st.no_surat,
                tgl_surat: st.tgl_surat,
                mode_cetak: st.mode_cetak,
                pdf_url: urlDrive(st.drive_pdf_id),
                docx_url: urlDrive(st.drive_docx_id),
              }
            : null,
        };
      })
      .sort(bandingUrut);

    let users: { user_id: string; nama_lengkap: string; jabatan: string }[] = [];
    let pejabatDefault: { user_id: string; nama: string } | null = null;
    if (bisaUbah) {
      users = await ambilSemua((a, b) =>
        sb.from("users").select("user_id, nama_lengkap, jabatan").eq("is_aktif", true).eq("status_pegawai", "ASN").order("nama_lengkap").order("user_id").range(a, b),
      );
      pejabatDefault = await defaultPejabat();
    }

    // Kelompok LAMPIRAN (T1a): default per status tugas x jenis (Mitra/ASN); gabung = per status tugas saja.
    const jenisPerSt = hitungJenisSt(tugas.map((t) => ({ st_id: t.st_id, status_pegawai: statusPegawai.get(t.user_id) })));
    const bangunKelompok = (gabung: boolean) =>
      STATUS_TUGAS.flatMap((status) =>
        (gabung ? (["SEMUA"] as const) : (["MITRA", "ASN"] as const)).flatMap((jenis) => {
          const anggota = tugas.filter((t) => t.status_tugas === status && cocokJenis(jenis, statusPegawai.get(t.user_id)));
          if (anggota.length === 0) return [];
          const stIds = Array.from(new Set(anggota.map((t) => t.st_id).filter((x): x is string => !!x)));
          const st = stIds.map((x) => stMap.get(x)).find((x) => x && x.mode_cetak === "LAMPIRAN" && x.status_tugas_group === status && jenisPerSt.get(x.st_id) === jenis) ?? null;
          return [
            {
              kunci: `${status}:${jenis}`,
              status_tugas: status,
              jenis,
              nama_kelompok: namaKelompok(status, jenis),
              jumlah: anggota.length,
              nama: anggota
                .map((t) => ({ status_tugas: t.status_tugas, status_pegawai: statusPegawai.get(t.user_id), nama: nama.get(t.user_id) ?? "-" }))
                .sort(bandingUrut)
                .map((x) => x.nama),
              // petugas yang belum tercantum di lampiran terbitan (ditambah sesudah ST dibuat, atau masih ber-ST lain)
              belum_masuk: st ? anggota.filter((t) => t.st_id !== st.st_id).length : anggota.length,
              per_orang: anggota.filter((t) => t.st_id && stMap.get(t.st_id)?.mode_cetak === "PER_ORANG").length,
              // petugas yang masih di surat Lampiran berpola lain (pisah <-> gabung): surat lama harus dihapus dulu
              konflik: anggota.filter((t) => {
                const x = t.st_id ? stMap.get(t.st_id) : null;
                return !!x && x.mode_cetak === "LAMPIRAN" && jenisPerSt.get(x.st_id) !== jenis;
              }).length,
              st: st
                ? {
                    st_id: st.st_id,
                    no_surat: st.no_surat,
                    tgl_surat: st.tgl_surat,
                    mode_cetak: st.mode_cetak,
                    pdf_url: urlDrive(st.drive_pdf_id),
                    docx_url: urlDrive(st.drive_docx_id),
                  }
                : null,
            },
          ];
        }),
      );
    const kelompok = bangunKelompok(false);
    const kelompokGabung = bangunKelompok(true);

    const templ = await bacaTemplate();
    const templLampiran = await bacaTemplate(KODE_TEMPLATE_LAMPIRAN);
    return NextResponse.json({
      kegiatan: { kegiatan_id: keg.kegiatan_id, kode_kegiatan: keg.kode_kegiatan, nama_kegiatan: keg.nama_kegiatan, status_kegiatan: keg.status_kegiatan },
      hak: { bisaUbah, lihat_semua: lihatSemua },
      template_siap: !!templ,
      template_lampiran_siap: !!templLampiran,
      kelompok,
      kelompok_gabung: kelompokGabung,
      pejabat_default: pejabatDefault,
      maks_sekali: MAKS_ST_SEKALI,
      users,
      items,
    });
  } catch (e) {
    console.error("[surat-tugas GET]", e);
    return NextResponse.json({ ok: false, error: "Gagal memuat data surat tugas." }, { status: 500 });
  }
}

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const s = await sesiAtauGalat();
  if (s instanceof NextResponse) return s;
  if (!RE_UUID.test(id)) return NextResponse.json({ ok: false, error: "Kegiatan tidak ditemukan." }, { status: 404 });

  let raw: unknown = null;
  try {
    raw = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Body harus berupa JSON." }, { status: 422 });
  }
  if (raw && typeof raw === "object" && String((raw as Record<string, unknown>).mode ?? "").toUpperCase() === "LAMPIRAN") {
    return postLampiran(s.userId, id, raw);
  }
  const v = validateSuratTugasPerOrang(raw);
  if (!v.ok) return NextResponse.json({ ok: false, error: v.errors[0], errors: v.errors }, { status: 422 });
  const input = v.data;

  try {
    const akses = await getKegiatanHak(s.userId, id);
    if (!akses) return NextResponse.json({ ok: false, error: "Kegiatan tidak ditemukan." }, { status: 404 });
    const keg = await bacaKegiatan(id);
    if (!keg) return NextResponse.json({ ok: false, error: "Kegiatan tidak ditemukan." }, { status: 404 });
    if (keg.status_kegiatan === "ARSIP") return NextResponse.json({ ok: false, error: "Kegiatan sudah diarsipkan (hanya-lihat)." }, { status: 409 });
    if (!akses.hak.bisaUbah) return NextResponse.json({ ok: false, error: "Anda tidak berhak membuat surat tugas kegiatan ini." }, { status: 403 });
    if (keg.tipe_kegiatan !== "LAPANGAN") return NextResponse.json({ ok: false, error: "Surat tugas hanya untuk kegiatan Lapangan." }, { status: 409 });

    if (!dasarLengkap(keg)) return NextResponse.json({ ok: false, error: PESAN_DASAR_KOSONG }, { status: 409 });
    const templ = await bacaTemplate();
    if (!templ) {
      return NextResponse.json({ ok: false, error: `Template ${KODE_TEMPLATE} belum diisi Admin (menu Template & Upload).` }, { status: 409 });
    }

    const sb = getSupabaseAdmin();

    // Pejabat penandatangan: pilihan form, atau default Pengaturan Instansi.
    let pejabatId = input.pejabat_ttd_id;
    if (!pejabatId) pejabatId = (await defaultPejabat())?.user_id ?? null;
    if (!pejabatId) {
      return NextResponse.json({ ok: false, error: "Pejabat penandatangan belum dipilih dan belum ada default di Pengaturan Instansi." }, { status: 409 });
    }
    const { data: pj } = await sb.from("users").select("user_id, nama_lengkap").eq("user_id", pejabatId).eq("is_aktif", true).maybeSingle();
    const pejabat = pj as { user_id: string; nama_lengkap: string } | null;
    if (!pejabat) return NextResponse.json({ ok: false, error: "Pejabat penandatangan tidak ditemukan atau nonaktif." }, { status: 422 });

    // Penugasan harus milik kegiatan ini.
    const ids = input.items.map((i) => i.tugas_id);
    const { data: tdata, error: terr } = await sb
      .from("penugasan_petugas")
      .select("tugas_id, st_id, user_id, pengawas_id, status_tugas, uraian_kegiatan, tgl_mulai_tugas, tgl_selesai_tugas, kec_id, desa_id")
      .eq("kegiatan_id", id)
      .in("tugas_id", ids);
    if (terr) throw new Error(terr.message);
    const tugasMap = new Map(((tdata ?? []) as TugasRow[]).map((t) => [t.tugas_id, t]));
    if (tugasMap.size !== ids.length) {
      return NextResponse.json({ ok: false, error: "Sebagian penugasan tidak ditemukan. Muat ulang halaman lalu coba lagi." }, { status: 422 });
    }

    // ST lama (bila dibuat ulang) harus PER_ORANG.
    const stLama = await bacaStByIds(Array.from(tugasMap.values()).map((t) => t.st_id).filter((x): x is string => !!x));
    for (const t of tugasMap.values()) {
      const lama = t.st_id ? stLama.get(t.st_id) : null;
      if (lama && lama.mode_cetak !== "PER_ORANG") {
        return NextResponse.json({ ok: false, error: "Ada petugas yang sudah masuk surat tugas mode Lampiran; tidak bisa dibuat ulang per orang." }, { status: 409 });
      }
    }

    // Nomor tidak boleh bentrok dengan ST lain di kegiatan ini (selain yang sedang dibuat ulang).
    const idStDiganti = new Set(Array.from(stLama.keys()));
    const semuaSt = await ambilSemua<{ st_id: string; no_surat: string }>((a, b) =>
      sb.from("surat_tugas").select("st_id, no_surat").eq("kegiatan_id", id).order("st_id").range(a, b),
    );
    const terpakai = new Set(semuaSt.filter((x) => !idStDiganti.has(x.st_id)).map((x) => x.no_surat.trim().toLowerCase()));
    const bentrok = input.items.find((i) => terpakai.has(i.no_surat.toLowerCase()));
    if (bentrok) {
      return NextResponse.json({ ok: false, error: `Nomor surat "${bentrok.no_surat}" sudah dipakai surat tugas lain di kegiatan ini.` }, { status: 422 });
    }

    // Data petugas + wilayah.
    const uidList = Array.from(new Set(Array.from(tugasMap.values()).map((t) => t.user_id)));
    const { data: udata, error: uerr } = await sb.from("users").select("user_id, id_pegawai, nama_lengkap, pangkat, golongan, jabatan").in("user_id", uidList);
    if (uerr) throw new Error(uerr.message);
    const userMap = new Map(((udata ?? []) as { user_id: string; id_pegawai: string; nama_lengkap: string; pangkat: string; golongan: string; jabatan: string }[]).map((u) => [u.user_id, u]));
    const kecIds = Array.from(new Set(Array.from(tugasMap.values()).map((t) => t.kec_id).filter((x): x is string => !!x)));
    const desaIds = Array.from(new Set(Array.from(tugasMap.values()).map((t) => t.desa_id).filter((x): x is string => !!x)));
    const kecNama = new Map<string, string>();
    const desaNama = new Map<string, string>();
    if (kecIds.length) {
      const { data } = await sb.from("master_kecamatan").select("kec_id, nama_kec").in("kec_id", kecIds);
      for (const k of (data ?? []) as { kec_id: string; nama_kec: string }[]) kecNama.set(k.kec_id, k.nama_kec);
    }
    if (desaIds.length) {
      const { data } = await sb.from("master_desa").select("desa_id, nama_desa").in("desa_id", desaIds);
      for (const d of (data ?? []) as { desa_id: string; nama_desa: string }[]) desaNama.set(d.desa_id, d.nama_desa);
    }

    // Folder Drive: sub-folder "2 - Persiapan".
    let folderId: string;
    try {
      const peta = await ensureDriveFolderTree({
        tahunAnggaran: keg.tahun_anggaran,
        kodeKegiatan: keg.kode_kegiatan,
        namaKegiatan: keg.nama_kegiatan,
        kegiatanFolderId: keg.folder_drive_id ?? undefined,
      });
      folderId = peta.subfolders.persiapan;
      if (peta.kegiatanFolderId && peta.kegiatanFolderId !== keg.folder_drive_id) {
        await sb.from("kegiatan").update({ folder_drive_id: peta.kegiatanFolderId }).eq("kegiatan_id", id);
      }
    } catch (e) {
      console.error("[surat-tugas] drive", e);
      return NextResponse.json({ ok: false, error: "Gagal menyiapkan folder Google Drive." }, { status: 502 });
    }

    const berhasil: { tugas_id: string; nama: string; no_surat: string; pdf_url: string; docx_url: string }[] = [];
    const gagal: { tugas_id: string; nama: string; error: string }[] = [];
    const peringatan = new Set<string>();

    for (const it of input.items) {
      const t = tugasMap.get(it.tugas_id)!;
      const u = userMap.get(t.user_id);
      const namaOrang = u?.nama_lengkap ?? "-";
      if (!u) {
        gagal.push({ tugas_id: t.tugas_id, nama: namaOrang, error: "Data petugas tidak ditemukan." });
        continue;
      }

      const pg = [u.pangkat, u.golongan].filter((x) => x && x !== "-");
      const pangkatGol = pg.length === 2 ? `${pg[0]} (${pg[1]})` : pg[0] ?? "-";
      const lokasi = [t.desa_id ? desaNama.get(t.desa_id) : null, t.kec_id ? kecNama.get(t.kec_id) : null].filter(Boolean).join(", ") || "-";
      const baris = {
        nama: u.nama_lengkap,
        nip_id: u.id_pegawai,
        pangkat_gol: pangkatGol,
        jabatan: u.jabatan,
        status_tugas: NAMA_STATUS_TUGAS[t.status_tugas] ?? t.status_tugas,
        uraian_kegiatan: t.uraian_kegiatan,
        periode: formatTanggalKegiatan(t.tgl_mulai_tugas, t.tgl_selesai_tugas),
        lokasi,
      };

      let rendered: Awaited<ReturnType<typeof renderDocFromTemplate>> | null = null;
      try {
        rendered = await renderDocFromTemplate({
          templateId: templ.google_doc_id,
          outName: bersihkanNamaFile(`Surat Tugas - ${u.nama_lengkap} - ${keg.kode_kegiatan}`, "Surat Tugas"),
          folderId,
          // Kolom orang dikirim juga sebagai placeholder biasa (template tanpa tabel); yang tak ada di template diabaikan.
          dataMap: {
            no_surat_tugas: it.no_surat,
            tgl_surat_tugas: tglIndo(input.tgl_surat),
            nama_kegiatan: keg.nama_kegiatan,
            nama_pejabat_ttd: pejabat.nama_lengkap,
            ...dataDasar(keg),
            ...baris,
          },
          tables: [{ marker: "nama", rows: [baris] }],
        });

        const kolom = {
          no_surat: it.no_surat,
          tgl_surat: input.tgl_surat,
          mode_cetak: "PER_ORANG",
          status_tugas_group: null,
          pejabat_ttd_id: pejabat.user_id,
          template_id: templ.template_id,
          drive_pdf_id: rendered.pdfId,
          drive_docx_id: rendered.docxId,
          status_st: "TERBIT",
        };
        const lama = t.st_id ? stLama.get(t.st_id) : null;
        if (lama) {
          const { error } = await sb.from("surat_tugas").update(kolom).eq("st_id", lama.st_id);
          if (error) throw new Error(error.message);
        } else {
          const { data: baru, error } = await sb.from("surat_tugas").insert({ kegiatan_id: id, ...kolom }).select("st_id").single();
          if (error || !baru) throw new Error(error?.message ?? "Gagal menyimpan surat tugas.");
          const { error: e2 } = await sb.from("penugasan_petugas").update({ st_id: (baru as { st_id: string }).st_id }).eq("tugas_id", t.tugas_id);
          if (e2) {
            await sb.from("surat_tugas").delete().eq("st_id", (baru as { st_id: string }).st_id);
            throw new Error(e2.message);
          }
        }

        // ST lama diganti: file Drive lama ke Sampah (galat diabaikan, file baru sudah aman).
        if (lama) {
          for (const fid of [lama.drive_pdf_id, lama.drive_docx_id]) {
            if (fid) await trashDriveFile(fid).catch((e) => console.error("[surat-tugas] trash lama", e));
          }
        }

        if (rendered.placeholderTidakDitemukan?.some((k) => ["no_surat_tugas", "tgl_surat_tugas", "nama_kegiatan", "nama_pejabat_ttd"].includes(k))) {
          peringatan.add("Sebagian placeholder utama (no_surat_tugas, tgl_surat_tugas, nama_kegiatan, nama_pejabat_ttd) tidak ditemukan di template ST_INDIVIDU. Periksa template.");
        }
        if (rendered.tabelTidakDitemukan?.length && rendered.placeholderTidakDitemukan?.includes("nama")) {
          peringatan.add("Data petugas tidak ditemukan di template: sediakan baris tabel dengan {{nama}} atau placeholder {{nama}}, {{nip_id}}, dst. di ST_INDIVIDU.");
        }
        const pd = peringatanDasar(rendered, KODE_TEMPLATE);
        if (pd) peringatan.add(pd);
        berhasil.push({ tugas_id: t.tugas_id, nama: u.nama_lengkap, no_surat: it.no_surat, pdf_url: rendered.pdfUrl, docx_url: rendered.docxUrl });
      } catch (e) {
        console.error("[surat-tugas] item", t.tugas_id, e);
        // File baru yatim (render sukses tapi DB gagal): bersihkan.
        if (rendered) {
          for (const fid of [rendered.pdfId, rendered.docxId]) await trashDriveFile(fid).catch(() => undefined);
        }
        gagal.push({ tugas_id: t.tugas_id, nama: namaOrang, error: "Gagal membuat surat tugas. Pastikan template ST_INDIVIDU benar dan dapat diakses akun Drive penyimpan." });
      }
    }

    return NextResponse.json({ ok: berhasil.length > 0 || gagal.length === 0, berhasil, gagal, peringatan: Array.from(peringatan) });
  } catch (e) {
    console.error("[surat-tugas POST]", e);
    return NextResponse.json({ ok: false, error: "Gagal membuat surat tugas." }, { status: 500 });
  }
}

/* ------------------------------------------------------------------ */
/* P4.3 — POST mode LAMPIRAN                                           */
/* ------------------------------------------------------------------ */

async function postLampiran(userId: string, id: string, raw: unknown): Promise<NextResponse> {
  const v = validateSuratTugasLampiran(raw);
  if (!v.ok) return NextResponse.json({ ok: false, error: v.errors[0], errors: v.errors }, { status: 422 });
  const input = v.data;

  try {
    const akses = await getKegiatanHak(userId, id);
    if (!akses) return NextResponse.json({ ok: false, error: "Kegiatan tidak ditemukan." }, { status: 404 });
    const keg = await bacaKegiatan(id);
    if (!keg) return NextResponse.json({ ok: false, error: "Kegiatan tidak ditemukan." }, { status: 404 });
    if (keg.status_kegiatan === "ARSIP") return NextResponse.json({ ok: false, error: "Kegiatan sudah diarsipkan (hanya-lihat)." }, { status: 409 });
    if (!akses.hak.bisaUbah) return NextResponse.json({ ok: false, error: "Anda tidak berhak membuat surat tugas kegiatan ini." }, { status: 403 });
    if (keg.tipe_kegiatan !== "LAPANGAN") return NextResponse.json({ ok: false, error: "Surat tugas hanya untuk kegiatan Lapangan." }, { status: 409 });

    if (!dasarLengkap(keg)) return NextResponse.json({ ok: false, error: PESAN_DASAR_KOSONG }, { status: 409 });
    const templ = await bacaTemplate(KODE_TEMPLATE_LAMPIRAN);
    if (!templ) {
      return NextResponse.json({ ok: false, error: `Template ${KODE_TEMPLATE_LAMPIRAN} belum diisi Admin (menu Template & Upload).` }, { status: 409 });
    }

    const sb = getSupabaseAdmin();

    let pejabatId = input.pejabat_ttd_id;
    if (!pejabatId) pejabatId = (await defaultPejabat())?.user_id ?? null;
    if (!pejabatId) {
      return NextResponse.json({ ok: false, error: "Pejabat penandatangan belum dipilih dan belum ada default di Pengaturan Instansi." }, { status: 409 });
    }
    const { data: pj } = await sb.from("users").select("user_id, nama_lengkap").eq("user_id", pejabatId).eq("is_aktif", true).maybeSingle();
    const pejabat = pj as { user_id: string; nama_lengkap: string } | null;
    if (!pejabat) return NextResponse.json({ ok: false, error: "Pejabat penandatangan tidak ditemukan atau nonaktif." }, { status: 422 });

    // Seluruh penugasan kegiatan (lampiran memuat SEMUA petugas pada status tugas itu, bukan hanya yang terlihat pemanggil).
    const semuaTugas = await ambilSemua<TugasRow>((a, b) =>
      sb.from("penugasan_petugas").select(KOLOM_TUGAS).eq("kegiatan_id", id).order("created_at").order("tugas_id").range(a, b),
    );
    const stTugas = await bacaStByIds(semuaTugas.map((t) => t.st_id).filter((x): x is string => !!x));
    const stLampiran = await ambilSemua<StRow>((a, b) =>
      sb.from("surat_tugas").select(KOLOM_ST).eq("kegiatan_id", id).eq("mode_cetak", "LAMPIRAN").order("st_id").range(a, b),
    );

    // Status pegawai SEMUA penugasan kegiatan (menentukan jenis kelompok & jenis surat lama).
    const userMap = new Map<string, { user_id: string; id_pegawai: string; nama_lengkap: string; pangkat: string; golongan: string; jabatan: string; status_pegawai: string | null }>();
    for (const bagian of potong(Array.from(new Set(semuaTugas.map((t) => t.user_id))), 100)) {
      const { data, error } = await sb.from("users").select("user_id, id_pegawai, nama_lengkap, pangkat, golongan, jabatan, status_pegawai").in("user_id", bagian);
      if (error) throw new Error(error.message);
      for (const u of (data ?? []) as { user_id: string; id_pegawai: string; nama_lengkap: string; pangkat: string; golongan: string; jabatan: string; status_pegawai: string | null }[]) userMap.set(u.user_id, u);
    }
    const jenisPerSt = hitungJenisSt(semuaTugas.map((t) => ({ st_id: t.st_id, status_pegawai: userMap.get(t.user_id)?.status_pegawai })));

    type Kelompok = { status: StatusTugas; jenis: JenisLampiran; kunci: string; nama: string; no_surat: string; anggota: TugasRow[]; lama: StRow | null };
    const siap: Kelompok[] = [];
    const gagal: { kunci: string; nama: string; error: string }[] = [];
    for (const it of input.items) {
      const kunci = `${it.status_tugas}:${it.jenis}`;
      const nm = namaKelompok(it.status_tugas, it.jenis);
      const label = NAMA_STATUS_TUGAS[it.status_tugas];
      const anggota = semuaTugas.filter((t) => t.status_tugas === it.status_tugas && cocokJenis(it.jenis, userMap.get(t.user_id)?.status_pegawai));
      if (anggota.length === 0) {
        gagal.push({ kunci, nama: nm, error: `Belum ada penugasan berstatus ${nm}.` });
        continue;
      }
      if (anggota.some((t) => t.st_id && stTugas.get(t.st_id)?.mode_cetak === "PER_ORANG")) {
        gagal.push({ kunci, nama: nm, error: `Ada petugas ${nm} yang sudah punya surat tugas per orang; mode Lampiran tidak bisa dicampur dengan mode per orang untuk kelompok yang sama.` });
        continue;
      }
      // Surat Lampiran lama berpola lain (pisah <-> gabung): ditolak, pengguna hapus dulu.
      const berpolaLain = anggota.some((t) => {
        const x = t.st_id ? stTugas.get(t.st_id) : null;
        return !!x && x.mode_cetak === "LAMPIRAN" && jenisPerSt.get(x.st_id) !== it.jenis;
      });
      if (berpolaLain) {
        gagal.push({ kunci, nama: nm, error: `Surat Lampiran ${label} yang sudah ada memakai pembagian berbeda (${it.jenis === "SEMUA" ? "dipisah Mitra/ASN" : "digabung Mitra+ASN"}). Hapus dulu surat lama tersebut, lalu buat ulang.` });
        continue;
      }
      const lama = stLampiran.find((x) => x.status_tugas_group === it.status_tugas && jenisPerSt.get(x.st_id) === it.jenis) ?? null;
      siap.push({ status: it.status_tugas, jenis: it.jenis, kunci, nama: nm, no_surat: it.no_surat, anggota, lama });
    }

    // Nomor tidak boleh bentrok dengan ST lain (selain yang sedang dibuat ulang).
    const idDiganti = new Set(siap.map((k) => k.lama?.st_id).filter((x): x is string => !!x));
    const semuaSt = await ambilSemua<{ st_id: string; no_surat: string }>((a, b) =>
      sb.from("surat_tugas").select("st_id, no_surat").eq("kegiatan_id", id).order("st_id").range(a, b),
    );
    const terpakai = new Set(semuaSt.filter((x) => !idDiganti.has(x.st_id)).map((x) => x.no_surat.trim().toLowerCase()));
    const bentrok = siap.find((k) => terpakai.has(k.no_surat.toLowerCase()));
    if (bentrok) {
      return NextResponse.json({ ok: false, error: `Nomor surat "${bentrok.no_surat}" sudah dipakai surat tugas lain di kegiatan ini.` }, { status: 422 });
    }

    if (siap.length === 0) {
      return NextResponse.json({ ok: false, berhasil: [], gagal, peringatan: [] });
    }

    // Data petugas + wilayah untuk semua anggota kelompok yang akan dibuat.
    const semuaAnggota = siap.flatMap((k) => k.anggota);
    const kecNama = new Map<string, string>();
    const desaNama = new Map<string, string>();
    for (const bagian of potong(Array.from(new Set(semuaAnggota.map((t) => t.kec_id).filter((x): x is string => !!x))), 100)) {
      const { data } = await sb.from("master_kecamatan").select("kec_id, nama_kec").in("kec_id", bagian);
      for (const k of (data ?? []) as { kec_id: string; nama_kec: string }[]) kecNama.set(k.kec_id, k.nama_kec);
    }
    for (const bagian of potong(Array.from(new Set(semuaAnggota.map((t) => t.desa_id).filter((x): x is string => !!x))), 100)) {
      const { data } = await sb.from("master_desa").select("desa_id, nama_desa").in("desa_id", bagian);
      for (const d of (data ?? []) as { desa_id: string; nama_desa: string }[]) desaNama.set(d.desa_id, d.nama_desa);
    }

    let folderId: string;
    try {
      const peta = await ensureDriveFolderTree({
        tahunAnggaran: keg.tahun_anggaran,
        kodeKegiatan: keg.kode_kegiatan,
        namaKegiatan: keg.nama_kegiatan,
        kegiatanFolderId: keg.folder_drive_id ?? undefined,
      });
      folderId = peta.subfolders.persiapan;
      if (peta.kegiatanFolderId && peta.kegiatanFolderId !== keg.folder_drive_id) {
        await sb.from("kegiatan").update({ folder_drive_id: peta.kegiatanFolderId }).eq("kegiatan_id", id);
      }
    } catch (e) {
      console.error("[surat-tugas lampiran] drive", e);
      return NextResponse.json({ ok: false, error: "Gagal menyiapkan folder Google Drive." }, { status: 502 });
    }

    const berhasil: { kunci: string; nama: string; jumlah: number; no_surat: string; pdf_url: string; docx_url: string }[] = [];
    const peringatan = new Set<string>();

    for (const k of siap) {
      const label = NAMA_STATUS_TUGAS[k.status];
      const barisList = k.anggota
        .slice()
        .sort((a, b) =>
          bandingUrut(
            { status_tugas: a.status_tugas, status_pegawai: userMap.get(a.user_id)?.status_pegawai, nama: userMap.get(a.user_id)?.nama_lengkap ?? "" },
            { status_tugas: b.status_tugas, status_pegawai: userMap.get(b.user_id)?.status_pegawai, nama: userMap.get(b.user_id)?.nama_lengkap ?? "" },
          ),
        )
        .map((t) => {
          const u = userMap.get(t.user_id);
          if (!u) return null;
          const pg = [u.pangkat, u.golongan].filter((x) => x && x !== "-");
          const pangkatGol = pg.length === 2 ? `${pg[0]} (${pg[1]})` : pg[0] ?? "-";
          const lokasi = [t.desa_id ? desaNama.get(t.desa_id) : null, t.kec_id ? kecNama.get(t.kec_id) : null].filter(Boolean).join(", ") || "-";
          return {
            nama: u.nama_lengkap,
            nip_id: u.id_pegawai,
            pangkat_gol: pangkatGol,
            jabatan: u.jabatan,
            status_tugas: NAMA_STATUS_TUGAS[t.status_tugas] ?? t.status_tugas,
            uraian_kegiatan: t.uraian_kegiatan,
            periode: formatTanggalKegiatan(t.tgl_mulai_tugas, t.tgl_selesai_tugas),
            lokasi,
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null);

      if (barisList.length !== k.anggota.length) {
        gagal.push({ kunci: k.kunci, nama: k.nama, error: "Data sebagian petugas tidak ditemukan." });
        continue;
      }

      let rendered: Awaited<ReturnType<typeof renderDocFromTemplate>> | null = null;
      try {
        rendered = await renderDocFromTemplate({
          templateId: templ.google_doc_id,
          outName: bersihkanNamaFile(`Surat Tugas Lampiran - ${k.nama} - ${keg.kode_kegiatan}`, "Surat Tugas Lampiran"),
          folderId,
          dataMap: {
            no_surat_tugas: k.no_surat,
            tgl_surat_tugas: tglIndo(input.tgl_surat),
            nama_kegiatan: keg.nama_kegiatan,
            nama_pejabat_ttd: pejabat.nama_lengkap,
            status_tugas: label,
            jenis_petugas: LABEL_JENIS[k.jenis],
            ...dataDasar(keg),
            // Placeholder di badan surat (di luar tabel): nilai gabungan seluruh anggota kelompok.
            uraian_kegiatan: Array.from(new Set(k.anggota.map((t) => String(t.uraian_kegiatan ?? "").trim()).filter(Boolean))).join("; "),
            periode: formatTanggalKegiatan(
              k.anggota.map((t) => String(t.tgl_mulai_tugas).slice(0, 10)).sort()[0],
              k.anggota.map((t) => String(t.tgl_selesai_tugas).slice(0, 10)).sort().slice(-1)[0],
            ),
          },
          tables: [{ marker: "nama", rows: barisList }],
        });

        const kolom = {
          no_surat: k.no_surat,
          tgl_surat: input.tgl_surat,
          mode_cetak: "LAMPIRAN",
          status_tugas_group: k.status,
          pejabat_ttd_id: pejabat.user_id,
          template_id: templ.template_id,
          drive_pdf_id: rendered.pdfId,
          drive_docx_id: rendered.docxId,
          status_st: "TERBIT",
        };
        const tugasIds = k.anggota.map((t) => t.tugas_id);

        if (k.lama) {
          // Arahkan dulu semua anggota ke st_id lama (idempoten), baru ganti isi baris ST.
          for (const bagian of potong(tugasIds, 100)) {
            const { error } = await sb.from("penugasan_petugas").update({ st_id: k.lama.st_id }).in("tugas_id", bagian);
            if (error) throw new Error(error.message);
          }
          const { error } = await sb.from("surat_tugas").update(kolom).eq("st_id", k.lama.st_id);
          if (error) throw new Error(error.message);
        } else {
          const { data: baru, error } = await sb.from("surat_tugas").insert({ kegiatan_id: id, ...kolom }).select("st_id").single();
          if (error || !baru) throw new Error(error?.message ?? "Gagal menyimpan surat tugas.");
          const stBaru = (baru as { st_id: string }).st_id;
          try {
            for (const bagian of potong(tugasIds, 100)) {
              const { error: e2 } = await sb.from("penugasan_petugas").update({ st_id: stBaru }).in("tugas_id", bagian);
              if (e2) throw new Error(e2.message);
            }
          } catch (e2) {
            await sb.from("penugasan_petugas").update({ st_id: null }).eq("st_id", stBaru);
            await sb.from("surat_tugas").delete().eq("st_id", stBaru);
            throw e2;
          }
        }

        if (k.lama) {
          for (const fid of [k.lama.drive_pdf_id, k.lama.drive_docx_id]) {
            if (fid) await trashDriveFile(fid).catch((e) => console.error("[surat-tugas lampiran] trash lama", e));
          }
        }

        if (rendered.placeholderTidakDitemukan?.some((x) => ["no_surat_tugas", "tgl_surat_tugas", "nama_kegiatan", "nama_pejabat_ttd"].includes(x))) {
          peringatan.add("Sebagian placeholder utama (no_surat_tugas, tgl_surat_tugas, nama_kegiatan, nama_pejabat_ttd) tidak ditemukan di template ST_LAMPIRAN. Periksa template.");
        }
        if (rendered.tabelTidakDitemukan?.length) {
          peringatan.add("Tabel lampiran tidak ditemukan di template ST_LAMPIRAN: sediakan satu baris tabel yang sel-selnya berisi {{nama}}, {{nip_id}}, {{pangkat_gol}}, {{jabatan}}, dst.");
        }
        const pdl = peringatanDasar(rendered, KODE_TEMPLATE_LAMPIRAN);
        if (pdl) peringatan.add(pdl);
        berhasil.push({ kunci: k.kunci, nama: k.nama, jumlah: barisList.length, no_surat: k.no_surat, pdf_url: rendered.pdfUrl, docx_url: rendered.docxUrl });
      } catch (e) {
        console.error("[surat-tugas lampiran] kelompok", k.kunci, e);
        if (rendered) {
          for (const fid of [rendered.pdfId, rendered.docxId]) await trashDriveFile(fid).catch(() => undefined);
        }
        gagal.push({ kunci: k.kunci, nama: k.nama, error: "Gagal membuat surat tugas. Pastikan template ST_LAMPIRAN benar dan dapat diakses akun Drive penyimpan." });
      }
    }

    return NextResponse.json({ ok: berhasil.length > 0 || gagal.length === 0, berhasil, gagal, peringatan: Array.from(peringatan) });
  } catch (e) {
    console.error("[surat-tugas POST lampiran]", e);
    return NextResponse.json({ ok: false, error: "Gagal membuat surat tugas." }, { status: 500 });
  }
}

/* ------------------------------------------------------------------ */
/* DELETE ?st_id= : hapus satu surat tugas (kedua mode)                */
/* ------------------------------------------------------------------ */

export async function DELETE(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const s = await sesiAtauGalat();
  if (s instanceof NextResponse) return s;
  const galat = (error: string, status: number) => NextResponse.json({ ok: false, error }, { status });
  const stId = req.nextUrl.searchParams.get("st_id") ?? "";
  if (!RE_UUID.test(id) || !RE_UUID.test(stId)) return galat("Surat tugas tidak ditemukan.", 404);

  try {
    const akses = await getKegiatanHak(s.userId, id);
    if (!akses) return galat("Kegiatan tidak ditemukan.", 404);
    const keg = await bacaKegiatan(id);
    if (!keg) return galat("Kegiatan tidak ditemukan.", 404);
    if (keg.status_kegiatan === "ARSIP") return galat("Kegiatan sudah diarsipkan (hanya-lihat).", 409);
    if (!akses.hak.bisaUbah) return galat("Anda tidak berhak menghapus surat tugas kegiatan ini.", 403);

    const sb = getSupabaseAdmin();
    const { data, error } = await sb.from("surat_tugas").select(KOLOM_ST).eq("st_id", stId).eq("kegiatan_id", id).maybeSingle();
    if (error) throw new Error(error.message);
    const st = data as StRow | null;
    if (!st) return galat("Surat tugas tidak ditemukan. Muat ulang halaman.", 404);

    // Lepas tautan penugasan dulu; bila baris surat gagal dihapus, tautan dipulihkan.
    const { data: lepas, error: e1 } = await sb.from("penugasan_petugas").update({ st_id: null }).eq("st_id", stId).select("tugas_id");
    if (e1) throw new Error(e1.message);
    const { error: e2 } = await sb.from("surat_tugas").delete().eq("st_id", stId);
    if (e2) {
      for (const bagian of potong(((lepas ?? []) as { tugas_id: string }[]).map((t) => t.tugas_id), 100)) {
        await sb.from("penugasan_petugas").update({ st_id: stId }).in("tugas_id", bagian);
      }
      throw new Error(e2.message);
    }

    for (const fid of [st.drive_pdf_id, st.drive_docx_id]) {
      if (fid) await trashDriveFile(fid).catch((e) => console.error("[surat-tugas] trash hapus", e));
    }
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("[surat-tugas DELETE]", e);
    return galat("Gagal menghapus surat tugas.", 500);
  }
}
