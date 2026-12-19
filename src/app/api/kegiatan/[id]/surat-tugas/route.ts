import { NextRequest, NextResponse } from "next/server";
import { getKegiatanHak, requireSession } from "@/lib/auth";
import { ensureDriveFolderTree, trashDriveFile } from "@/lib/drive";
import { renderDocFromTemplate } from "@/lib/docgen";
import { getSupabaseAdmin } from "@/lib/supabase";
import { ambilSemua, idPengguna, potong } from "@/lib/supabase-util";
import { formatTanggalKegiatan } from "@/lib/format-tanggal";
import { NAMA_STATUS_TUGAS, MAKS_ST_SEKALI, RE_UUID, bersihkanNamaFile, validateSuratTugasPerOrang, type StatusTugas } from "@/lib/validators";

/**
 * P4.2 — Surat Tugas mode PER_ORANG (template Google Docs kode ST_INDIVIDU). Nomor ST beda per orang.
 *  GET  -> { kegiatan, hak{bisaUbah, lihat_semua}, template_siap, pejabat_default, users[], maks_sekali, items[] }
 *  POST -> { tgl_surat, pejabat_ttd_id?, items:[{tugas_id, no_surat}] } (maks MAKS_ST_SEKALI)
 *          => { ok, berhasil[], gagal[], peringatan[] }. Penugasan yang sudah ber-ST PER_ORANG dibuat ulang
 *          (baris surat_tugas yang sama diperbarui, file Drive lama dipindah ke Sampah).
 * Hasil disimpan di sub-folder Drive "2 - Persiapan" + baris surat_tugas + penugasan_petugas.st_id.
 */

export const maxDuration = 60;

const KODE_TEMPLATE = "ST_INDIVIDU";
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
  drive_pdf_id: string | null;
  drive_docx_id: string | null;
}

const urlDrive = (id: string | null) => (id ? `https://drive.google.com/file/d/${id}/view` : null);

function tglIndo(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return `${d} ${BULAN[m - 1]} ${y}`;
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
    .select("kegiatan_id, kode_kegiatan, nama_kegiatan, tahun_anggaran, tipe_kegiatan, status_kegiatan, folder_drive_id")
    .eq("kegiatan_id", id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return (data as KegRow | null) ?? null;
}

async function bacaTemplate(): Promise<{ template_id: string; google_doc_id: string } | null> {
  const { data, error } = await getSupabaseAdmin()
    .from("master_template_doc")
    .select("template_id, google_doc_id")
    .eq("kode_template", KODE_TEMPLATE)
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
      .select("st_id, no_surat, tgl_surat, mode_cetak, drive_pdf_id, drive_docx_id")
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
    for (const bagian of potong(Array.from(new Set(tugas.map((t) => t.user_id))), 100)) {
      const { data, error } = await sb.from("users").select("user_id, nama_lengkap").in("user_id", bagian);
      if (error) throw new Error(error.message);
      for (const u of (data ?? []) as { user_id: string; nama_lengkap: string }[]) nama.set(u.user_id, u.nama_lengkap);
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
      .sort((a, b) => a.nama.localeCompare(b.nama, "id"));

    let users: { user_id: string; nama_lengkap: string; jabatan: string }[] = [];
    let pejabatDefault: { user_id: string; nama: string } | null = null;
    if (bisaUbah) {
      users = await ambilSemua((a, b) =>
        sb.from("users").select("user_id, nama_lengkap, jabatan").eq("is_aktif", true).eq("status_pegawai", "ASN").order("nama_lengkap").order("user_id").range(a, b),
      );
      pejabatDefault = await defaultPejabat();
    }

    const templ = await bacaTemplate();
    return NextResponse.json({
      kegiatan: { kegiatan_id: keg.kegiatan_id, kode_kegiatan: keg.kode_kegiatan, nama_kegiatan: keg.nama_kegiatan, status_kegiatan: keg.status_kegiatan },
      hak: { bisaUbah, lihat_semua: lihatSemua },
      template_siap: !!templ,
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
