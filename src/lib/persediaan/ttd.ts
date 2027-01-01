import "server-only";
import { getSupabaseAdmin } from "@/lib/supabase";
import { RE_UUID } from "@/lib/validators";

export type Orang = { nama: string; nip: string } | null;

export interface Identitas {
  nama_kabupaten: string; alamat: string; web: string; email: string; kota_ttd: string; kode_kantor: string;
}

/** Identitas kantor untuk kop dan tanda tangan, diatur di Pengaturan persediaan. */
export async function identitasKantor(): Promise<Identitas> {
  const { data, error } = await getSupabaseAdmin().from("pengaturan_persediaan")
    .select("nama_kabupaten, alamat, web, email, kota_ttd, kode_kantor").eq("id", 1).single();
  if (error) throw new Error(error.message);
  return data as Identitas;
}

/** Penanda tangan laporan: Kepala BPS dan Pengelola Barang dari Pengaturan. Yang nonaktif = null. */
export async function ttdLaporan(): Promise<{ kepala: Orang; pengelola: Orang; kantor: Identitas }> {
  const sb = getSupabaseAdmin();
  const atur = await sb.from("pengaturan_persediaan").select("kepala_id, pengelola_ttd_id").eq("id", 1).maybeSingle();
  if (atur.error) throw new Error(atur.error.message);
  const ids = [atur.data?.kepala_id, atur.data?.pengelola_ttd_id].filter((x): x is string => !!x && RE_UUID.test(x));
  const orang = new Map<string, Orang>();
  if (ids.length) {
    const u = await sb.from("users").select("user_id, nama_lengkap, id_pegawai").in("user_id", ids).eq("is_aktif", true);
    if (u.error) throw new Error(u.error.message);
    for (const x of u.data ?? []) orang.set(String(x.user_id), { nama: x.nama_lengkap ?? "", nip: x.id_pegawai ?? "" });
  }
  return {
    kantor: await identitasKantor(),
    kepala: orang.get(atur.data?.kepala_id ?? "") ?? null,
    pengelola: orang.get(atur.data?.pengelola_ttd_id ?? "") ?? null,
  };
}
