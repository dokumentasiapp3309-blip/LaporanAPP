// Pembantu layar /persediaan. Aman diimpor Client Component (tanpa "server-only").

const ZONA = "Asia/Jakarta";

export const angka = (n: number) => n.toLocaleString("id-ID");

/** Tanggal WIB dalam bentuk YYYY-MM-DD (untuk isian tanggal dan perbandingan). */
export const tglWib = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: ZONA });
export const hariIni = () => tglWib(new Date());

const format = (t: string, dateStyle: "medium" | "long") =>
  new Date(`${t}T00:00:00Z`).toLocaleDateString("id-ID", { timeZone: "UTC", dateStyle });

/** Untuk tanggal tanpa jam (YYYY-MM-DD). */
export const tanggal = (t: string) => format(t, "medium");
export const tanggalPanjang = (t: string) => format(t, "long");

/** Untuk cap waktu lengkap (ISO), ditampilkan menurut WIB. */
export const tanggalWib = (iso: string) => new Date(iso).toLocaleDateString("id-ID", { timeZone: ZONA, dateStyle: "medium" });
export const waktuWib = (iso: string) =>
  `${new Date(iso).toLocaleString("id-ID", { timeZone: ZONA, dateStyle: "medium", timeStyle: "short" })} WIB`;

export const KELOMPOK = [["REGULER", "Persediaan Reguler"], ["SISA_KEGIATAN", "Sisa Kegiatan Sensus dan Survey"]] as const;

const JENIS: Record<string, string> = {
  SALDO_AWAL: "Saldo awal", MASUK: "Masuk", KELUAR: "Keluar", RUSAK: "Rusak", USANG: "Usang", PENYESUAIAN: "Penyesuaian", HAPUS: "Dihapus",
};
/** Kolom "Uraian" pada kartu stok. */
export const uraianMutasi = (b: { jenis: string; ditandai: number; keterangan: string }) =>
  `${JENIS[b.jenis] ?? b.jenis}${b.ditandai ? ` ${angka(b.ditandai)}` : ""}${b.keterangan && b.keterangan !== JENIS[b.jenis] ? `: ${b.keterangan}` : ""}`;

/** Isian teks, angka, tanggal, dan pilihan. text-base di HP agar iOS tidak memperbesar layar. */
export const INPUT = "min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-base sm:text-sm focus-visible:ring-2 focus-visible:ring-blue-600";

export const json = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

export class GalatApi extends Error {
  constructor(
    pesan: string,
    /** Kosong bila server tidak terjangkau. */
    readonly status?: number,
    /** true = koneksi putus atau jawaban bukan JSON: hasil di server tidak diketahui. */
    readonly putus = false,
  ) {
    super(pesan);
    this.name = "GalatApi";
  }
}

/**
 * Data terakhir per URL, hanya di memori tab. Login dan logout memuat penuh halaman, jadi tidak terbawa ke akun lain.
 * Dikosongkan setiap ada permintaan yang mengubah data, dan saat akses ditolak.
 */
const simpanan = new Map<string, unknown>();
let generasi = 0;
function kosongkanSimpanan() {
  generasi++;
  simpanan.clear();
}

export const tersimpan = <T>(url: string) => simpanan.get(url) as T | undefined;

/** ambil() yang hasilnya diingat, untuk ditampilkan dulu pada kunjungan berikutnya. */
export async function ambilSimpan<T>(url: string): Promise<T> {
  const awal = generasi;
  const j = await ambil<T>(url);
  // Jawaban yang diminta sebelum ada perubahan data tidak disimpan.
  if (awal === generasi) simpanan.set(url, j);
  return j;
}

/** fetch + JSON. Selalu melempar GalatApi dengan pesan yang bisa langsung ditampilkan. */
export async function ambil<T>(url: string, init?: RequestInit): Promise<T> {
  const ubah = !!init?.method && init.method !== "GET";
  if (ubah) kosongkanSimpanan();
  const r = await fetch(url, { cache: "no-store", ...init }).catch(() => null);
  // Sekali lagi: data yang dibaca selagi perubahan diproses bisa masih lama.
  if (ubah || r?.status === 401 || r?.status === 403) kosongkanSimpanan();
  if (!r) throw new GalatApi("Tidak tersambung. Periksa internet lalu coba lagi.", undefined, true);
  const j = await r.json().catch(() => null);
  if (r.ok && j) return j as T;
  throw new GalatApi(j?.error || "Gagal memproses. Muat ulang halaman lalu coba lagi.", r.status, !j);
}

/** UUID v4. crypto.randomUUID tidak ada di http biasa (mis. uji lewat jaringan lokal). */
export function idBaru() {
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 15) | 64;
  b[8] = (b[8] & 63) | 128;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
