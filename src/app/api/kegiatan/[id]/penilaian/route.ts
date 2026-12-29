import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { getAkunAktif } from "@/lib/auth";
import { ambilSesi, galat } from "@/lib/perjadin-akses";
import { getSupabaseAdmin } from "@/lib/supabase";
import { daftarPetugasDinilai } from "@/lib/progres";
import {
  MAKS_SEKALI,
  TARGET_PERAN,
  cocokIndikator,
  rataRata,
  uuidValid,
  validatePenilaianInput,
  type DataPenilaian,
  type IndikatorNilai,
  type InputNilai,
  type KategoriNilai,
  type TargetNilai,
} from "@/lib/penilaian";
import { ambilSemua } from "@/lib/supabase-util";
import { catatAudit } from "@/lib/audit";

/**
 * P7.1 — GET: daftar orang yang boleh dilihat/dinilai + indikator aktif + nilai.
 * POST {dinilai_id, kategori, skor[{indikator_id, skor}], catatan_umum?}: simpan/ubah nilai milik pemanggil.
 * POST {kategori, daftar[{dinilai_id, skor[]}]}: "Nilai semua"; yang tidak berhak dikembalikan di `ditolak`.
 * Simpan lewat RPC `simpan_penilaian` (p8-26): header + rincian satu transaksi.
 */
type Params = { params: Promise<{ id: string }> };

interface Header {
  nilai_id: string;
  penilai_id: string;
  dinilai_id: string;
  peran_penilai: string;
  kategori: KategoriNilai;
  tgl_nilai: string;
  catatan_umum: string | null;
  skor_rata_rata: number | string;
}

async function konteks(uid: string, kegiatanId: string) {
  if (!uuidValid(kegiatanId)) return { res: galat(404, "Kegiatan tidak ditemukan.") };
  const sb = getSupabaseAdmin();
  // A3: keempat pembacaan tidak saling bergantung; urutan pemeriksaan galat tetap.
  const [akun, keg, peran, tugas] = await Promise.all([
    getAkunAktif(uid),
    sb.from("kegiatan").select("kegiatan_id, tipe_kegiatan, status_kegiatan, ketua_tim_id, created_by").eq("kegiatan_id", kegiatanId).maybeSingle(),
    sb.from("kegiatan_role").select("peran").eq("kegiatan_id", kegiatanId).eq("user_id", uid),
    ambilSemua<{ user_id: string; pengawas_id: string | null; status_tugas: string; kec_id: string | null }>((a, b) =>
      sb.from("penugasan_petugas").select("user_id, pengawas_id, status_tugas, kec_id").eq("kegiatan_id", kegiatanId).order("tugas_id").range(a, b),
    ),
  ]);
  if (!akun) return { res: galat(403, "Akun tidak aktif.") };
  if (keg.error) throw keg.error;
  if (!keg.data) return { res: galat(404, "Kegiatan tidak ditemukan.") };
  if (peran.error) throw peran.error;
  const daftarPeran = new Set((peran.data ?? []).map((p) => String(p.peran)));

  // Admin memantau, tetapi tidak menilai kecuali ia juga Ketua Tim/Pengawas/Supervisor di kegiatan ini.
  const ketua = keg.data.ketua_tim_id === uid || daftarPeran.has("KETUA_TIM");
  const lihatSemua = ketua || akun.isAdmin || akun.isViewer || daftarPeran.has("OPERATOR") || keg.data.created_by === uid;
  const binaan = new Set(tugas.filter((t) => t.pengawas_id === uid).map((t) => t.user_id));
  const supervisi = tugas.some((t) => t.user_id === uid && t.status_tugas === "SUPERVISI");

  if (!lihatSemua && binaan.size === 0 && !supervisi) return { res: galat(403, "Anda tidak punya akses penilaian di kegiatan ini.") };
  if (keg.data.tipe_kegiatan !== "LAPANGAN") return { res: galat(404, "Penilaian hanya untuk kegiatan Lapangan.") };

  const arsip = keg.data.status_kegiatan === "ARSIP";
  const bisaTulis = !arsip && !akun.isViewer;
  // PN.2: ASN tidak dinilai (nilai lama tetap tersimpan).
  const asn = new Set<string>();
  const idOrang = [...new Set(tugas.flatMap((t) => [t.user_id, t.pengawas_id]).filter((x): x is string => !!x))];
  for (let i = 0; i < idOrang.length; i += 100) {
    const { data, error } = await sb.from("users").select("user_id").eq("status_pegawai", "ASN").in("user_id", idOrang.slice(i, i + 100));
    if (error) throw error;
    for (const u of data ?? []) asn.add(String(u.user_id));
  }
  const petugas = daftarPetugasDinilai(tugas.map((t) => ({ ...t, asn: asn.has(t.user_id) })));
  const pengawas = [...new Set(tugas.map((t) => t.pengawas_id).filter((x): x is string => !!x && !asn.has(x)))];

  // Kunci "KATEGORI:user_id" -> boleh menulis.
  const sasaran = new Map<string, { dinilai_id: string; kategori: KategoriNilai; boleh: boolean; cari: boolean; peran: "PENGAWAS" | "SUPERVISI" | "KETUA_TIM" }>();
  const tambah = (kategori: KategoriNilai, id: string, langsung: boolean, lewatSupervisi: boolean) => {
    if (id === uid) return;
    sasaran.set(`${kategori}:${id}`, {
      dinilai_id: id,
      kategori,
      boleh: bisaTulis && (langsung || lewatSupervisi || ketua),
      cari: lewatSupervisi && !langsung,
      peran: langsung ? "PENGAWAS" : lewatSupervisi && !ketua ? "SUPERVISI" : "KETUA_TIM",
    });
  };
  for (const id of petugas) if (lihatSemua || supervisi || binaan.has(id)) tambah("PENILAIAN", id, binaan.has(id), supervisi);
  for (const id of pengawas) if (lihatSemua || supervisi) tambah("SUPERVISI", id, false, supervisi);

  const peranKetua = await sb.from("kegiatan_role").select("user_id").eq("kegiatan_id", kegiatanId).eq("peran", "KETUA_TIM");
  if (peranKetua.error) throw peranKetua.error;
  const idKetua = new Set((peranKetua.data ?? []).map((p) => String(p.user_id)));
  if (keg.data.ketua_tim_id) idKetua.add(String(keg.data.ketua_tim_id));

  return { sb, arsip, lihatSemua, sasaran, tugas, idKetua, ketua: ketua && bisaTulis };
}

async function ambilIndikator(kategori: KategoriNilai): Promise<IndikatorNilai[]> {
  const { data, error } = await getSupabaseAdmin()
    .from("master_indikator_nilai")
    .select("indikator_id, pertanyaan")
    .is("kegiatan_id", null)
    .eq("is_aktif", true)
    .eq("target_peran", TARGET_PERAN[kategori])
    .eq("kategori", kategori)
    .order("urutan")
    .order("indikator_id");
  if (error) throw error;
  return (data ?? []) as IndikatorNilai[];
}

export async function GET(req: Request, { params }: Params) {
  try {
    const s = await ambilSesi();
    if ("res" in s) return s.res;
    const { id } = await params;
    const k = await konteks(s.uid, id);
    if ("res" in k) return k.res;
    const { sb, sasaran, lihatSemua, tugas, idKetua } = k;

    const header = await ambilSemua<Header>((a, b) => {
      let q = sb.from("penilaian_header").select("*").eq("kegiatan_id", id);
      if (!lihatSemua) q = q.eq("penilai_id", s.uid);
      return q.order("nilai_id").range(a, b);
    });

    const milik = header.filter((h) => h.penilai_id === s.uid).map((h) => h.nilai_id);
    const detail: { nilai_id: string; indikator_id: string; skor: number }[] = [];
    for (let i = 0; i < milik.length; i += 100) {
      const potongan = milik.slice(i, i + 100);
      detail.push(
        ...(await ambilSemua<(typeof detail)[number]>((a, b) =>
          sb.from("penilaian_detail").select("nilai_id, indikator_id, skor").in("nilai_id", potongan).order("detail_id").range(a, b),
        )),
      );
    }

    const idOrang = [...new Set([...[...sasaran.values()].map((t) => t.dinilai_id), ...tugas.map((t) => t.pengawas_id).filter((x): x is string => !!x)])];
    const nama = new Map<string, string>();
    for (let i = 0; i < idOrang.length; i += 100) {
      const { data, error } = await sb.from("users").select("user_id, nama_lengkap").in("user_id", idOrang.slice(i, i + 100));
      if (error) throw error;
      for (const u of data ?? []) nama.set(String(u.user_id), String(u.nama_lengkap));
    }

    const kec = new Map<string, string>();
    const idKec = [...new Set(tugas.map((t) => t.kec_id).filter((x): x is string => !!x))];
    if (idKec.length) {
      const { data, error } = await sb.from("master_kecamatan").select("kec_id, nama_kec").in("kec_id", idKec);
      if (error) throw error;
      for (const x of data ?? []) kec.set(String(x.kec_id), String(x.nama_kec));
    }

    const target: TargetNilai[] = [...sasaran.values()].map((t) => {
      const terkait = header.filter((h) => h.dinilai_id === t.dinilai_id && h.kategori === t.kategori);
      const saya = terkait.find((h) => h.penilai_id === s.uid);
      const pmlId = tugas.find((x) => x.user_id === t.dinilai_id && x.pengawas_id)?.pengawas_id ?? null;
      return {
        dinilai_id: t.dinilai_id,
        kategori: t.kategori,
        boleh: t.boleh,
        dinilai_pml: header.some((h) => h.dinilai_id === t.dinilai_id && h.kategori === "PENILAIAN" && tugas.some((x) => x.user_id === t.dinilai_id && x.pengawas_id === h.penilai_id)),
        // Di halaman Pengawasan (?lapangan=1) pencarian berlaku juga bagi pengelola yang menjadi Supervisor.
        cari: t.cari && (new URL(req.url).searchParams.has("lapangan") || !lihatSemua),
        pml: nama.get(pmlId ?? "") ?? null,
        pml_id: pmlId,
        kec: kec.get(tugas.find((x) => x.user_id === t.dinilai_id && x.kec_id)?.kec_id ?? "") ?? null,
        dinilai_ketua: terkait.some((h) => idKetua.has(h.penilai_id)),
        nama: nama.get(t.dinilai_id) ?? "(tanpa nama)",
        saya: saya
          ? {
              skor: Object.fromEntries(detail.filter((d) => d.nilai_id === saya.nilai_id).map((d) => [d.indikator_id, d.skor])),
              catatan_umum: saya.catatan_umum ?? "",
              skor_rata_rata: Number(saya.skor_rata_rata),
              tgl_nilai: saya.tgl_nilai,
            }
          : null,
        rata: lihatSemua && terkait.length ? rataRata(terkait.map((h) => Number(h.skor_rata_rata))) : null,
      };
    });
    target.sort((a, b) => a.nama.localeCompare(b.nama, "id"));

    const [penilaian, supervisi] = await Promise.all([ambilIndikator("PENILAIAN"), ambilIndikator("SUPERVISI")]);
    const hasil: DataPenilaian = { arsip: k.arsip, pantau: lihatSemua, ketua: k.ketua, indikator: { PENILAIAN: penilaian, SUPERVISI: supervisi }, target };
    return NextResponse.json(hasil);
  } catch (e) {
    console.error("GET penilaian:", e);
    return galat(500, "Gagal memuat penilaian.");
  }
}

/** UUID tetap per (kegiatan, penilai, dinilai, kategori): kirim ganda tidak membuat baris kembar. */
function idNilai(...bagian: string[]): string {
  const h = createHash("sha256").update(bagian.join("|")).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

export async function POST(req: Request, { params }: Params) {
  try {
    const s = await ambilSesi();
    if ("res" in s) return s.res;
    const { id } = await params;
    const body = (await req.json().catch(() => null)) as { kategori?: unknown; daftar?: unknown } | null;
    const massal = Array.isArray(body?.daftar);
    const mentah: unknown[] = massal ? (body!.daftar as unknown[]).map((o) => ({ ...(o as object), kategori: body!.kategori })) : [body];
    if (mentah.length === 0 || mentah.length > MAKS_SEKALI) return galat(422, `Kirim 1 sampai ${MAKS_SEKALI} orang.`);
    const inputs: InputNilai[] = [];
    for (const m of mentah) {
      const v = validatePenilaianInput(m);
      if ("error" in v) return galat(422, v.error);
      inputs.push(v.data);
    }
    if (new Set(inputs.map((i) => i.dinilai_id)).size !== inputs.length) return galat(422, "Ada orang yang dikirim dua kali.");
    const kategori = inputs[0].kategori;

    const k = await konteks(s.uid, id);
    if ("res" in k) return k.res;
    if (k.arsip) return galat(409, "Kegiatan sudah diarsipkan.");
    const boleh = (i: InputNilai) => !!k.sasaran.get(`${kategori}:${i.dinilai_id}`)?.boleh;
    const sah = inputs.filter(boleh);
    const ditolak = inputs.filter((i) => !boleh(i)).map((i) => i.dinilai_id);
    if (!massal && ditolak.length) return galat(403, "Anda tidak berhak menilai orang ini.");

    const aktif = await ambilIndikator(kategori);
    if (!inputs.every((i) => cocokIndikator(i, aktif))) return galat(409, "Daftar indikator berubah atau belum lengkap. Periksa dan isi semua pertanyaan, lalu simpan lagi.");

    const tanggal = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(new Date());
    const baris = sah.map((input) => ({
      nilai_id: idNilai(id, s.uid, input.dinilai_id, kategori),
      kegiatan_id: id,
      penilai_id: s.uid,
      dinilai_id: input.dinilai_id,
      peran_penilai: k.sasaran.get(`${kategori}:${input.dinilai_id}`)!.peran,
      kategori,
      tgl_nilai: tanggal,
      catatan_umum: input.catatan_umum || null,
      skor_rata_rata: rataRata(input.skor.map((x) => x.skor)),
      skor: input.skor,
    }));

    if (baris.length) {
      const simpan = await k.sb.rpc("simpan_penilaian", { p_data: baris });
      if (simpan.error) throw simpan.error;
      const satu = massal ? null : baris[0];
      catatAudit(req, {
        userId: s.uid,
        aksi: "PENILAIAN_SIMPAN",
        entitas: "penilaian_header",
        entitasId: satu?.nilai_id ?? null,
        kegiatanId: id,
        ringkasan: `Simpan ${kategori.toLowerCase()}${satu ? "" : ` (${baris.length} orang)`}`,
        metadata: { dinilai_id: satu ? satu.dinilai_id : baris.map((b) => b.dinilai_id) },
        maksMetadata: 4000,
      });
    }

    if (massal) return NextResponse.json({ ok: true, tersimpan: baris.length, ditolak });
    const { nilai_id, skor_rata_rata, tgl_nilai } = baris[0];
    return NextResponse.json({ ok: true, penilaian: { nilai_id, skor_rata_rata, tgl_nilai } });
  } catch (e) {
    console.error("POST penilaian:", e);
    return galat(500, "Gagal menyimpan penilaian.");
  }
}
