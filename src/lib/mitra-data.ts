import "server-only";
import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth";
import { getSupabaseAdmin } from "@/lib/supabase";
import {
  KAB_DALAM, KOLOM_PROFIL, NAMA_KAB_DALAM, NAMA_PROV_DALAM, PROV_DALAM,
  type IsianProfil, type ProfilMitra,
} from "@/lib/mitra";

export interface Akun {
  userId: string;
  role: string;
  status_pegawai: string;
}

export function galat(status: number, error: string) {
  return NextResponse.json({ ok: false, error }, { status });
}

/** Sesi + akun aktif menurut DB. Mengembalikan NextResponse bila ditolak. */
export async function akunMitraApi(): Promise<Akun | NextResponse> {
  let userId: string;
  try {
    userId = (await requireSession()).userId;
  } catch (e) {
    const p = e instanceof Error ? e.message : "";
    if (p === "FORBIDDEN" || p === "MUST_CHANGE_PASSWORD") return galat(403, "Akses ditolak.");
    return galat(401, "Silakan login kembali.");
  }
  const { data, error } = await getSupabaseAdmin()
    .from("users")
    .select("role_global, status_pegawai, is_aktif")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) return galat(500, "Gagal memeriksa hak akses.");
  if (!data || !data.is_aktif) return galat(403, "Akses ditolak.");
  return { userId, role: String(data.role_global), status_pegawai: String(data.status_pegawai) };
}

export const bolehCariMitra = (a: Akun) => ["ADMIN", "VIEWER", "KETUA_TIM"].includes(a.role);

/** Hak menu "Cari Mitra". Peran dari DB, bukan cookie: sesi 90 hari bisa menyimpan role lama. */
export async function bolehMenuCariMitra(userId: string): Promise<boolean> {
  const { data, error } = await getSupabaseAdmin().from("users").select("role_global, status_pegawai, is_aktif").eq("user_id", userId).maybeSingle();
  if (error) throw new Error(error.message);
  return !!data?.is_aktif && bolehCariMitra({ userId, role: String(data.role_global), status_pegawai: String(data.status_pegawai) });
}

/** Akun aktif berstatus MITRA (dipakai halaman & ikon "Profil Saya"). */
export async function adalahMitra(userId: string): Promise<boolean> {
  const { data, error } = await getSupabaseAdmin().from("users").select("status_pegawai, is_aktif").eq("user_id", userId).maybeSingle();
  if (error) throw new Error(error.message);
  return !!data?.is_aktif && data.status_pegawai === "MITRA";
}

export async function ambilProfil(userId: string): Promise<ProfilMitra | null> {
  const { data, error } = await getSupabaseAdmin().from("mitra_profil").select(KOLOM_PROFIL).eq("user_id", userId).maybeSingle();
  if (error) throw new Error(error.message);
  return data as ProfilMitra | null;
}

/**
 * Simpan isian profil. `olehMitra` menandai diubah_mitra_at (dipakai perbandingan impor tahunan).
 * Mengembalikan pesan galat bila kecamatan/desa tidak ada di master.
 */
export async function simpanProfil(userId: string, isian: IsianProfil, olehMitra: boolean): Promise<string | null> {
  const db = getSupabaseAdmin();
  const { wilayah: w, tempat_lahir, ...sisa } = isian;
  let lokasi: Partial<ProfilMitra>;

  if (w.dalam) {
    const kec = await db.from("master_kecamatan").select("kec_id, nama_kec").eq("kode_kec", w.kec_kode).eq("is_aktif", true).limit(1);
    if (kec.error) throw new Error(kec.error.message);
    const k = kec.data?.[0];
    if (!k) return "Kecamatan tidak ada di master.";
    const desa = await db.from("master_desa").select("nama_desa").eq("kec_id", k.kec_id).eq("kode_desa", w.desa_kode).limit(1);
    if (desa.error) throw new Error(desa.error.message);
    if (!desa.data?.[0]) return "Desa tidak ada di master kecamatan tersebut.";
    lokasi = {
      domisili_dalam: true,
      prov_kode: PROV_DALAM,
      kab_kode: KAB_DALAM,
      kec_kode: w.kec_kode,
      desa_kode: w.desa_kode,
      prov_nama: NAMA_PROV_DALAM,
      kab_nama: NAMA_KAB_DALAM,
      kec_nama: String(k.nama_kec).toUpperCase(),
      desa_nama: String(desa.data[0].nama_desa).toUpperCase(),
    };
  } else {
    lokasi = {
      domisili_dalam: false,
      prov_kode: null,
      kab_kode: null,
      kec_kode: null,
      desa_kode: null,
      prov_nama: w.prov_nama,
      kab_nama: w.kab_nama,
      kec_nama: w.kec_nama,
      desa_nama: w.desa_nama,
    };
  }

  const kini = new Date().toISOString();
  const { error } = await db.from("mitra_profil").upsert(
    {
      user_id: userId,
      ...sisa,
      ...lokasi,
      ...(tempat_lahir === undefined ? {} : { tempat_lahir }),
      ...(olehMitra ? { diubah_mitra_at: kini } : {}),
      updated_at: kini,
    },
    { onConflict: "user_id" },
  );
  if (error) throw new Error(error.message);
  return null;
}
