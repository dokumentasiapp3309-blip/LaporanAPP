import "server-only";
import { getSupabaseAdmin } from "@/lib/supabase";
import { NAMA_TAHAP } from "@/lib/validators";
import { ambilSemua, potong } from "@/lib/supabase-util";
import {
  analisisSampel,
  bangunProgresKegiatan,
  type DataProgres,
  labelSesi,
  type JenisRingkas,
  type ProgresKegiatan,
} from "@/lib/progres";

/**
 * P3.3 — Mengambil data dari Supabase lalu menghitung progres tahap untuk beberapa kegiatan sekaligus.
 * PEMANGGIL WAJIB sudah memastikan hak lihat tiap id (getKegiatanHak); fungsi ini tidak memeriksa hak.
 */

interface KegRow { ketua_tim_id: string | null;
  kegiatan_id: string;
  tipe_kegiatan: "RAPAT_RUTIN" | "LAPANGAN";
  wajib_foto_sampel: boolean | null;
  ada_pelatihan: boolean | null;
  ada_translok: boolean | null;
}

function kelompok<T extends Record<string, unknown>>(rows: T[], kunci: keyof T & string): Map<string, T[]> {
  const peta = new Map<string, T[]>();
  for (const r of rows) {
    const k = String(r[kunci]);
    const arr = peta.get(k);
    if (arr) arr.push(r);
    else peta.set(k, [r]);
  }
  return peta;
}

export async function ambilProgresKegiatan(ids: string[]): Promise<Record<string, ProgresKegiatan>> {
  const unik = Array.from(new Set(ids));
  if (unik.length === 0) return {};
  const sb = getSupabaseAdmin();

  const { data: kegData, error: kegErr } = await sb
    .from("kegiatan")
    .select("kegiatan_id, tipe_kegiatan, wajib_foto_sampel, ada_pelatihan, ada_translok, ketua_tim_id")
    .in("kegiatan_id", unik);
  if (kegErr) throw new Error(kegErr.message);
  const kegiatan = (kegData ?? []) as KegRow[];
  if (kegiatan.length === 0) return {};
  const idKeg = kegiatan.map((k) => k.kegiatan_id);
  const idLapangan = kegiatan.filter((k) => k.tipe_kegiatan === "LAPANGAN").map((k) => k.kegiatan_id);

  type Tugas = { tugas_id: string; kegiatan_id: string; user_id: string; pengawas_id: string | null; max_perjadin: number | null; sisa_ditutup_at: string | null; st_id: string | null };
  type Sampel = {
    sampel_id: string;
    kegiatan_id: string;
    jenis_sampel: string;
    status_sampel: string;
    menggantikan_sampel_id: string | null;
  };
  type Laporan = { kegiatan_id: string; tugas_id: string; status_laporan: string };
  type Nilai = { kegiatan_id: string; dinilai_id: string; kategori: string; penilai_id: string };

  // 11.4: sesi pelatihan hanya untuk kegiatan Lapangan yang ada pelatihannya.
  type Sesi = { sesi_id: string; kegiatan_id: string; gelombang: string; kelas: string; lokasi: string; tgl_mulai: string | null; tgl_selesai: string | null };
  const idPelatihan = kegiatan.filter((k) => k.tipe_kegiatan === "LAPANGAN" && k.ada_pelatihan).map((k) => k.kegiatan_id);

  /** Baca semua baris satu tabel untuk kegiatan tertentu; daftar kosong = tanpa query. */
  const baca = <T,>(tabel: string, kolom: string, urut: string, dari: string[] = idLapangan) =>
    dari.length
      ? ambilSemua<T>((a, b) => sb.from(tabel).select(kolom).in("kegiatan_id", dari).order(urut).range(a, b))
      : Promise.resolve([] as T[]);

  const [jenisRes, dokumen, tugas, sampel, laporan, rekap, nilai, sesi, peranKetua] = await Promise.all([
    sb.from("master_jenis_upload").select("jenis_id, tipe_kegiatan, tahap, nama_dokumen, is_wajib"),
    baca<{ kegiatan_id: string; jenis_id: string; sesi_id: string | null }>("dokumen_kegiatan", "kegiatan_id, jenis_id, sesi_id", "doc_id", idKeg),
    baca<Tugas>("penugasan_petugas", "tugas_id, kegiatan_id, user_id, pengawas_id, max_perjadin, sisa_ditutup_at, st_id", "tugas_id"),
    baca<Sampel>("sampel_lapangan", "sampel_id, kegiatan_id, jenis_sampel, status_sampel, menggantikan_sampel_id", "sampel_id"),
    baca<Laporan>("laporan_perjadin", "kegiatan_id, tugas_id, status_laporan", "perjadin_id"),
    idLapangan.length
      ? ambilSemua<{ kegiatan_id: string }>((a, b) =>
          sb.from("dokumen_spj").select("kegiatan_id").in("kegiatan_id", idLapangan).eq("kode_template", "REKAP_TRANSLOK").order("spj_id").range(a, b),
        )
      : Promise.resolve([] as { kegiatan_id: string }[]),
    baca<Nilai>("penilaian_header", "kegiatan_id, dinilai_id, kategori, penilai_id", "nilai_id"),
    idPelatihan.length
      ? ambilSemua<Sesi>((a, b) =>
          sb
            .from("sesi")
            .select("sesi_id, kegiatan_id, gelombang, kelas, lokasi, tgl_mulai, tgl_selesai")
            .in("kegiatan_id", idPelatihan)
            .eq("kategori", "PELATIHAN")
            .order("created_at")
            .order("sesi_id")
            .range(a, b),
        )
      : Promise.resolve([] as Sesi[]),
    idLapangan.length
      ? ambilSemua<{ kegiatan_id: string; user_id: string }>((a, b) =>
          sb.from("kegiatan_role").select("kegiatan_id, user_id").in("kegiatan_id", idLapangan).eq("peran", "KETUA_TIM").order("kegiatan_id").order("user_id").range(a, b),
        )
      : Promise.resolve([] as { kegiatan_id: string; user_id: string }[]),
  ]);
  if (jenisRes.error) throw new Error(jenisRes.error.message);
  const jenis = ((jenisRes.data ?? []) as JenisRingkas[]).map((j) => ({ ...j, tahap: Number(j.tahap) }));
  const sesiPer = kelompok(sesi, "kegiatan_id");

  // PN.2: ASN (termasuk pengawas ASN) tidak masuk hitungan penilaian.
  const idAsn = new Set<string>();
  const idOrang = [...new Set(tugas.flatMap((t) => [t.user_id, t.pengawas_id]).filter((x): x is string => !!x))];
  await Promise.all(
    potong(idOrang, 100).map(async (bagian) => {
      const { data, error } = await sb.from("users").select("user_id").eq("status_pegawai", "ASN").in("user_id", bagian);
      if (error) throw new Error(error.message);
      for (const u of (data ?? []) as { user_id: string }[]) idAsn.add(u.user_id);
    }),
  );

  const ketuaPer = kelompok(peranKetua, "kegiatan_id");

  const dokPer = kelompok(dokumen, "kegiatan_id");
  const tugasPer = kelompok(tugas, "kegiatan_id");
  const sampelPer = kelompok(sampel, "kegiatan_id");
  const laporanPer = kelompok(laporan, "kegiatan_id");
  const rekapPer = kelompok(rekap, "kegiatan_id");
  const nilaiPer = kelompok(nilai, "kegiatan_id");

  // Foto sampel hanya dibaca untuk kegiatan yang mewajibkannya.
  const fotoPer = new Map<string, Set<string>>();
  await Promise.all(
    kegiatan
      .filter((k) => k.tipe_kegiatan === "LAPANGAN" && k.wajib_foto_sampel)
      .map(async (k) => {
        const a = analisisSampel(sampelPer.get(k.kegiatan_id) ?? []);
        const adaFoto = new Set<string>();
        for (const bagian of potong(a.idBerhasil, 100)) {
          const foto = await ambilSemua<{ sampel_id: string }>((x, y) =>
            sb.from("sampel_foto").select("sampel_id").in("sampel_id", bagian).order("foto_id").range(x, y),
          );
          for (const f of foto) adaFoto.add(f.sampel_id);
        }
        fotoPer.set(k.kegiatan_id, adaFoto);
      }),
  );

  const hasil: Record<string, ProgresKegiatan> = {};
  for (const k of kegiatan) {
    const id = k.kegiatan_id;
    const data: DataProgres = {
      kegiatanId: id,
      tipe: k.tipe_kegiatan,
      wajibFoto: !!k.wajib_foto_sampel,
      jenis,
      dokumenJenisIds: (dokPer.get(id) ?? []).map((d) => d.jenis_id),
      dokumenSesi: (dokPer.get(id) ?? []).map((d) => ({ jenis_id: d.jenis_id, sesi_id: d.sesi_id })),
      sesiPelatihan: (sesiPer.get(id) ?? []).map((s) => ({ sesi_id: s.sesi_id, label: labelSesi(s) })),
      tugas: (tugasPer.get(id) ?? []).map((t) => ({ tugas_id: t.tugas_id, user_id: t.user_id, pengawas_id: t.pengawas_id, max_perjadin: t.max_perjadin, asn: idAsn.has(t.user_id), sisaDitutup: !!t.sisa_ditutup_at, adaSt: !!t.st_id })),
      pengawasAsn: (tugasPer.get(id) ?? []).map((t) => t.pengawas_id).filter((x): x is string => !!x && idAsn.has(x)),
      adaPelatihan: k.ada_pelatihan !== false,
      adaTranslok: k.ada_translok !== false,
      sampel: (sampelPer.get(id) ?? []).map((s) => ({
        sampel_id: s.sampel_id,
        jenis_sampel: s.jenis_sampel,
        status_sampel: s.status_sampel,
        menggantikan_sampel_id: s.menggantikan_sampel_id,
      })),
      sampelDenganFoto: fotoPer.get(id) ?? new Set<string>(),
      laporan: (laporanPer.get(id) ?? []).map((l) => ({ tugas_id: l.tugas_id, status_laporan: l.status_laporan })),
      rekapJumlah: (rekapPer.get(id) ?? []).length,
      nilai: (nilaiPer.get(id) ?? []).map((n) => ({ dinilai_id: n.dinilai_id, kategori: n.kategori, penilai_id: n.penilai_id })),
      ketua: [...(ketuaPer.get(id) ?? []).map((p) => p.user_id), ...(k.ketua_tim_id ? [k.ketua_tim_id] : [])],
    };
    hasil[id] = bangunProgresKegiatan(data, (t) => NAMA_TAHAP[t] ?? `Tahap ${t}`);
  }
  return hasil;
}
