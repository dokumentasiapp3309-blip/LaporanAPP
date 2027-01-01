import "server-only";
import { NextResponse } from "next/server";
import { aksesPersediaan, type AksesPersediaan } from "@/lib/persediaan/akses";
import { getSupabaseAdmin } from "@/lib/supabase";
import { RE_UUID } from "@/lib/validators";

/** Pembantu bersama route /api/persediaan/permintaan. */
export const galat = (error: string, status: number) => NextResponse.json({ error }, { status });

/** Mengembalikan akses, atau respons penolakan. */
export async function wajibAkses(): Promise<AksesPersediaan | NextResponse> {
  try {
    return (await aksesPersediaan()) ?? galat("Khusus ASN.", 403);
  } catch (e) {
    console.error("[persediaan/permintaan] akses", e);
    return galat("Gagal memeriksa sesi. Muat ulang atau login lagi.", 401);
  }
}

const PESAN: Record<string, [string, number]> = {
  ITEM_KOSONG: ["Belum ada barang dipilih. Isi jumlah minimal satu barang.", 400],
  PEMOHON_TIDAK_SAH: ["Akun Anda tidak ditemukan. Login lagi, atau hubungi Admin.", 403],
  KETUA_TIDAK_SAH: ["Ketua Tim itu sudah tidak berlaku. Pilih Ketua Tim lain atau pakai \"Lainnya\".", 409],
  KETUA_KOSONG: ["Isi nama Ketua Tim dan nama tim.", 400],
  TIDAK_BISA_DIUBAH: ["Pengajuan ini tidak bisa diubah lagi (sudah diserahkan atau dibatalkan). Muat ulang riwayat.", 409],
  STOK_KURANG: ["Stok salah satu barang tidak cukup atau barang sudah tidak tersedia. Muat ulang daftar barang, lalu sesuaikan jumlahnya.", 409],
};

const teks = (v: unknown) => (typeof v === "string" ? v.trim().slice(0, 150) : "");

/** Buat (id null) atau ubah pengajuan lewat rpc simpan_permintaan. */
export async function simpanPermintaan(req: Request, userId: string, id: string | null): Promise<NextResponse> {
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!b || typeof b !== "object") return galat("Data tidak terbaca. Muat ulang halaman lalu coba lagi.", 400);

  const items = Array.isArray(b.items) ? (b.items as { barang_id?: unknown; jumlah?: unknown }[]) : [];
  if (items.length === 0) return galat(...PESAN.ITEM_KOSONG);
  if (items.length > 100) return galat("Maksimal 100 barang per pengajuan. Pecah menjadi beberapa pengajuan.", 400);
  const bersih: { barang_id: string; jumlah: number }[] = [];
  const sudah = new Set<string>();
  for (const it of items) {
    const barang = typeof it?.barang_id === "string" ? it.barang_id.toLowerCase() : "";
    const jumlah = it?.jumlah;
    if (!RE_UUID.test(barang) || typeof jumlah !== "number" || !Number.isInteger(jumlah) || jumlah < 1 || jumlah > 1_000_000) {
      return galat("Jumlah barang harus angka bulat minimal 1. Periksa pilihan Anda.", 400);
    }
    if (sudah.has(barang)) return galat("Ada barang yang dipilih dua kali. Gabungkan jumlahnya.", 400);
    sudah.add(barang);
    bersih.push({ barang_id: barang, jumlah });
  }

  const ketuaId = typeof b.ketua_id === "string" && b.ketua_id ? b.ketua_id : null;
  if (ketuaId && !RE_UUID.test(ketuaId)) return galat(...PESAN.KETUA_TIDAK_SAH);

  // Hanya dipakai saat membuat; kiriman ulang dengan kunci sama mengembalikan pengajuan yang sudah ada.
  const kunci = typeof b.kunci === "string" && RE_UUID.test(b.kunci) ? b.kunci : null;

  const { data, error } = await getSupabaseAdmin().rpc("simpan_permintaan", {
    p_id: id,
    p_pemohon: userId,
    p_ketua_id: ketuaId,
    p_tim: teks(b.tim),
    p_ketua_nama: teks(b.ketua_nama),
    p_ketua_nip: teks(b.ketua_nip),
    p_items: bersih,
    p_kunci: kunci,
  });
  if (error) {
    const kode = Object.keys(PESAN).find((k) => error.message.includes(k));
    if (kode) return galat(...PESAN[kode]);
    console.error("[persediaan/permintaan] simpan", error);
    return galat("Pengajuan gagal disimpan. Coba lagi.", 500);
  }
  return NextResponse.json({ id: data });
}
