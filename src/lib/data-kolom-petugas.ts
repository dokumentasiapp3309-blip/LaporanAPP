import "server-only";
import { kolomPetugas, type OrangKolom, type TugasKolom } from "@/lib/kolom-petugas";
import type { getSupabaseAdmin } from "@/lib/supabase";
import { potong } from "@/lib/supabase-util";

/** Ambil data kolom petugas (lihat `kolom-petugas.ts`) untuk dokumen berbasis laporan: hasil per tugas_id. */
export async function ambilKolomPetugas(
  sb: ReturnType<typeof getSupabaseAdmin>,
  daftar: { user_id: string; tugas_id: string }[],
): Promise<Map<string, ReturnType<typeof kolomPetugas>>> {
  async function ambil<T>(tabel: string, kolom: string, kunci: string, nilai: (string | null | undefined)[]): Promise<T[]> {
    const hasil: T[] = [];
    for (const bagian of potong(Array.from(new Set(nilai.filter((x): x is string => !!x))), 100)) {
      const { data, error } = await sb.from(tabel).select(kolom).in(kunci, bagian);
      if (error) throw new Error(error.message);
      hasil.push(...((data ?? []) as unknown as T[]));
    }
    return hasil;
  }

  const users = await ambil<OrangKolom & { user_id: string }>(
    "users", "user_id, id_pegawai, nama_lengkap, pangkat, golongan, jabatan, status_pegawai", "user_id", daftar.map((d) => d.user_id),
  );
  const tugas = await ambil<TugasKolom & { tugas_id: string }>(
    "penugasan_petugas", "tugas_id, status_tugas, uraian_kegiatan, tgl_mulai_tugas, tgl_selesai_tugas, kec_id, desa_id", "tugas_id", daftar.map((d) => d.tugas_id),
  );
  const kec = await ambil<{ kec_id: string; nama_kec: string }>("master_kecamatan", "kec_id, nama_kec", "kec_id", tugas.map((t) => t.kec_id));
  const desa = await ambil<{ desa_id: string; nama_desa: string }>("master_desa", "desa_id, nama_desa", "desa_id", tugas.map((t) => t.desa_id));

  const wilayah = {
    kecNama: new Map(kec.map((k) => [k.kec_id, k.nama_kec])),
    desaNama: new Map(desa.map((d) => [d.desa_id, d.nama_desa])),
  };
  const orang = new Map(users.map((u) => [u.user_id, u]));
  const perTugas = new Map(tugas.map((t) => [t.tugas_id, t]));
  const hasil = new Map<string, ReturnType<typeof kolomPetugas>>();
  for (const d of daftar) {
    const u = orang.get(d.user_id);
    if (u) hasil.set(d.tugas_id, kolomPetugas(u, perTugas.get(d.tugas_id) ?? null, wilayah));
  }
  return hasil;
}
