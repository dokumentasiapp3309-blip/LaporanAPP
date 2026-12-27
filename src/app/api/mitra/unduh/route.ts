import { NextResponse, NextRequest } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase";
import { potong } from "@/lib/supabase-util";
import { EXCEL_MIME_TYPE, exportMitraExcel } from "@/lib/excel";
import { hariIni, PENDIDIKAN, type NilaiMitra, type Pendidikan } from "@/lib/mitra";
import { akunMitraApi, galat } from "@/lib/mitra-data";
import { catatAudit } from "@/lib/audit";
import { GET as cariMitra } from "../route";

interface Baris {
  user_id: string;
  id_pegawai: string;
  nama: string;
  umur: number | null;
  jenis_kelamin: string | null;
  pendidikan: Pendidikan | null;
  kab_nama: string | null;
  kec_nama: string | null;
  desa_nama: string | null;
  posisi: string | null;
  sedang_bertugas: number;
  nilai: NilaiMitra;
}
type Kontak = { user_id: string; no_telp: string | null; email: string | null; alamat_detail: string | null; tgl_lahir: string | null };

/** GET: Excel hasil filter Cari Mitra (filter sama dengan /api/mitra). Khusus Admin. */
export async function GET(req: NextRequest) {
  const akun = await akunMitraApi();
  if (akun instanceof NextResponse) return akun;
  if (akun.role !== "ADMIN") return galat(403, "Unduh data hanya untuk Admin.");

  try {
    const url = new URL(req.url);
    url.searchParams.set("semua", "1");
    const res = await cariMitra(new NextRequest(url, { headers: req.headers }));
    if (!res.ok) return res;
    const { items } = (await res.json()) as { items: Baris[] };
    const kontak: Kontak[] = [];
    for (const ids of potong(items.map((m) => m.user_id), 100)) {
      const { data, error } = await getSupabaseAdmin().from("mitra_profil").select("user_id, no_telp, email, alamat_detail, tgl_lahir").in("user_id", ids);
      if (error) throw new Error(error.message);
      kontak.push(...((data ?? []) as Kontak[]));
    }
    const peta = new Map(kontak.map((k) => [k.user_id, k]));
    const file = exportMitraExcel(
      ["SOBAT ID", "Nama", "Umur", "Tanggal lahir", "JK", "Pendidikan", "Desa", "Kecamatan", "Kabupaten", "Alamat detail", "No. telepon", "Email", "Posisi", "Nilai rata-rata", "Nilai Pencacah", "Nilai Pengawas", "Tugas berjalan"],
      items.map((m) => {
        const k = peta.get(m.user_id);
        return [m.id_pegawai, m.nama, m.umur, k?.tgl_lahir, m.jenis_kelamin, m.pendidikan && PENDIDIKAN[m.pendidikan], m.desa_nama, m.kec_nama, m.kab_nama,
          k?.alamat_detail, k?.no_telp, k?.email, m.posisi, m.nilai.gabungan?.rata, m.nilai.pencacah?.rata, m.nilai.pengawas?.rata, m.sedang_bertugas];
      }),
    );
    catatAudit(req, { userId: akun.userId, aksi: "MITRA_UNDUH", entitas: "users", entitasId: null, kegiatanId: null, ringkasan: `Unduh data mitra: ${items.length} baris`, metadata: null });
    return new NextResponse(new Uint8Array(file), {
      headers: {
        "Content-Type": EXCEL_MIME_TYPE,
        "Content-Disposition": `attachment; filename="mitra-${hariIni()}.xlsx"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (e) {
    console.error("[api/mitra/unduh]", e);
    return galat(500, "Gagal membuat file Excel.");
  }
}
