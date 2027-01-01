import { NextResponse } from "next/server";
import { catatAudit } from "@/lib/audit";
import { galat } from "@/lib/persediaan/permintaan";
import { bulat, tanggalSah, wajibPengelola } from "@/lib/persediaan/serah";
import { getSupabaseAdmin } from "@/lib/supabase";
import { ambilSemua, potong } from "@/lib/supabase-util";
import { RE_UUID } from "@/lib/validators";

interface Lapisan { stok_id: string; barang_id: string; harga: number; rusak: number; usang: number }
const JENIS = ["RUSAK", "USANG"] as const;

/** Lapisan yang punya saldo rusak/usang pada akhir hari p_t. */
const saldoPada = (p_t: string) =>
  ambilSemua<Lapisan>((a, b) =>
    getSupabaseAdmin().rpc("buku_lapisan", { p_t }).or("rusak.gt.0,usang.gt.0").order("stok_id").range(a, b),
  );

interface BarisHapus {
  jenis: "RUSAK" | "USANG"; jumlah: number; tanggal: string; nomor: string;
  stok_masuk: { harga: number; barang: { nama: string; satuan: string } };
}

/** Riwayat per dokumen (nomor + tanggal), yang terakhir dicatat paling atas. */
async function riwayat() {
  try {
    const baris = await ambilSemua<BarisHapus>((a, b) =>
      getSupabaseAdmin()
        .from("stok_hapus")
        .select("jenis, jumlah, tanggal, nomor, stok_masuk(harga, barang(nama, satuan))")
        .order("dibuat_at", { ascending: false })
        .order("hapus_id")
        .range(a, b),
    );
    const dokumen = new Map<string, { nomor: string; tanggal: string; nilai: number; baris: { jenis: string; jumlah: number; harga: number; nama: string; satuan: string }[] }>();
    for (const { nomor, tanggal, jenis, jumlah, stok_masuk: m } of baris) {
      const k = JSON.stringify([tanggal, nomor]);
      const d = dokumen.get(k) ?? { nomor, tanggal, nilai: 0, baris: [] };
      d.nilai += jumlah * m.harga;
      d.baris.push({ jenis, jumlah, harga: m.harga, nama: m.barang.nama, satuan: m.barang.satuan });
      dokumen.set(k, d);
    }
    for (const d of dokumen.values()) d.baris.sort((a, b) => a.nama.localeCompare(b.nama, "id"));
    return NextResponse.json({ dokumen: [...dokumen.values()] });
  } catch (e) {
    console.error("[persediaan/hapus-rusak] riwayat", e);
    return galat("Gagal memuat riwayat penghapusan. Coba lagi.", 500);
  }
}

/** GET ?tanggal= -> {items} yang bisa dihapus per tanggal itu. GET ?riwayat=1 -> {dokumen}. */
export async function GET(req: Request) {
  const akses = await wajibPengelola();
  if (akses instanceof NextResponse) return akses;
  const cari = new URL(req.url).searchParams;
  if (cari.has("riwayat")) return riwayat();
  const tanggal = cari.get("tanggal");
  if (!tanggalSah(tanggal)) return galat("Isi tanggal yang benar, paling lambat hari ini.", 400);
  try {
    const sb = getSupabaseAdmin();
    const [pada, kini] = await Promise.all([saldoPada(tanggal), saldoPada("infinity")]);
    const sekarang = new Map(kini.map((x) => [x.stok_id, x]));
    const barang = new Map<string, { nama: string; satuan: string }>();
    for (const ids of potong([...new Set(pada.map((x) => x.barang_id))], 100)) {
      const { data, error } = await sb.from("barang").select("barang_id, nama, satuan").in("barang_id", ids);
      if (error) throw new Error(error.message);
      for (const x of data) barang.set(x.barang_id, x);
    }
    const masuk = new Map<string, string>();
    for (const ids of potong(pada.map((x) => x.stok_id), 100)) {
      const { data, error } = await sb.from("stok_masuk").select("stok_id, tanggal").in("stok_id", ids);
      if (error) throw new Error(error.message);
      for (const x of data) masuk.set(x.stok_id, x.tanggal);
    }
    const items = pada.flatMap((x) =>
      JENIS.flatMap((jenis) => {
        const k = jenis === "RUSAK" ? "rusak" : "usang";
        // Yang sudah dihapus sesudah tanggal itu tidak boleh dihapus dua kali.
        const jumlah = Math.min(x[k], sekarang.get(x.stok_id)?.[k] ?? 0);
        const b = barang.get(x.barang_id);
        return jumlah > 0 && b
          ? [{ stok_id: x.stok_id, jenis, jumlah, nama: b.nama, satuan: b.satuan, harga: x.harga, tanggal_masuk: masuk.get(x.stok_id) ?? "" }]
          : [];
      }),
    );
    items.sort((a, b) => a.nama.localeCompare(b.nama, "id") || a.tanggal_masuk.localeCompare(b.tanggal_masuk));
    return NextResponse.json({ items });
  } catch (e) {
    console.error("[persediaan/hapus-rusak] baca", e);
    return galat("Gagal memuat barang rusak/usang. Coba lagi.", 500);
  }
}

/** POST {items:[{stok_id,jenis,jumlah}],tanggal,nomor} -> {ok:true} (rpc hapus_rusak, satu transaksi). */
export async function POST(req: Request) {
  const akses = await wajibPengelola();
  if (akses instanceof NextResponse) return akses;
  const b = ((await req.json().catch(() => null)) ?? {}) as Record<string, unknown>;
  const nomor = typeof b.nomor === "string" ? b.nomor.trim().slice(0, 100) : "";
  const items = (Array.isArray(b.items) ? b.items : []) as { stok_id?: unknown; jenis?: unknown; jumlah?: unknown }[];
  if (!tanggalSah(b.tanggal)) return galat("Isi tanggal penghapusan yang benar, paling lambat hari ini.", 400);
  if (!nomor) return galat("Isi nomor dokumen penghapusan.", 400);
  if (items.length === 0 || items.length > 500) return galat("Isi jumlah pada 1 sampai 500 baris.", 400);
  const sah = items.every(
    (x) => typeof x?.stok_id === "string" && RE_UUID.test(x.stok_id) && (x.jenis === "RUSAK" || x.jenis === "USANG") && bulat(x.jumlah, 1, 1_000_000),
  );
  if (!sah) return galat("Jumlah harus angka bulat minimal 1. Periksa isian.", 400);
  const bersih = items.map(({ stok_id, jenis, jumlah }) => ({ stok_id, jenis, jumlah }));

  const { error } = await getSupabaseAdmin().rpc("hapus_rusak", { p_items: bersih, p_tanggal: b.tanggal, p_nomor: nomor, p_oleh: akses.userId });
  if (error) {
    if (error.message.includes("TERKUNCI_OPNAME")) return galat("Tanggal ini sudah dikunci opname. Isi tanggal sesudah tanggal opname.", 400);
    if (error.message.includes("STOK_KURANG")) return galat("Saldo rusak/usang sudah berubah. Muat ulang, lalu isi lagi.", 409);
    console.error("[persediaan/hapus-rusak] simpan", error);
    return galat("Gagal menghapus. Muat ulang dan periksa daftar dulu, lalu coba lagi.", 500);
  }
  catatAudit(req, {
    userId: akses.userId,
    aksi: "PERSEDIAAN_HAPUS_RUSAK",
    entitas: "stok_hapus",
    ringkasan: `Penghapusan ${nomor}: ${bersih.length} baris rusak/usang`,
    metadata: { nomor, tanggal: b.tanggal, items: bersih },
  });
  return NextResponse.json({ ok: true });
}
