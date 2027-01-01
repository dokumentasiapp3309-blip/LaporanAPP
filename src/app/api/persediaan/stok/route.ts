import { NextResponse } from "next/server";
import { catatAudit } from "@/lib/audit";
import { galat } from "@/lib/persediaan/permintaan";
import { wajibPengelola } from "@/lib/persediaan/serah";
import { getSupabaseAdmin } from "@/lib/supabase";
import { ambilSemua, potong } from "@/lib/supabase-util";
import { RE_UUID } from "@/lib/validators";

type Db = ReturnType<typeof getSupabaseAdmin>;
type Barang = { barang_id: string; nama: string; satuan: string; kelompok: string; kode: string | null; aktif: boolean; stok_minimum: number | null };
const KOLOM = "barang_id, nama, satuan, kelompok, kode, aktif, stok_minimum";

const semuaBarang = (sb: Db) =>
  ambilSemua<Barang>((a, b) => sb.from("barang").select(KOLOM).order("nama").order("barang_id").range(a, b));

/** true bila barang sudah pernah dipakai, sehingga satuan dan kelompoknya tidak boleh diubah. */
async function adaTransaksi(sb: Db, id: string) {
  const hasil = await Promise.all(
    ["stok_masuk", "permintaan_item", "opname_item"].map((t) => sb.from(t).select("barang_id", { count: "exact", head: true }).eq("barang_id", id)),
  );
  return hasil.some((h) => {
    if (h.error) throw new Error(h.error.message);
    return (h.count ?? 0) > 0;
  });
}

const rapi = (v: unknown) => (typeof v === "string" ? v.trim().replace(/\s+/g, " ") : "");

/** Isian barang yang sudah dirapikan, atau pesan kesalahan. */
function isian(b: Record<string, unknown>) {
  const nama = rapi(b.nama);
  const satuan = rapi(b.satuan);
  const kode = rapi(b.kode) || null;
  const kelompok = b.kelompok;
  if (!nama || nama.length > 150) return "Isi nama barang, paling panjang 150 huruf.";
  if (!satuan || satuan.length > 30) return "Isi satuan, paling panjang 30 huruf.";
  if (kelompok !== "REGULER" && kelompok !== "SISA_KEGIATAN") return "Pilih kelompok barang.";
  if (kode && kode.length > 50) return "Kode barang paling panjang 50 karakter.";
  return { nama, satuan, kelompok: kelompok as string, kode };
}

/** Nama + satuan + kelompok yang sama, tanpa membedakan huruf besar. */
const kunci = (x: { nama: string; satuan: string; kelompok: string }) => `${rapi(x.nama)}|${rapi(x.satuan)}|${x.kelompok}`.toLowerCase();

const KEMBAR = "Barang dengan nama, satuan, dan kelompok itu sudah ada.";

async function bacaBody(req: Request) {
  const b: unknown = await req.json().catch(() => null);
  return b && typeof b === "object" ? (b as Record<string, unknown>) : null;
}
const idSah = (v: unknown): v is string => typeof v === "string" && RE_UUID.test(v);
const TAK_TERBACA = "Data tidak terbaca. Muat ulang halaman lalu coba lagi.";
const TAK_ADA = "Barang tidak ditemukan. Muat ulang halaman.";

/** Barang baru. Bila kembarannya nonaktif, yang lama diaktifkan lagi. */
export async function POST(req: Request) {
  const akses = await wajibPengelola();
  if (akses instanceof NextResponse) return akses;
  const body = await bacaBody(req);
  if (!body) return galat(TAK_TERBACA, 400);
  const x = isian(body);
  if (typeof x === "string") return galat(x, 400);
  try {
    const sb = getSupabaseAdmin();
    const lama = (await semuaBarang(sb)).find((b) => kunci(b) === kunci(x));
    if (lama?.aktif) return galat(KEMBAR, 409);
    const hasil = lama
      ? await sb.from("barang").update({ aktif: true, ...(x.kode ? { kode: x.kode } : {}) }).eq("barang_id", lama.barang_id).select(KOLOM).single()
      : await sb.from("barang").insert(x).select(KOLOM).single();
    if (hasil.error?.code === "23505") return galat(KEMBAR, 409);
    if (hasil.error) throw new Error(hasil.error.message);
    const b = hasil.data as Barang;
    catatAudit(req, { userId: akses.userId, aksi: lama ? "PERSEDIAAN_BARANG_AKTIF" : "PERSEDIAAN_BARANG_TAMBAH", entitas: "barang", entitasId: b.barang_id, ringkasan: `${lama ? "Aktifkan lagi" : "Tambah"} barang ${b.nama} (${b.satuan})`, metadata: b });
    return NextResponse.json({ barang: b, diaktifkan: !!lama });
  } catch (e) {
    console.error("[persediaan/stok] tambah barang", e);
    return galat("Gagal menambah barang. Coba lagi.", 500);
  }
}

/** Ubah barang, { barang_id, aktif: true } untuk mengaktifkan lagi, atau { barang_id, stok_minimum: angka | null }. */
export async function PATCH(req: Request) {
  const akses = await wajibPengelola();
  if (akses instanceof NextResponse) return akses;
  const body = await bacaBody(req);
  if (!body) return galat(TAK_TERBACA, 400);
  const id = body.barang_id;
  if (!idSah(id)) return galat(TAK_ADA, 400);
  const aktifkan = body.aktif === true;
  const aturMinimum = "stok_minimum" in body;
  const min = body.stok_minimum;
  if (aturMinimum && min !== null && !(typeof min === "number" && Number.isInteger(min) && min >= 0 && min <= 1_000_000))
    return galat("Stok minimum harus angka bulat 0 sampai 1.000.000, atau dikosongkan.", 400);
  const x = aktifkan || aturMinimum ? null : isian(body);
  if (typeof x === "string") return galat(x, 400);
  try {
    const sb = getSupabaseAdmin();
    const semua = await semuaBarang(sb);
    const lama = semua.find((b) => b.barang_id === id);
    if (!lama) return galat(TAK_ADA, 404);
    if (aturMinimum) {
      const { error } = await sb.from("barang").update({ stok_minimum: min }).eq("barang_id", id);
      if (error) throw new Error(error.message);
      catatAudit(req, { userId: akses.userId, aksi: "PERSEDIAAN_BARANG_UBAH", entitas: "barang", entitasId: id, ringkasan: `Stok minimum ${lama.nama} (${lama.satuan}): ${min ?? "dikosongkan"}`, metadata: { lama: lama.stok_minimum, baru: min } });
      return NextResponse.json({ ok: true });
    }
    if (x) {
      if (semua.some((b) => b.barang_id !== id && kunci(b) === kunci(x))) return galat(KEMBAR, 409);
      if ((x.satuan !== lama.satuan || x.kelompok !== lama.kelompok) && (await adaTransaksi(sb, id)))
        return galat("Satuan dan kelompok tidak bisa diubah karena barang sudah punya transaksi.", 409);
    }
    const { data, error } = await sb.from("barang").update(x ?? { aktif: true }).eq("barang_id", id).select(KOLOM).single();
    if (error?.code === "23505") return galat(KEMBAR, 409);
    if (error) throw new Error(error.message);
    catatAudit(req, { userId: akses.userId, aksi: x ? "PERSEDIAAN_BARANG_UBAH" : "PERSEDIAAN_BARANG_AKTIF", entitas: "barang", entitasId: id, ringkasan: x ? `Ubah barang ${lama.nama} (${lama.satuan})` : `Aktifkan lagi barang ${lama.nama} (${lama.satuan})`, metadata: { lama, baru: data } });
    return NextResponse.json({ barang: data });
  } catch (e) {
    console.error("[persediaan/stok] ubah barang", e);
    return galat("Gagal menyimpan barang. Coba lagi.", 500);
  }
}

/** Nonaktifkan: hanya bila siap pakai, rusak, dan usang 0 serta tidak sedang diajukan. */
export async function DELETE(req: Request) {
  const akses = await wajibPengelola();
  if (akses instanceof NextResponse) return akses;
  const id = (await bacaBody(req))?.barang_id;
  if (!idSah(id)) return galat(TAK_ADA, 400);
  try {
    const sb = getSupabaseAdmin();
    const [lapisan, menunggu] = await Promise.all([
      ambilSemua<{ siap: number; rusak: number; usang: number }>((a, b) =>
        sb.rpc("buku_lapisan", { p_t: "infinity" }).eq("barang_id", id).order("stok_id").range(a, b),
      ),
      sb.from("permintaan_item").select("item_id, permintaan!inner(status)", { count: "exact", head: true })
        .eq("barang_id", id).eq("permintaan.status", "DIAJUKAN"),
    ]);
    if (menunggu.error) throw new Error(menunggu.error.message);
    const total = (k: "siap" | "rusak" | "usang") => lapisan.reduce((n, l) => n + l[k], 0);
    const [siap, rusak, usang] = [total("siap"), total("rusak"), total("usang")];
    if (siap || rusak || usang)
      return galat(`Belum bisa dinonaktifkan. Masih ada siap pakai ${siap}, rusak ${rusak}, usang ${usang}.`, 409);
    if (menunggu.count) return galat("Belum bisa dinonaktifkan. Barang ada di pengajuan yang menunggu.", 409);
    const { data, error } = await sb.from("barang").update({ aktif: false }).eq("barang_id", id).eq("aktif", true).select("nama, satuan");
    if (error) throw new Error(error.message);
    if (!data?.length) return galat("Barang sudah nonaktif. Muat ulang halaman.", 404);
    catatAudit(req, { userId: akses.userId, aksi: "PERSEDIAAN_BARANG_NONAKTIF", entitas: "barang", entitasId: id, ringkasan: `Nonaktifkan barang ${data[0].nama} (${data[0].satuan})` });
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("[persediaan/stok] nonaktif", e);
    return galat("Gagal menonaktifkan barang. Coba lagi.", 500);
  }
}

/** GET -> daftar barang + stok (?semua=1: termasuk nonaktif tanpa stok, untuk kartu stok). GET ?barang_id= -> lapisan harga dan catatan rusak barang itu. */
export async function GET(req: Request) {
  const akses = await wajibPengelola();
  if (akses instanceof NextResponse) return akses;
  const q = new URL(req.url).searchParams;
  const barangId = q.get("barang_id");
  const semua = q.get("semua") === "1";
  if (barangId !== null && !RE_UUID.test(barangId)) return galat("Barang tidak dikenali. Muat ulang halaman.", 400);
  try {
    const sb = getSupabaseAdmin();
    if (barangId) {
      const lapisan = await ambilSemua<{ stok_id: string }>((a, b) =>
        sb.from("stok_masuk").select("stok_id, tanggal, harga, jumlah, sisa, keterangan").eq("barang_id", barangId)
          .order("tanggal").order("urutan").order("stok_id").range(a, b),
      );
      const rusak: unknown[] = [];
      for (const ids of potong(lapisan.map((x) => x.stok_id), 100)) {
        rusak.push(...(await ambilSemua<unknown>((a, b) =>
          sb.from("stok_rusak").select("rusak_id, stok_id, jenis, jumlah, tanggal, keterangan, dibatalkan_at").in("stok_id", ids)
            .order("tanggal").order("rusak_id").range(a, b),
        )));
      }
      const terkunci = lapisan.length > 0 || (await adaTransaksi(sb, barangId));
      return NextResponse.json({ lapisan, rusak, terkunci });
    }
    const [barang, stok] = await Promise.all([
      semuaBarang(sb),
      ambilSemua<{ barang_id: string; sisa: number }>((a, b) => sb.from("stok_masuk").select("barang_id, sisa").gt("sisa", 0).order("stok_id").range(a, b)),
    ]);
    const jumlah: Record<string, number> = {};
    for (const s of stok) jumlah[s.barang_id] = (jumlah[s.barang_id] ?? 0) + s.sisa;
    // Barang nonaktif tetap tampil bila stoknya kembali (mis. penyerahan dibatalkan).
    return NextResponse.json({ barang: barang.filter((x) => semua || x.aktif || jumlah[x.barang_id]).map((x) => ({ ...x, stok: jumlah[x.barang_id] ?? 0 })) });
  } catch (e) {
    console.error("[persediaan/stok] baca", e);
    return galat("Gagal memuat stok. Coba lagi.", 500);
  }
}
