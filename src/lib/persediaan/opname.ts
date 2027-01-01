import "server-only";
import { galat } from "@/lib/persediaan/permintaan";

export const OPNAME_TIDAK_ADA = "Opname tidak ditemukan. Muat ulang daftar opname.";

const PESAN: Record<string, [string, number]> = {
  DRAF_SUDAH_ADA: ["Masih ada draf opname. Selesaikan atau batalkan draf itu dulu.", 409],
  TANGGAL_TIDAK_SAH: ["Tanggal opname harus sesudah opname terakhir dan paling lambat hari ini.", 400],
  TIDAK_BISA_DIUBAH: ["Opname ini sudah selesai atau dibatalkan. Muat ulang halaman.", 409],
  TIDAK_BISA_DIBATALKAN: ["Tidak bisa dibatalkan: sudah batal, bukan opname terakhir, atau sudah ada transaksi sesudah diselesaikan.", 409],
  ITEM_TIDAK_COCOK: ["Daftar barang berubah. Muat ulang halaman, lalu isi lagi.", 409],
  JUMLAH_TIDAK_SAH: ["Hasil hitung harus angka bulat, 0 atau lebih.", 400],
  NOMOR_KOSONG: ["Isi nomor BA.", 400],
  BELUM_DIHITUNG: ["Masih ada barang yang belum dihitung.", 400],
  ALASAN_WAJIB: ["Isi alasan untuk setiap barang yang selisih.", 400],
  STOK_KURANG: ["Selisih tidak bisa disesuaikan karena barangnya sudah keluar sesudah tanggal opname. Periksa hitungan.", 409],
  PENANDA_TANGAN_KOSONG: ["Atur Kepala BPS dan pengelola penanda tangan di Pengaturan persediaan dulu.", 400],
};

/** Galat rpc opname -> respons. `ganti` menimpa pesan untuk kode tertentu. */
export function galatOpname(error: { message: string }, ganti: Record<string, string> = {}) {
  const kode = Object.keys(PESAN).find((k) => error.message.startsWith(k));
  if (!kode) {
    console.error("[persediaan/opname] rpc", error);
    return galat("Gagal menyimpan. Coba lagi.", 500);
  }
  const [pesan, status] = PESAN[kode];
  // Bentuk "KODE: nama barang".
  const nama = error.message.slice(kode.length).replace(/^:\s*/, "");
  const teks = ganti[kode] ?? pesan;
  return galat(nama ? `${nama}: ${teks}` : teks, status);
}
