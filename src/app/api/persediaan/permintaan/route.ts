import { NextResponse } from "next/server";
import { galat, simpanPermintaan, wajibAkses } from "@/lib/persediaan/permintaan";
import { getSupabaseAdmin } from "@/lib/supabase";
import { ambilSemua } from "@/lib/supabase-util";
import { RE_UUID } from "@/lib/validators";

const PER_GILIRAN = 20;

/** GET ?lewati=&cari= -> pengajuan milik sendiri (DIAJUKAN semua pada giliran pertama, sisanya bertahap). GET ?opsi=1 -> pilihan Ketua Tim. */
export async function GET(req: Request) {
  const akses = await wajibAkses();
  if (akses instanceof NextResponse) return akses;
  const sb = getSupabaseAdmin();
  try {
    if (new URL(req.url).searchParams.get("opsi") === "1") {
      const tim = await ambilSemua<{ user_id: string; tim_persediaan: { nama: string } | null }>((a, b) =>
        sb.from("tim_ketua").select("user_id, tim_persediaan(nama)").order("user_id").range(a, b),
      );
      const namaTim = new Map(tim.filter((t) => RE_UUID.test(t.user_id)).map((t) => [t.user_id, t.tim_persediaan?.nama ?? ""]));
      if (namaTim.size === 0) return NextResponse.json({ ketua: [] });
      const { data, error } = await sb
        .from("users")
        .select("user_id, nama_lengkap, id_pegawai")
        .in("user_id", [...namaTim.keys()])
        .eq("is_aktif", true)
        .eq("role_global", "KETUA_TIM")
        .order("nama_lengkap");
      if (error) throw new Error(error.message);
      return NextResponse.json({
        ketua: (data ?? []).map((u) => ({ user_id: u.user_id, nama: u.nama_lengkap, nip: u.id_pegawai ?? "", tim: namaTim.get(String(u.user_id)) ?? "" })),
      });
    }

    type Baris = {
      permintaan_id: string; nomor: string; status: string; diajukan_at: string;
      tim_nama: string; ketua_nama: string; permintaan_item: { nama: string }[];
    };
    const q = new URL(req.url).searchParams;
    const lewati = Math.max(0, Math.trunc(Number(q.get("lewati"))) || 0);
    const cari = (q.get("cari") ?? "").trim().slice(0, 50).toLowerCase();
    const dasar = () =>
      sb
        .from("permintaan")
        .select("permintaan_id, nomor, status, diajukan_at, tim_nama, ketua_nama, permintaan_item(nama)")
        .eq("pemohon_id", akses.userId)
        .order("diajukan_at", { ascending: false })
        .order("permintaan_id");
    let menunggu: Baris[] = [];
    // Satu baris lebih dari PER_GILIRAN, untuk tahu apakah masih ada sisanya.
    let sisa: Baris[];
    if (cari) {
      // Nama barang ada di tabel lain, jadi pengajuan milik sendiri disaring di sini.
      const cocok = (await ambilSemua<Baris>((a, b) => dasar().range(a, b))).filter((x) =>
        [x.nomor, x.tim_nama, x.ketua_nama, ...x.permintaan_item.map((i) => i.nama)].some((t) => t?.toLowerCase().includes(cari)),
      );
      if (!lewati) menunggu = cocok.filter((x) => x.status === "DIAJUKAN");
      sisa = cocok.filter((x) => x.status !== "DIAJUKAN").slice(lewati, lewati + PER_GILIRAN + 1);
    } else {
      const [m, lain] = await Promise.all([
        lewati ? Promise.resolve([] as Baris[]) : ambilSemua<Baris>((a, b) => dasar().eq("status", "DIAJUKAN").range(a, b)),
        dasar().neq("status", "DIAJUKAN").range(lewati, lewati + PER_GILIRAN),
      ]);
      if (lain.error) throw new Error(lain.error.message);
      menunggu = m;
      sisa = (lain.data ?? []) as unknown as Baris[];
    }
    return NextResponse.json({
      items: [...menunggu, ...sisa.slice(0, PER_GILIRAN)].map(({ permintaan_item, ...x }) => ({ ...x, jumlah_barang: permintaan_item.length })),
      lanjut: sisa.length > PER_GILIRAN,
    });
  } catch (e) {
    console.error("[persediaan/permintaan]", e);
    return galat("Gagal memuat data pengajuan. Coba lagi.", 500);
  }
}

export async function POST(req: Request) {
  const akses = await wajibAkses();
  if (akses instanceof NextResponse) return akses;
  return simpanPermintaan(req, akses.userId, null);
}
