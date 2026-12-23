import "server-only";
import { bacaPlaceholder } from "@/lib/docgen";
import { DAFTAR_FIELD, susunFieldDokumen, type GrupField, type KonteksDokumen } from "@/lib/field-dokumen";
import type { getSupabaseAdmin } from "@/lib/supabase";

type Baris = Record<string, unknown>;
type Orang = NonNullable<KonteksDokumen["ppk"]> & { user_id: string };

const kunci = (g: GrupField) => DAFTAR_FIELD[g].map((f) => f[0]);
const PELAKSANA = ["nama_pelaksana", "nip_nik_pelaksana", "pangkat_golongan"];

/**
 * Field tingkat dokumen, HANYA yang dipakai template: isi template dibaca dulu, lalu tabel yang tidak perlu tidak di-query.
 * Panggil sekali per permintaan; hasil baca template & query disimpan untuk dokumen berikutnya.
 * `perjadinId` diisi hanya untuk dokumen satu laporan.
 */
export function pengambilField(sb: ReturnType<typeof getSupabaseAdmin>, kegiatanId: string, perjadinId?: string) {
  const cacheTemplate = new Map<string, Promise<Set<string>>>();
  const cacheQuery = new Map<string, Promise<unknown>>();

  function satu<T = Baris>(tabel: string, kolom: string, kolomId: string, nilai: unknown): Promise<T | null> {
    if (nilai === null || nilai === undefined || nilai === "") return Promise.resolve(null);
    const k = `${tabel}:${String(nilai)}`;
    let p = cacheQuery.get(k);
    if (!p) {
      p = (async () => {
        const { data, error } = await sb.from(tabel).select(kolom).eq(kolomId, nilai as string).maybeSingle();
        if (error) throw new Error(error.message);
        return data ?? null;
      })();
      cacheQuery.set(k, p);
    }
    return p as Promise<T | null>;
  }

  async function ambil(dipakai: Set<string>): Promise<Record<string, string>> {
    const perlu = (...daftar: string[]) => daftar.some((x) => dipakai.has(x));
    const perluAnggaran = perlu(...kunci("anggaran"));
    const perluSt = perlu(...kunci("surat_tugas"), "nama_pejabat_ttd");
    const perluLap = !!perjadinId && (perlu(...kunci("perjalanan"), ...kunci("kwitansi"), ...PELAKSANA) || perluSt);
    const perluKeg =
      perlu(...kunci("kegiatan"), "maksud_perjadin", "untuk_pembayaran", "nama_ketua_tim", "nip_ketua_tim") || perluAnggaran;
    const perluAsal = !!perjadinId && perlu("kec_asal", "tempat_berangkat");
    const perluIns =
      perlu(...kunci("instansi"), "nama_ppk", "nip_ppk", "nama_bendahara", "nip_bendahara", "nama_pejabat_ttd") || perluAsal;

    const [keg, ins, lap] = await Promise.all([
      perluKeg ? satu("kegiatan", "nama_kegiatan, kode_kegiatan, tahun_anggaran, tgl_mulai, tgl_selesai, lokasi_pelatihan, sebutan_tugas, dasar_surat_pengirim, dasar_surat_nomor, dasar_surat_tanggal, dasar_surat_perihal, anggaran_id, ketua_tim_id", "kegiatan_id", kegiatanId) : null,
      perluIns ? satu("pengaturan_instansi", "nama_instansi, nama_kabupaten, default_kec_asal_id, bendahara_id, ppk_id, default_pejabat_ttd_st_id", "id", 1) : null,
      perluLap ? satu("laporan_perjadin", "user_id, tugas_id, no_spd, tgl_spd, tgl_kwitansi, tgl_berangkat, tgl_kembali, lama_hari, total_biaya, lokasi_spesifik, nama_dikunjungi, kec_asal_id, kec_tujuan_id, desa_tujuan_id", "perjadin_id", perjadinId) : null,
    ]);

    const tugas = perluSt ? await satu("penugasan_petugas", "st_id", "tugas_id", lap?.tugas_id) : null;
    const [anggaran, st, kecAsal, kecTujuan, desa] = await Promise.all([
      perluAnggaran ? satu<NonNullable<KonteksDokumen["anggaran"]>>("master_anggaran", "program, kegiatan_anggaran, output, komponen, akun", "anggaran_id", keg?.anggaran_id) : null,
      satu("surat_tugas", "no_surat, tgl_surat, pejabat_ttd_id", "st_id", tugas?.st_id),
      perluAsal ? satu("master_kecamatan", "nama_kec", "kec_id", lap?.kec_asal_id ?? ins?.default_kec_asal_id) : null,
      perlu("kec_tujuan", "tempat_tujuan", "lokasi_tujuan") ? satu("master_kecamatan", "nama_kec", "kec_id", lap?.kec_tujuan_id) : null,
      perlu("tempat_tujuan", "lokasi_tujuan") ? satu("master_desa", "nama_desa", "desa_id", lap?.desa_tujuan_id) : null,
    ]);

    const idPpk = perlu("nama_ppk", "nip_ppk") ? ins?.ppk_id : null;
    const idBendahara = perlu("nama_bendahara", "nip_bendahara") ? ins?.bendahara_id : null;
    const idKetua = perlu("nama_ketua_tim", "nip_ketua_tim") ? keg?.ketua_tim_id : null;
    const idTtd = perlu("nama_pejabat_ttd") ? st?.pejabat_ttd_id ?? ins?.default_pejabat_ttd_st_id : null;
    const idPelaksana = perlu(...PELAKSANA) ? lap?.user_id : null;
    const ids = [idPpk, idBendahara, idKetua, idTtd, idPelaksana].filter((x): x is string => typeof x === "string" && !!x);
    let orang = new Map<string, Orang>();
    if (ids.length) {
      const { data, error } = await sb.from("users").select("user_id, nama_lengkap, id_pegawai, nik, status_pegawai, pangkat, golongan").in("user_id", ids);
      if (error) throw new Error(error.message);
      orang = new Map(((data ?? []) as Orang[]).map((u) => [u.user_id, u]));
    }
    const cari = (id: unknown) => orang.get(String(id ?? "")) ?? null;

    return susunFieldDokumen({
      instansi: ins,
      kegiatan: keg,
      anggaran,
      ppk: cari(idPpk),
      bendahara: cari(idBendahara),
      ketuaTim: cari(idKetua),
      pejabatTtd: cari(idTtd),
      suratTugas: st,
      perjalanan: lap
        ? {
            ...lap,
            namaKecAsal: kecAsal?.nama_kec as string | undefined,
            namaKecTujuan: kecTujuan?.nama_kec as string | undefined,
            namaDesaTujuan: desa?.nama_desa as string | undefined,
            pelaksana: cari(idPelaksana),
          }
        : null,
    });
  }

  return async (templateId: string) => {
    let baca = cacheTemplate.get(templateId);
    if (!baca) {
      baca = bacaPlaceholder(templateId);
      cacheTemplate.set(templateId, baca);
    }
    const placeholder = await baca;
    // {{NAMA_KEGIATAN}} memakai data {{nama_kegiatan}}.
    const dasar = await ambil(new Set(Array.from(placeholder, (x) => x.toLowerCase())));
    return { dasar, placeholder };
  };
}
