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
    .select("kegiatan_id, tipe_kegiatan, wajib_foto_sampel, ada_pelatihan, ketua_tim_id")
    .in("kegiatan_id", unik);
  if (kegErr) throw new Error(kegErr.message);
  const kegiatan = (kegData ?? []) as KegRow[];
  if (kegiatan.length === 0) return {};
  const idKeg = kegiatan.map((k) => k.kegiatan_id);
  const idLapangan = kegiatan.filter((k) => k.tipe_kegiatan === "LAPANGAN").map((k) => k.kegiatan_id);

  const { data: jenisData, error: jenisErr } = await sb
    .from("master_jenis_upload")
    .select("jenis_id, tipe_kegiatan, tahap, nama_dokumen, is_wajib");
  if (jenisErr) throw new Error(jenisErr.message);
  const jenis = ((jenisData ?? []) as JenisRingkas[]).map((j) => ({ ...j, tahap: Number(j.tahap) }));

  const dokumen = await ambilSemua<{ kegiatan_id: string; jenis_id: string; sesi_id: string | null }>((a, b) =>
    sb.from("dokumen_kegiatan").select("kegiatan_id, jenis_id, sesi_id").in("kegiatan_id", idKeg).order("doc_id").range(a, b),
  );

  type Tugas = { tugas_id: string; kegiatan_id: string; user_id: string; pengawas_id: string | null; max_perjadin: number | null; sisa_ditutup_at: string | null };
  type Sampel = {
    sampel_id: string;
    kegiatan_id: string;
    jenis_sampel: string;
    status_sampel: string;
    menggantikan_sampel_id: string | null;
  };
  type Laporan = { kegiatan_id: string; tugas_id: string; status_laporan: string };
  type Nilai = { kegiatan_id: string; dinilai_id: string; kategori: string; penilai_id: string };

  let st: { kegiatan_id: string }[] = [];
  let tugas: Tugas[] = [];
  let sampel: Sampel[] = [];
  let laporan: Laporan[] = [];
  let rekap: { kegiatan_id: string }[] = [];
  let nilai: Nilai[] = [];

  if (idLapangan.length > 0) {
    [st, tugas, sampel, laporan, rekap, nilai] = await Promise.all([
      ambilSemua<{ kegiatan_id: string }>((a, b) =>
        sb.from("surat_tugas").select("kegiatan_id").in("kegiatan_id", idLapangan).order("st_id").range(a, b),
      ),
      ambilSemua<Tugas>((a, b) =>
        sb
          .from("penugasan_petugas")
          .select("tugas_id, kegiatan_id, user_id, pengawas_id, max_perjadin, sisa_ditutup_at")
          .in("kegiatan_id", idLapangan)
          .order("tugas_id")
          .range(a, b),
      ),
      ambilSemua<Sampel>((a, b) =>
        sb
          .from("sampel_lapangan")
          .select("sampel_id, kegiatan_id, jenis_sampel, status_sampel, menggantikan_sampel_id")
          .in("kegiatan_id", idLapangan)
          .order("sampel_id")
          .range(a, b),
      ),
      ambilSemua<Laporan>((a, b) =>
        sb
          .from("laporan_perjadin")
          .select("kegiatan_id, tugas_id, status_laporan")
          .in("kegiatan_id", idLapangan)
          .order("perjadin_id")
          .range(a, b),
      ),
      ambilSemua<{ kegiatan_id: string }>((a, b) =>
        sb
          .from("dokumen_spj")
          .select("kegiatan_id")
          .in("kegiatan_id", idLapangan)
          .eq("kode_template", "REKAP_TRANSLOK")
          .order("spj_id")
          .range(a, b),
      ),
      ambilSemua<Nilai>((a, b) =>
        sb
          .from("penilaian_header")
          .select("kegiatan_id, dinilai_id, kategori, penilai_id")
          .in("kegiatan_id", idLapangan)
          .order("nilai_id")
          .range(a, b),
      ),
    ]);
  }

  // 11.4: sesi pelatihan hanya untuk kegiatan Lapangan yang ada pelatihannya.
  type Sesi = { sesi_id: string; kegiatan_id: string; gelombang: string; kelas: string; lokasi: string; tgl_mulai: string | null; tgl_selesai: string | null };
  const idPelatihan = kegiatan.filter((k) => k.tipe_kegiatan === "LAPANGAN" && k.ada_pelatihan).map((k) => k.kegiatan_id);
  const sesi = idPelatihan.length
    ? await ambilSemua<Sesi>((a, b) =>
        sb
          .from("sesi")
          .select("sesi_id, kegiatan_id, gelombang, kelas, lokasi, tgl_mulai, tgl_selesai")
          .in("kegiatan_id", idPelatihan)
          .eq("kategori", "PELATIHAN")
          .order("created_at")
          .order("sesi_id")
          .range(a, b),
      )
    : [];
  const sesiPer = kelompok(sesi, "kegiatan_id");

  // PN.2: ASN (termasuk pengawas ASN) tidak masuk hitungan penilaian.
  const idAsn = new Set<string>();
  const idOrang = [...new Set(tugas.flatMap((t) => [t.user_id, t.pengawas_id]).filter((x): x is string => !!x))];
  for (let i = 0; i < idOrang.length; i += 100) {
    const { data, error } = await sb.from("users").select("user_id").eq("status_pegawai", "ASN").in("user_id", idOrang.slice(i, i + 100));
    if (error) throw new Error(error.message);
    for (const u of (data ?? []) as { user_id: string }[]) idAsn.add(u.user_id);
  }

  const peranKetua = idLapangan.length
    ? await ambilSemua<{ kegiatan_id: string; user_id: string }>((a, b) =>
        sb.from("kegiatan_role").select("kegiatan_id, user_id").in("kegiatan_id", idLapangan).eq("peran", "KETUA_TIM").order("kegiatan_id").order("user_id").range(a, b),
      )
    : [];
  const ketuaPer = kelompok(peranKetua, "kegiatan_id");

  const dokPer = kelompok(dokumen, "kegiatan_id");
  const stPer = kelompok(st, "kegiatan_id");
  const tugasPer = kelompok(tugas, "kegiatan_id");
  const sampelPer = kelompok(sampel, "kegiatan_id");
  const laporanPer = kelompok(laporan, "kegiatan_id");
  const rekapPer = kelompok(rekap, "kegiatan_id");
  const nilaiPer = kelompok(nilai, "kegiatan_id");

  // Foto sampel hanya dibaca untuk kegiatan yang mewajibkannya.
  const fotoPer = new Map<string, Set<string>>();
  for (const k of kegiatan) {
    if (k.tipe_kegiatan !== "LAPANGAN" || !k.wajib_foto_sampel) continue;
    const a = analisisSampel(sampelPer.get(k.kegiatan_id) ?? []);
    const adaFoto = new Set<string>();
    for (const potongan of potong(a.idBerhasil, 100)) {
      const { data, error } = await sb.from("sampel_foto").select("sampel_id").in("sampel_id", potongan);
      if (error) throw new Error(error.message);
      for (const f of (data ?? []) as { sampel_id: string }[]) adaFoto.add(f.sampel_id);
    }
    fotoPer.set(k.kegiatan_id, adaFoto);
  }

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
      stJumlah: (stPer.get(id) ?? []).length,
      tugas: (tugasPer.get(id) ?? []).map((t) => ({ tugas_id: t.tugas_id, user_id: t.user_id, pengawas_id: t.pengawas_id, max_perjadin: t.max_perjadin, asn: idAsn.has(t.user_id), sisaDitutup: !!t.sisa_ditutup_at })).concat(
        (tugasPer.get(id) ?? []).filter((t) => t.pengawas_id && idAsn.has(t.pengawas_id)).map((t) => ({ tugas_id: "", user_id: t.pengawas_id as string, pengawas_id: t.pengawas_id, max_perjadin: 0, asn: true, sisaDitutup: false })),
      ),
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
