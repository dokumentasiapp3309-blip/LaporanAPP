import { connection, NextResponse } from "next/server";
import * as XLSX from "xlsx";
import { requireAdmin } from "@/lib/auth";
import { getSupabaseAdmin } from "@/lib/supabase";
import { RE_UUID, cleanSearchTerm } from "@/lib/validators";
import { DAFTAR_AKSI, MAKS_EKSPOR } from "@/lib/audit-aksi";
import { galatAudit } from "@/lib/audit-akses";
import { catatAudit } from "@/lib/audit";

/**
 * C2 (18.4). Khusus Admin.
 * GET ?dari=&sampai=(YYYY-MM-DD, WIB)&pelaku=&kegiatan_id=&aksi=&page=
 *   -> { items[], total, page, pageSize, kegiatan[] }
 * GET ...&format=csv|xlsx -> unduhan (maks MAKS_EKSPOR baris).
 */
const PER_HALAMAN = 50;
const MAKS_SEL = 32767; // batas karakter satu sel Excel
const TANDA_POTONG = " …(terpotong, lihat CSV)";
const potongSel = (v: string) => (v.length > MAKS_SEL ? v.slice(0, MAKS_SEL - TANDA_POTONG.length) + TANDA_POTONG : v);
const KOLOM = "audit_id, created_at, nama_user, aksi, entitas, entitas_id, kegiatan_id, ringkasan, metadata";

type Baris = {
  audit_id: string; created_at: string; nama_user: string; aksi: string; entitas: string;
  entitas_id: string | null; kegiatan_id: string | null; ringkasan: string; metadata: unknown;
};

const tanggalSah = (t: string) => /^\d{4}-\d{2}-\d{2}$/.test(t) && !Number.isNaN(Date.parse(t));

function susun(sp: URLSearchParams) {
  let q = getSupabaseAdmin().from("audit_log").select(KOLOM, { count: "exact" })
    .order("created_at", { ascending: false }).order("audit_id");
  const dari = sp.get("dari") ?? "";
  const sampai = sp.get("sampai") ?? "";
  if (tanggalSah(dari)) q = q.gte("created_at", `${dari}T00:00:00+07:00`);
  if (tanggalSah(sampai)) q = q.lte("created_at", `${sampai}T23:59:59.999+07:00`);
  const pelaku = cleanSearchTerm(sp.get("pelaku") ?? "");
  if (pelaku) q = q.ilike("nama_user", `%${pelaku}%`);
  const keg = sp.get("kegiatan_id") ?? "";
  if (RE_UUID.test(keg)) q = q.eq("kegiatan_id", keg);
  const aksi = sp.get("aksi") ?? "";
  if ((DAFTAR_AKSI as readonly string[]).includes(aksi)) q = q.eq("aksi", aksi);
  return q;
}

async function namaKegiatan(): Promise<{ kegiatan_id: string; nama_kegiatan: string }[]> {
  const { data, error } = await getSupabaseAdmin().from("kegiatan").select("kegiatan_id, nama_kegiatan")
    .order("created_at", { ascending: false }).limit(1000);
  if (error) throw new Error(error.message);
  return data ?? [];
}

/** Cegah isian dibaca sebagai rumus oleh Excel. */
const aman = (v: string) => (/^[=+\-@\t\r]/.test(v) ? `'${v}` : v);

export async function GET(req: Request) {
  await connection(); // di luar try: penghentian prerender saat build tidak ikut dicatat sebagai galat
  try {
    const admin = await requireAdmin();
    const sp = new URL(req.url).searchParams;
    const format = sp.get("format");
    const kegiatan = await namaKegiatan();
    const nama = new Map(kegiatan.map((k) => [k.kegiatan_id, k.nama_kegiatan]));

    if (format !== "csv" && format !== "xlsx") {
      const page = Math.max(1, Math.floor(Number(sp.get("page"))) || 1);
      const { data, error, count } = await susun(sp).range((page - 1) * PER_HALAMAN, page * PER_HALAMAN - 1);
      if (error) throw new Error(error.message);
      const items = ((data ?? []) as Baris[]).map((b) => ({ ...b, nama_kegiatan: (b.kegiatan_id && nama.get(b.kegiatan_id)) || "" }));
      return NextResponse.json({ items, total: count ?? 0, page, pageSize: PER_HALAMAN, kegiatan });
    }

    const semua: Baris[] = [];
    for (let dari = 0; dari < MAKS_EKSPOR; dari += 1000) {
      const { data, error, count } = await susun(sp).range(dari, dari + 999);
      if (error) throw new Error(error.message);
      if ((count ?? 0) > MAKS_EKSPOR) {
        return NextResponse.json({ error: `Ada ${count} baris, maksimal ${MAKS_EKSPOR} sekali unduh. Persempit rentang tanggal.` }, { status: 422 });
      }
      semua.push(...((data ?? []) as Baris[]));
      if ((data?.length ?? 0) < 1000) break;
    }

    const tabel = [
      ["Waktu (WIB)", "Pelaku", "Aksi", "Ringkasan", "Kegiatan", "Entitas", "ID Entitas", "Rincian"],
      ...semua.map((b) =>
        [
          new Date(Date.parse(b.created_at) + 7 * 3600_000).toISOString().slice(0, 19).replace("T", " "),
          b.nama_user,
          b.aksi,
          b.ringkasan,
          b.kegiatan_id ? (nama.get(b.kegiatan_id) ?? b.kegiatan_id) : "",
          b.entitas,
          b.entitas_id ?? "",
          b.metadata ? JSON.stringify(b.metadata) : "",
        ].map((v) => aman(String(v))),
      ),
    ];

    let isi: BodyInit;
    if (format === "csv") {
      // BOM + titik koma: langsung rapi di Excel berlocale Indonesia.
      isi = "\uFEFF" + tabel.map((r) => r.map((v) => `"${v.replace(/"/g, '""')}"`).join(";")).join("\r\n");
    } else {
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(tabel.map((r) => r.map(potongSel))), "Log");
      isi = new Uint8Array(XLSX.write(wb, { bookType: "xlsx", type: "buffer" }) as Buffer);
    }
    const saringan = Object.fromEntries(["dari", "sampai", "pelaku", "kegiatan_id", "aksi"].map((k) => [k, sp.get(k) ?? ""]));
    catatAudit(req, { userId: admin.userId, aksi: "AUDIT_UNDUH", entitas: "audit_log", ringkasan: `Unduh log ${format.toUpperCase()}: ${semua.length} baris`, metadata: { ...saringan, jumlah: semua.length } });
    return new NextResponse(isi, {
      headers: {
        "Content-Type": format === "csv" ? "text/csv; charset=utf-8" : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="log-aktivitas.${format}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (e) {
    return galatAudit(e);
  }
}
