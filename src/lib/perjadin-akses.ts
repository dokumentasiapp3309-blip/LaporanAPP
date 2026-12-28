// P6.1/P6.1b — Penjaga akses bersama untuk route perjadin (server-only).
import "server-only";
import { NextResponse } from "next/server";
import { requireSession, getKegiatanHak } from "@/lib/auth";
import { getSupabaseAdmin } from "@/lib/supabase";
import { idPengguna } from "@/lib/supabase-util";
import { RE_UUID } from "@/lib/validators";
import type { MasaTugas } from "@/lib/perjadin";

export function galat(status: number, error: string) {
  return NextResponse.json({ ok: false, error }, { status });
}

export async function ambilSesi(): Promise<{ res: NextResponse } | { uid: string }> {
  try {
    const sesi = await requireSession();
    const uid = idPengguna(sesi);
    if (!uid) return { res: galat(401, "Sesi tidak valid. Silakan login ulang.") };
    return { uid };
  } catch (e) {
    const m = e instanceof Error ? e.message : "";
    if (m === "FORBIDDEN") return { res: galat(403, "Akun hanya-lihat tidak boleh mengubah data.") };
    if (m === "MUST_CHANGE_PASSWORD") return { res: galat(403, "Ganti password terlebih dahulu.") };
    return { res: galat(401, "Silakan login.") };
  }
}

export interface KonteksPerjadin {
  uid: string;
  kegiatanId: string;
  kegiatan: {
    kegiatan_id: string;
    kode_kegiatan: string;
    nama_kegiatan: string;
    tahun_anggaran: number;
    status_kegiatan: string;
    folder_drive_id: string | null;
  };
  arsip: boolean;
  lihatSemua: boolean;
  /** Pengelola (hak ubah kegiatan, bukan Viewer): satu-satunya yang boleh menerima tarif_rp/total_biaya (Aturan 20f). */
  pengelola: boolean;
  /** Boleh melihat tarif/total: peran pengelola, termasuk di kegiatan arsip (Viewer tidak). */
  lihatNominal: boolean;
  /** D1: boleh menghapus laporan yang sudah diajukan: Admin atau Ketua Tim kegiatan ini. */
  bisaHapusLaporan: boolean;
  /** Penugasan milik pemanggil di kegiatan ini (null bila tidak ditugaskan). */
  tugasSaya: { tugas_id: string; max_perjadin: number; masa: MasaTugas } | null;
  /** tugas_id petugas yang pengawasnya = pemanggil (binaan). */
  tugasBinaan: string[];
}

/** sesi sudah divalidasi pemanggil. Urutan: UUID -> hak lihat (404) -> Lapangan (409). */
export async function ambilKonteksPerjadin(
  uid: string,
  idRaw: string,
): Promise<{ res: NextResponse } | { k: KonteksPerjadin }> {
  if (!RE_UUID.test(idRaw)) return { res: galat(404, "Kegiatan tidak ditemukan.") };
  const hakData = await getKegiatanHak(uid, idRaw);
  if (!hakData) return { res: galat(404, "Kegiatan tidak ditemukan.") };
  const sb = getSupabaseAdmin();
  // A3: baris kegiatan sudah dibaca getKegiatanHak (select "*"), tidak diambil ulang.
  const keg = hakData.kegiatan as unknown as KonteksPerjadin["kegiatan"] & { tipe_kegiatan: string; ada_translok?: boolean | null };
  if (keg.tipe_kegiatan !== "LAPANGAN") return { res: galat(409, "Laporan perjalanan dinas hanya untuk kegiatan Lapangan.") };

  if (keg.ada_translok === false) return { res: galat(409, "Translok nonaktif untuk kegiatan ini.") };

  const hak = hakData.hak as unknown as { peranSaya?: string[] };
  const peran = Array.isArray(hak.peranSaya) ? hak.peranSaya : [];
  const lihatSemua =
    Boolean(hakData.isAdmin) ||
    Boolean(hakData.isViewer) ||
    peran.some((p) => /admin|ketua tim|pembuat|operator|viewer/i.test(String(p)));

  const pengelola = Boolean(hakData.hak.bisaUbah); // sudah false untuk Viewer & arsip
  const lihatNominal = peran.some((p) => ["Admin", "Ketua Tim", "Pembuat", "Operator"].includes(p)); // Viewer: ["Viewer"]

  const [{ data: saya, error: e1 }, { data: binaan, error: e2 }] = await Promise.all([
    sb.from("penugasan_petugas").select("tugas_id, max_perjadin, tgl_mulai_tugas, tgl_selesai_tugas").eq("kegiatan_id", idRaw).eq("user_id", uid).limit(1),
    sb.from("penugasan_petugas").select("tugas_id").eq("kegiatan_id", idRaw).eq("pengawas_id", uid),
  ]);

  if (e1 || e2) return { res: galat(500, "Gagal membaca penugasan. Coba lagi.") };

  return {
    k: {
      uid,
      kegiatanId: idRaw,
      kegiatan: {
        kegiatan_id: keg.kegiatan_id,
        kode_kegiatan: keg.kode_kegiatan,
        nama_kegiatan: keg.nama_kegiatan,
        tahun_anggaran: keg.tahun_anggaran,
        status_kegiatan: keg.status_kegiatan,
        folder_drive_id: keg.folder_drive_id ?? null,
      },
      arsip: keg.status_kegiatan === "ARSIP",
      lihatSemua,
      pengelola,
      lihatNominal,
      bisaHapusLaporan: pengelola && (Boolean(hakData.isAdmin) || hakData.kegiatan.ketua_tim_id === uid),
      tugasSaya: saya && saya[0] ? { tugas_id: saya[0].tugas_id, max_perjadin: Number(saya[0].max_perjadin ?? 0), masa: masaTugas(saya[0]) } : null,
      tugasBinaan: (binaan ?? []).map((b: { tugas_id: string }) => b.tugas_id),
    },
  };
}

const tgl = (x: unknown) => (x ? String(x).slice(0, 10) : null);
const masaTugas = (t: { tgl_mulai_tugas: unknown; tgl_selesai_tugas: unknown }): MasaTugas => ({ mulai: tgl(t.tgl_mulai_tugas), selesai: tgl(t.tgl_selesai_tugas) });

export interface KegiatanLaporanSaya {
  masa: MasaTugas;
  kegiatan_id: string;
  kode_kegiatan: string;
  nama_kegiatan: string;
  maks: number;
  terpakai: number;
  sisa: number;
}

/**
 * Dropdown kegiatan di wizard (Aturan 20e): kegiatan Lapangan non-ARSIP tempat pemanggil punya penugasan dengan
 * max_perjadin > 0, urut nama; `sisa` = kuota laporan yang belum terpakai. Satu elemen = wizard memakainya otomatis.
 */
export async function ambilKegiatanLaporanSaya(uid: string): Promise<KegiatanLaporanSaya[]> {
  const sb = getSupabaseAdmin();
  const { data: tugas, error: eTugas } = await sb.from("penugasan_petugas").select("tugas_id, kegiatan_id, max_perjadin, sisa_ditutup_at, tgl_mulai_tugas, tgl_selesai_tugas").eq("user_id", uid);
  if (eTugas) throw new Error(eTugas.message);
  const aktif = ((tugas ?? []) as { tugas_id: string; kegiatan_id: string; max_perjadin: number | null; sisa_ditutup_at: string | null; tgl_mulai_tugas: unknown; tgl_selesai_tugas: unknown }[])
    .filter((t) => Number(t.max_perjadin ?? 0) > 0)
    .slice(0, 200);
  if (aktif.length === 0) return [];
  const [{ data: keg, error: eKeg }, { data: lap, error: eLap }] = await Promise.all([
    sb
      .from("kegiatan")
      .select("kegiatan_id, kode_kegiatan, nama_kegiatan, tipe_kegiatan, status_kegiatan, ada_translok")
      .in("kegiatan_id", Array.from(new Set(aktif.map((t) => t.kegiatan_id)))),
    sb.from("laporan_perjadin").select("tugas_id").in("tugas_id", aktif.map((t) => t.tugas_id)),
  ]);
  if (eKeg || eLap) throw new Error((eKeg ?? eLap)!.message);
  const terpakaiPer = new Map<string, number>();
  for (const l of (lap ?? []) as { tugas_id: string }[]) terpakaiPer.set(l.tugas_id, (terpakaiPer.get(l.tugas_id) ?? 0) + 1);
  const hasil: KegiatanLaporanSaya[] = [];
  for (const g of (keg ?? []) as { kegiatan_id: string; kode_kegiatan: string; nama_kegiatan: string; tipe_kegiatan: string; status_kegiatan: string; ada_translok?: boolean }[]) {
    if (g.tipe_kegiatan !== "LAPANGAN" || g.status_kegiatan === "ARSIP" || g.ada_translok === false) continue;
    const t = aktif.find((x) => x.kegiatan_id === g.kegiatan_id);
    if (!t) continue;
    const maks = Number(t.max_perjadin ?? 0);
    const terpakai = terpakaiPer.get(t.tugas_id) ?? 0;
    hasil.push({ masa: masaTugas(t), kegiatan_id: g.kegiatan_id, kode_kegiatan: g.kode_kegiatan, nama_kegiatan: g.nama_kegiatan, maks, terpakai, sisa: t.sisa_ditutup_at ? 0 : Math.max(0, maks - terpakai) }); // 13.2: sisa ditutup = 0
  }
  return hasil.sort((a, b) => a.nama_kegiatan.localeCompare(b.nama_kegiatan, "id"));
}
