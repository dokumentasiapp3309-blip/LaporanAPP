import { NextRequest, NextResponse } from "next/server";
import { getKegiatanHak, requireSession } from "@/lib/auth";
import { getSupabaseAdmin } from "@/lib/supabase";
import { tautanBerkas, tautanDariUrlDrive } from "@/lib/berkas";
import { ambilSemua, idPengguna, potong } from "@/lib/supabase-util";
import { RE_UUID } from "@/lib/validators";

/**
 * 16.5 — Galeri foto lapangan (pengelola & Viewer): foto sampel + dokumentasi umum (21.4).
 * GET ?page=&jenis=sampel|umum&kategori=&pengawas=&petugas= -> {items, total, page, pageSize, pengawas[], petugas[], kategori[]}
 * pengawas/petugas = user_id atau "tanpa". Terbaru di atas, 10 per halaman.
 * GET ?semua=1 -> {items} seluruh foto (nama folder untuk unduhan ZIP, 16.6); saringan diabaikan.
 */

type Ctx = { params: Promise<{ id: string }> };
const PERAN_PENGELOLA = ["Admin", "Ketua Tim", "Pembuat", "Operator"];
const UKURAN_HALAMAN = 10;
const galat = (error: string, status: number) => NextResponse.json({ ok: false, error }, { status });

interface Sampel {
  sampel_id: string;
  tugas_id: string | null;
  nama_responden: string;
  nks: string | null;
  no_urut_ruta: string | null;
  id_sub_sls: string | null;
}
interface Tugas {
  tugas_id: string;
  user_id: string;
  pengawas_id: string | null;
}
interface Foto {
  foto_id: string;
  sampel_id: string;
  drive_url: string | null;
  uploaded_at: string | null;
}

interface Umum {
  dok_umum_id: string;
  user_id: string;
  kategori_id: string;
  keterangan: string;
  drive_file_id: string;
  created_at: string;
  kategori_dokumentasi: { nama: string } | null;
}

const urlFoto = (kegiatanId: string, f: Foto) => `/api/kegiatan/${kegiatanId}/sampel/foto?sampel_id=${f.sampel_id}&lihat=${f.foto_id}`;

/** Jalankan per potongan secara paralel, paling banyak 6 permintaan bersamaan. */
async function paralel<T, R>(daftar: T[], jalan: (x: T) => PromiseLike<R>): Promise<R[]> {
  const hasil: R[] = [];
  for (const kelompok of potong(daftar, 6)) hasil.push(...(await Promise.all(kelompok.map(jalan))));
  return hasil;
}

export async function GET(req: NextRequest, ctx: Ctx) {
  let userId: string | null;
  try {
    userId = idPengguna(await requireSession());
  } catch (e) {
    if (e instanceof Error && e.message === "MUST_CHANGE_PASSWORD") return galat("Anda harus mengganti password terlebih dahulu.", 403);
    return galat("Sesi berakhir. Silakan login ulang.", 401);
  }
  if (!userId) return galat("Sesi tidak valid.", 401);
  const { id } = await ctx.params;
  if (!RE_UUID.test(id)) return galat("Kegiatan tidak ditemukan.", 404);

  try {
    const k = await getKegiatanHak(userId, id);
    if (!k || !(k.isAdmin || k.isViewer || k.hak.peranSaya.some((p) => PERAN_PENGELOLA.includes(p)))) {
      return galat("Kegiatan tidak ditemukan.", 404);
    }
    if (k.kegiatan.tipe_kegiatan !== "LAPANGAN") return galat("Galeri hanya untuk kegiatan Lapangan.", 409);

    const sb = getSupabaseAdmin();
    const [sampel, tugas, umum] = await Promise.all([
      ambilSemua<Sampel>((a, b) =>
        sb.from("sampel_lapangan").select("sampel_id, tugas_id, nama_responden, nks, no_urut_ruta, id_sub_sls").eq("kegiatan_id", id).order("sampel_id").range(a, b),
      ),
      ambilSemua<Tugas>((a, b) => sb.from("penugasan_petugas").select("tugas_id, user_id, pengawas_id").eq("kegiatan_id", id).order("tugas_id").range(a, b)),
      ambilSemua<Umum>(
        (a, b) =>
          sb
            .from("dokumentasi_umum")
            .select("dok_umum_id, user_id, kategori_id, keterangan, drive_file_id, created_at, kategori_dokumentasi(nama)")
            .eq("kegiatan_id", id)
            .order("dok_umum_id")
            .range(a, b) as unknown as PromiseLike<{ data: Umum[] | null; error: { message: string } | null }>,
      ),
    ]);
    const petaSampel = new Map(sampel.map((s) => [s.sampel_id, s]));
    const petaTugas = new Map(tugas.map((t) => [t.tugas_id, t]));

    const foto: Foto[] = [];
    // Maks 5 foto per sampel: 100 sampel -> <= 500 baris per potongan.
    for (const { data, error } of await paralel(potong([...petaSampel.keys()], 100), (bagian) =>
      sb.from("sampel_foto").select("foto_id, sampel_id, drive_url, uploaded_at").in("sampel_id", bagian),
    )) {
      if (error) throw new Error(error.message);
      foto.push(...((data ?? []) as Foto[]));
    }

    const lengkap = foto.map((f) => {
      const s = petaSampel.get(f.sampel_id)!;
      const t = s.tugas_id ? petaTugas.get(s.tugas_id) : undefined;
      return { f, s, petugas: t?.user_id ?? "tanpa", pengawas: t?.pengawas_id ?? "tanpa" };
    });

    // Dokumentasi umum: pengawas = dirinya bila ia pengawas di kegiatan ini, selain itu pengawas penugasannya.
    const paraPengawas = new Set(tugas.map((t) => t.pengawas_id).filter(Boolean));
    const pengawasDari = new Map(tugas.filter((t) => t.pengawas_id).map((t) => [t.user_id, t.pengawas_id as string]));
    const lengkapUmum = umum.map((u) => ({
      u,
      petugas: u.user_id,
      pengawas: paraPengawas.has(u.user_id) ? u.user_id : pengawasDari.get(u.user_id) ?? "tanpa",
    }));

    const nama = new Map<string, string>();
    const userIds = Array.from(new Set([...lengkap, ...lengkapUmum].flatMap((x) => [x.petugas, x.pengawas]).filter((x) => x !== "tanpa")));
    for (const { data, error } of await paralel(potong(userIds, 100), (bagian) => sb.from("users").select("user_id, nama_lengkap").in("user_id", bagian))) {
      if (error) throw new Error(error.message);
      for (const u of (data ?? []) as { user_id: string; nama_lengkap: string }[]) nama.set(u.user_id, u.nama_lengkap);
    }
    const pilihan = (ids: string[], tanpa: string) =>
      Array.from(new Set(ids))
        .map((x) => ({ id: x, nama: x === "tanpa" ? tanpa : nama.get(x) ?? "" }))
        .sort((a, b) => Number(a.id === "tanpa") - Number(b.id === "tanpa") || a.nama.localeCompare(b.nama, "id"));

    if (req.nextUrl.searchParams.has("semua")) {
      const sls = new Map<string, string>();
      const slsIds = Array.from(new Set(lengkap.map((x) => x.s.id_sub_sls).filter((x): x is string => !!x)));
      for (const { data, error } of await paralel(potong(slsIds, 100), (bagian) => sb.from("master_sub_sls").select("id_sub_sls, nama_sls").in("id_sub_sls", bagian))) {
        if (error) throw new Error(error.message);
        for (const x of (data ?? []) as { id_sub_sls: string; nama_sls: string | null }[]) sls.set(x.id_sub_sls, x.nama_sls ?? "");
      }
      const itemUmum = lengkapUmum.map((x) => ({
        url: `/api/kegiatan/${id}/dokumentasi-umum?lihat=${x.u.dok_umum_id}`,
        umum: { kategori: x.u.kategori_dokumentasi?.nama ?? "Lainnya", keterangan: x.u.keterangan },
        sampel_id: "",
        pengawas: "",
        petugas: nama.get(x.petugas) ?? "",
        sls: "",
        nks: null,
        ruta: null,
        uploaded_at: x.u.created_at,
      }));
      const itemSampel = lengkap.map((x) => {
          const sid = x.s.id_sub_sls;
          return {
            url: urlFoto(id, x.f),
            sampel_id: x.f.sampel_id,
            pengawas: x.pengawas === "tanpa" ? "Tanpa pengawas" : nama.get(x.pengawas) ?? "",
            petugas: x.petugas === "tanpa" ? "Tanpa pemilik" : nama.get(x.petugas) ?? "",
            // Kode 16 digit penuh bagian desa+SLS agar SLS bernomor sama di desa lain tidak tercampur.
            sls: sid ? `SLS ${sid.slice(10, 14)}-${sid.slice(14)} ${sls.get(sid) ?? ""} (${sid})` : "Tanpa Sub SLS",
            nks: x.s.nks,
            ruta: x.s.no_urut_ruta,
            uploaded_at: x.f.uploaded_at,
          };
      });
      return NextResponse.json({ items: [...itemSampel, ...itemUmum] });
    }

    const sp = req.nextUrl.searchParams;
    const jenis = sp.get("jenis");
    const fKategori = jenis === "umum" ? sp.get("kategori") : null;
    const fPengawas = sp.get("pengawas");
    const fPetugas = sp.get("petugas");
    const gabungan = [
      ...(jenis === "umum" ? [] : lengkap.map((x) => ({ ...x, u: null, kunci: x.f.foto_id, waktu: String(x.f.uploaded_at ?? "") }))),
      ...(jenis === "sampel" ? [] : lengkapUmum.map((x) => ({ ...x, f: null, s: null, kunci: x.u.dok_umum_id, waktu: x.u.created_at }))),
    ].filter((x) => !fKategori || x.u?.kategori_id === fKategori);
    const dalamPengawas = gabungan.filter((x) => !fPengawas || x.pengawas === fPengawas);
    const cocok = dalamPengawas
      .filter((x) => !fPetugas || x.petugas === fPetugas)
      .sort((a, b) => b.waktu.localeCompare(a.waktu) || a.kunci.localeCompare(b.kunci));

    const totalHalaman = Math.max(1, Math.ceil(cocok.length / UKURAN_HALAMAN));
    const page = Math.min(totalHalaman, Math.max(1, Math.floor(Number(sp.get("page")) || 1)));
    const namaPetugas = (x: string) => (x === "tanpa" ? "Tanpa pemilik" : nama.get(x) ?? "");

    return NextResponse.json({
      items: cocok.slice((page - 1) * UKURAN_HALAMAN, page * UKURAN_HALAMAN).map((x) =>
        x.u
          ? {
              foto_id: x.kunci,
              drive_url: tautanBerkas(userId!, x.u.drive_file_id),
              thumb_url: `/api/kegiatan/${id}/dokumentasi-umum?lihat=${x.kunci}&ukuran=kecil`,
              uploaded_at: x.u.created_at,
              kategori: x.u.kategori_dokumentasi?.nama ?? "",
              keterangan: x.u.keterangan,
              petugas: namaPetugas(x.petugas),
            }
          : {
              foto_id: x.kunci,
              drive_url: tautanDariUrlDrive(userId!, x.f!.drive_url),
              thumb_url: `${urlFoto(id, x.f!)}&ukuran=kecil`,
              uploaded_at: x.f!.uploaded_at,
              responden: x.s!.nama_responden,
              nks: x.s!.nks,
              ruta: x.s!.no_urut_ruta,
              petugas: namaPetugas(x.petugas),
            },
      ),
      total: cocok.length,
      page,
      pageSize: UKURAN_HALAMAN,
      pengawas: pilihan(gabungan.map((x) => x.pengawas), "Tanpa pengawas"),
      petugas: pilihan(dalamPengawas.map((x) => x.petugas), "Tanpa pemilik"),
      kategori: Array.from(new Map(umum.map((u) => [u.kategori_id, u.kategori_dokumentasi?.nama ?? ""])))
        .map(([kid, n]) => ({ id: kid, nama: n }))
        .sort((a, b) => a.nama.localeCompare(b.nama, "id")),
    });
  } catch (e) {
    console.error("[galeri GET]", e);
    return galat("Gagal memuat galeri.", 500);
  }
}
