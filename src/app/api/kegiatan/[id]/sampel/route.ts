import { NextRequest, NextResponse } from "next/server";
import { getKegiatanHak, requireSession } from "@/lib/auth";
import { EXCEL_MAX_FILE_BYTES, EXCEL_MAX_ROWS } from "@/lib/excel";
import { getSupabaseAdmin } from "@/lib/supabase";
import { ambilSemua, idPengguna, potong } from "@/lib/supabase-util";
import { analisisSampel } from "@/lib/progres";
import {
  STATUS_SAMPEL,
  UKURAN_HALAMAN_DEFAULT,
  UKURAN_HALAMAN_MAKS,
  bisaBatalGanti,
  bolehUbahSampel,
  periksaBatalGanti,
  periksaGanti,
  periksaUbahStatus,
  saringSampel,
  urutkanCadangan,
  validateBatalGantiInput,
  validateGantiInput,
  validateStatusInput,
  hitungSampel,
  kelompokkanSampel,
} from "@/lib/sampel-status";
import { periksaBerhasilButuhFoto } from "@/lib/sampel-foto";
import {
  MAKS_ANTREAN,
  MODE_GLOBAL_KAB,
  adalahTitipan,
  antreanPengalihan,
  bubuhiPenandaHabis,
  cadanganBelumDipakai,
  hapusPenandaHabis,
  kolamCadanganBebas,
  periksaAlihkan,
  periksaHabisCadangan,
  periksaMode,
  punyaPenandaHabis,
  rekomendasiPetugasTujuan,
  tentukanPelaksana,
  validateAlihkanInput,
  validateHabisCadanganInput,
} from "@/lib/sampel-alih";
import { RE_UUID } from "@/lib/validators";
import {
  STATUS_TUGAS_SUPERVISI,
  adalahSupervisi,
  cakupanMonitoring,
  hitungMonitoring,
  kelompokPerPengawas,
  riwayatPergantian,
  sebaranPersen,
} from "@/lib/monitoring";
import { catatAudit } from "@/lib/audit";

/**
 * P4.4 — Ringkasan sampel lapangan untuk panel Tahap 2 (P5.1/P5.3 akan memperluas route ini).
 *  GET -> { kegiatan, hak{bisaUbah}, maks_byte, maks_baris, ringkasan{total, utama, cadangan, per_status, dengan_petugas, tanpa_petugas}, bisa_ganti }
 * Hanya Admin & pengelola kegiatan (Ketua Tim / Pembuat / Operator). Peran lain: 403.
 * P5.1 menambah GET ?lihat=tugas|cadangan dan PATCH (lihat blok P5.1 di bawah); GET tanpa ?lihat TIDAK berubah.
 */

const PERAN_PENGELOLA = ["Admin", "Ketua Tim", "Pembuat", "Operator"];
const galat = (error: string, status: number) => NextResponse.json({ ok: false, error }, { status });

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  let userId: string | null;
  try {
    userId = idPengguna(await requireSession());
  } catch (e) {
    if (e instanceof Error && e.message === "MUST_CHANGE_PASSWORD") return galat("Anda harus mengganti password terlebih dahulu.", 403);
    return galat("Sesi berakhir. Silakan login ulang.", 401);
  }
  if (!userId) return galat("Sesi tidak valid.", 401);
  if (!RE_UUID.test(id)) return galat("Kegiatan tidak ditemukan.", 404);

  try {
    const k = await getKegiatanHak(userId, id);
    if (!k) return galat("Kegiatan tidak ditemukan.", 404);
    const kg = k.kegiatan;
    if (kg.tipe_kegiatan !== "LAPANGAN") return galat("Sampel lapangan hanya untuk kegiatan Lapangan.", 409);
    const lihat = req.nextUrl.searchParams.get("lihat");
    if (lihat === "antrean") return await lihatAntrean(userId, id, k);
    if (lihat === "monitoring") return await lihatMonitoring(req, userId, id, k); // P5.3a
    if (lihat === "tugas" || lihat === "cadangan" || lihat === "pohon") return await lihatTugas(req, userId, id, k, lihat);
    if (!(k.isAdmin || k.isViewer || k.hak.peranSaya.some((p) => PERAN_PENGELOLA.includes(p)))) {
      return galat("Hanya pengelola kegiatan yang dapat melihat ringkasan sampel.", 403);
    }

    const sb = getSupabaseAdmin();
    const rows = await ambilSemua<{
      sampel_id: string;
      jenis_sampel: string;
      status_sampel: string;
      tugas_id: string | null;
      menggantikan_sampel_id: string | null;
    }>((a, b) =>
      sb
        .from("sampel_lapangan")
        .select("sampel_id, jenis_sampel, status_sampel, tugas_id, menggantikan_sampel_id")
        .eq("kegiatan_id", id)
        .order("sampel_id")
        .range(a, b),
    );

    const perStatus: Record<string, number> = {};
    let utama = 0;
    let cadangan = 0;
    let denganPetugas = 0;
    let adaProses = false;
    for (const r of rows) {
      perStatus[r.status_sampel] = (perStatus[r.status_sampel] ?? 0) + 1;
      if (r.jenis_sampel === "UTAMA") utama++;
      else if (r.jenis_sampel === "CADANGAN") cadangan++;
      if (r.tugas_id) denganPetugas++;
      if (r.status_sampel !== "BELUM" || r.menggantikan_sampel_id) adaProses = true;
    }

    return NextResponse.json({
      kegiatan: {
        kegiatan_id: String(kg.kegiatan_id),
        nama_kegiatan: String(kg.nama_kegiatan ?? ""),
        status_kegiatan: String(kg.status_kegiatan ?? ""),
      },
      hak: { bisaUbah: !!k.hak.bisaUbah },
      maks_byte: EXCEL_MAX_FILE_BYTES,
      maks_baris: EXCEL_MAX_ROWS,
      ringkasan: {
        total: rows.length,
        utama,
        cadangan,
        per_status: perStatus,
        dengan_petugas: denganPetugas,
        tanpa_petugas: rows.length - denganPetugas,
      },
      // "Ganti semua" hanya aman sebelum ada sampel yang diproses petugas.
      bisa_ganti: !adaProses,
    });
  } catch (e) {
    console.error("[sampel GET]", e);
    return galat("Gagal memuat ringkasan sampel.", 500);
  }
}

/* ======================================================================
 * P5.1 — Halaman Petugas: daftar sampel sesuai hak, ubah status, ganti UTAMA -> CADANGAN.
 *  GET   ?lihat=tugas[&status&jenis&q&page&pageSize][&milik=1] -> { kegiatan, peran, arsip, ringkasan, items[], total, page, pageSize }
 *  GET   ?lihat=cadangan&utama=<sampel_id>           -> { items[] (cadangan BELUM yang boleh dipakai, satu desa dulu), total }
 *  PATCH { aksi:"STATUS", sampel_id, status: BELUM|BERHASIL|NON_RESPON, alasan_non_respon?, catatan_petugas? }
 *        { aksi:"GANTI", utama_id, cadangan_id, alasan }     (replaceUtamaWithCadangan)
 *        { aksi:"BATAL_GANTI", utama_id }
 * Lihat: pengelola semua; Petugas hanya `tugas_id` miliknya; Pengawas hanya binaan (hanya-lihat).
 * Ubah : pengelola (bisaUbah) atau Petugas pemilik sampel; kegiatan ARSIP -> 409.
 * P5.2: item GET ?lihat=tugas memuat `jumlah_foto`; PATCH STATUS=BERHASIL pada kegiatan
 *       wajib_foto_sampel ditolak (409) sampai sampel punya >= 1 foto (tabel sampel_foto; unggah di sampel/foto/route.ts).
 * P5.4b (Aturan 15; hanya bila kegiatan.mode_cadangan = GLOBAL_KAB, selain itu 409):
 *  GET   ?lihat=antrean -> { kegiatan, mode_cadangan, arsip, items[{utama, petugas_asal, ditandai_habis, rekomendasi[]}], total }
 *  PATCH { aksi:"ALIHKAN", utama_id, cadangan_id }  (pengelola / Pengawas binaan; cadangan tetap milik pemiliknya, utama -> DIGANTI)
 *        { aksi:"HABIS_CADANGAN" }                   (Petugas: menandai catatan_petugas utama NON_RESPON miliknya dengan penanda tetap)
 *  Item ?lihat=tugas memuat `titipan_dari` (cadangan titipan) & `dialihkan_ke` (utama yang slotnya dialihkan). BATAL_GANTI mengosongkan dialihkan_dari_tugas_id.
 * ====================================================================== */

type Klien = ReturnType<typeof getSupabaseAdmin>;
type HasilHak = NonNullable<Awaited<ReturnType<typeof getKegiatanHak>>>;

interface BarisSampel {
  sampel_id: string;
  jenis_sampel: string;
  status_sampel: string;
  tugas_id: string | null;
  menggantikan_sampel_id: string | null;
  nama_responden: string;
  alamat: string | null;
  keterangan: string | null;
  nks: string | null;
  no_urut_ruta: string | null;
  kec_id: string;
  desa_id: string;
  alasan_non_respon: string | null;
  catatan_petugas: string | null;
  dialihkan_dari_tugas_id: string | null;
  id_sub_sls: string | null;
}
const KOLOM_SAMPEL =
  "sampel_id, jenis_sampel, status_sampel, tugas_id, menggantikan_sampel_id, nama_responden, alamat, keterangan, nks, no_urut_ruta, kec_id, desa_id, alasan_non_respon, catatan_petugas, dialihkan_dari_tugas_id, id_sub_sls";

interface BarisTugas {
  tugas_id: string;
  user_id: string;
  pengawas_id: string | null;
  /** P5.3a: PENGAWASAN | PENDATAAN | SUPERVISI */
  status_tugas: string | null;
}
interface Konteks {
  userId: string;
  kegiatanId: string;
  arsip: boolean;
  /** Pengelola yang boleh mengubah (bisaUbah) */
  pengelola: boolean;
  /** Boleh melihat semua sampel (Admin / pengelola / Supervisi, termasuk saat ARSIP) */
  lihatSemua: boolean;
  /** P5.3a: Admin / pengelola (tanpa Supervisi) */
  lihatPengelola: boolean;
  /** P5.3a: punya penugasan berstatus SUPERVISI di kegiatan ini (Aturan 17) */
  supervisi: boolean;
  /** P5.3a: Supervisi non-pengelola = hanya-lihat; PATCH ditolak 403 (P5.3b: Viewer juga) */
  hanyaLihat: boolean;
  /** P5.3b: role_global = VIEWER (lihat semua, hanya-lihat, bukan pengelola) */
  viewer: boolean;
  tugasSaya: Set<string>;
  tugasBinaan: Set<string>;
  tugas: BarisTugas[];
  /** P5.4b: kegiatan bermode GLOBAL_KAB */
  modeGlobal: boolean;
}

async function ambilSesi(): Promise<{ userId: string } | { res: NextResponse }> {
  try {
    const u = idPengguna(await requireSession());
    if (!u) return { res: galat("Sesi tidak valid.", 401) };
    return { userId: u };
  } catch (e) {
    if (e instanceof Error && e.message === "MUST_CHANGE_PASSWORD") return { res: galat("Anda harus mengganti password terlebih dahulu.", 403) };
    if (e instanceof Error && e.message === "FORBIDDEN") return { res: galat("Akses ditolak. Viewer hanya dapat melihat.", 403) };
    return { res: galat("Sesi berakhir. Silakan login ulang.", 401) };
  }
}

async function bangunKonteks(sb: Klien, userId: string, id: string, k: HasilHak): Promise<Konteks> {
  const tugas = await ambilSemua<BarisTugas>((a, b) =>
    sb.from("penugasan_petugas").select("tugas_id, user_id, pengawas_id, status_tugas").eq("kegiatan_id", id).order("tugas_id").range(a, b),
  );
  const viewer = k.isViewer === true && !k.isAdmin;
  // Viewer bukan pengelola (hak.peranSaya = ["Viewer"]); jangan masuk PERAN_PENGELOLA.
  const lihatPengelola = !viewer && (k.isAdmin || k.hak.peranSaya.some((p) => PERAN_PENGELOLA.includes(p)));
  const supervisi = adalahSupervisi(tugas, userId);
  return {
    userId,
    kegiatanId: id,
    arsip: k.kegiatan.status_kegiatan === "ARSIP",
    pengelola: !!k.hak.bisaUbah,
    lihatSemua: lihatPengelola || supervisi || viewer,
    lihatPengelola,
    supervisi,
    hanyaLihat: (supervisi || viewer) && !lihatPengelola,
    viewer,
    tugasSaya: new Set(tugas.filter((t) => t.user_id === userId).map((t) => t.tugas_id)),
    tugasBinaan: new Set(tugas.filter((t) => t.pengawas_id === userId).map((t) => t.tugas_id)),
    tugas,
    modeGlobal: k.kegiatan.mode_cadangan === MODE_GLOBAL_KAB,
  };
}

/** Semua sampel yang boleh dilihat pemanggil (pengelola: seluruh kegiatan). */
async function ambilSampelLingkup(sb: Klien, c: Konteks): Promise<BarisSampel[]> {
  if (c.lihatSemua) {
    return ambilSemua<BarisSampel>((a, b) =>
      sb.from("sampel_lapangan").select(KOLOM_SAMPEL).eq("kegiatan_id", c.kegiatanId).order("sampel_id").range(a, b),
    );
  }
  const ids = Array.from(new Set([...c.tugasSaya, ...c.tugasBinaan]));
  const hasil: BarisSampel[] = [];
  for (const bagian of potong(ids, 100)) {
    const rows = await ambilSemua<BarisSampel>((a, b) =>
      sb.from("sampel_lapangan").select(KOLOM_SAMPEL).eq("kegiatan_id", c.kegiatanId).in("tugas_id", bagian).order("sampel_id").range(a, b),
    );
    hasil.push(...rows);
  }
  // P5.4b: pada GLOBAL_KAB, pengganti utama (bisa cadangan milik petugas lain) ikut dimuat agar status "ditangani" benar.
  if (c.modeGlobal) {
    const ada = new Set(hasil.map((r) => r.sampel_id));
    const utamaIds = hasil.filter((r) => r.jenis_sampel === "UTAMA" && r.status_sampel === "DIGANTI").map((r) => r.sampel_id);
    for (const bagian of potong(utamaIds, 100)) {
      const rows = await ambilSemua<BarisSampel>((a, b) =>
        sb.from("sampel_lapangan").select(KOLOM_SAMPEL).eq("kegiatan_id", c.kegiatanId).in("menggantikan_sampel_id", bagian).order("sampel_id").range(a, b),
      );
      for (const r of rows) {
        if (!ada.has(r.sampel_id)) {
          ada.add(r.sampel_id);
          hasil.push(r);
        }
      }
    }
  }
  return hasil;
}

async function petaWilayah(sb: Klien, rows: { kec_id: string; desa_id: string }[]) {
  const kec = new Map<string, string>();
  const desa = new Map<string, string>();
  const kecIds = Array.from(new Set(rows.map((r) => r.kec_id).filter(Boolean)));
  for (const bagian of potong(kecIds, 100)) {
    const { data, error } = await sb.from("master_kecamatan").select("kec_id, nama_kec").in("kec_id", bagian);
    if (error) throw new Error(error.message);
    for (const x of (data ?? []) as { kec_id: string; nama_kec: string }[]) kec.set(x.kec_id, x.nama_kec);
  }
  const desaIds = Array.from(new Set(rows.map((r) => r.desa_id).filter(Boolean)));
  for (const bagian of potong(desaIds, 100)) {
    const { data, error } = await sb.from("master_desa").select("desa_id, nama_desa").in("desa_id", bagian);
    if (error) throw new Error(error.message);
    for (const x of (data ?? []) as { desa_id: string; nama_desa: string }[]) desa.set(x.desa_id, x.nama_desa);
  }
  return (r: { kec_id: string; desa_id: string }) => ({
    nama_kec: kec.get(r.kec_id) ?? "",
    nama_desa: desa.get(r.desa_id) ?? "",
  });
}

async function petaNamaPetugas(sb: Klien, tugas: BarisTugas[]): Promise<Map<string, string>> {
  const userIds = Array.from(new Set(tugas.map((t) => t.user_id)));
  const nama = new Map<string, string>();
  for (const bagian of potong(userIds, 100)) {
    const { data, error } = await sb.from("users").select("user_id, nama_lengkap").in("user_id", bagian);
    if (error) throw new Error(error.message);
    for (const u of (data ?? []) as { user_id: string; nama_lengkap: string }[]) nama.set(u.user_id, u.nama_lengkap);
  }
  const hasil = new Map<string, string>();
  for (const t of tugas) hasil.set(t.tugas_id, nama.get(t.user_id) ?? "");
  return hasil;
}

/** P5.3f: user_id -> nama_lengkap untuk daftar id (null/duplikat diabaikan). */
async function petaNamaUser(sb: Klien, ids: (string | null)[]): Promise<Map<string, string>> {
  const nama = new Map<string, string>();
  const unik = Array.from(new Set(ids.filter((x): x is string => !!x)));
  for (const bagian of potong(unik, 100)) {
    const { data, error } = await sb.from("users").select("user_id, nama_lengkap").in("user_id", bagian);
    if (error) throw new Error(error.message);
    for (const u of (data ?? []) as { user_id: string; nama_lengkap: string }[]) nama.set(u.user_id, u.nama_lengkap);
  }
  return nama;
}

/** 16.3: GET ?lihat=pohon -> Pengawas > Petugas > Sub SLS beserta hitungan. Sampel dimuat terpisah (?lihat=tugas&tugas=&sls=&desa=). */
async function susunPohon(sb: Klien, c: Konteks, semua: BarisSampel[], cocok: BarisSampel[]) {
  const pohon = kelompokkanSampel(cocok, c.tugas);
  const nama = await petaNamaUser(sb, [...pohon.map((p) => p.pengawas_id), ...pohon.flatMap((p) => p.petugas.map((x) => x.user_id))]);
  const wil = await petaWilayah(sb, cocok);
  const namaSls = new Map<string, string>();
  const slsIds = Array.from(new Set(cocok.map((r) => r.id_sub_sls).filter((x): x is string => !!x)));
  for (const bagian of potong(slsIds, 100)) {
    const { data, error } = await sb.from("master_sub_sls").select("id_sub_sls, nama_sls").in("id_sub_sls", bagian);
    if (error) throw new Error(error.message);
    for (const x of (data ?? []) as { id_sub_sls: string; nama_sls: string | null }[]) namaSls.set(x.id_sub_sls, x.nama_sls ?? "");
  }
  // Urut nama; kelompok "Tanpa ..." selalu paling bawah.
  const urut = (a: { id: string | null; nama: string }, b: { id: string | null; nama: string }) =>
    Number(!a.id) - Number(!b.id) || a.nama.localeCompare(b.nama, "id", { numeric: true });
  const items = pohon
    .map((p) => ({
      id: p.pengawas_id,
      nama: p.pengawas_id ? nama.get(p.pengawas_id) ?? "" : "Tanpa pengawas",
      hitung: hitungSampel(p.rows),
      petugas: p.petugas
        .map((x) => ({
          id: x.user_id,
          nama: x.user_id ? nama.get(x.user_id) ?? "" : "Tanpa pemilik",
          tugas: x.tugas_ids.join(",") || "tanpa",
          hitung: hitungSampel(x.rows),
          sls: x.sls
            .map((s) => ({
              id: s.id_sub_sls,
              nama: s.id_sub_sls ? namaSls.get(s.id_sub_sls) ?? "" : "Tanpa Sub SLS",
              desa_id: s.desa_id,
              ...wil(s.rows[0]),
              hitung: hitungSampel(s.rows),
            }))
            .sort((a, b) => a.nama_desa.localeCompare(b.nama_desa, "id") || String(a.id ?? "~").localeCompare(String(b.id ?? "~"))),
        }))
        .sort(urut),
    }))
    .sort(urut);
  return NextResponse.json({ total: hitungSampel(semua), cocok: hitungSampel(cocok), items });
}

async function lihatTugas(req: NextRequest, userId: string, id: string, k: HasilHak, lihat: string) {
  const sb = getSupabaseAdmin();
  const sp = req.nextUrl.searchParams;
  const kontekPenuh = await bangunKonteks(sb, userId, id, k);
  // P5.1b: ?milik=1 = cakupan HANYA sampel milik sendiri (tampilan mobile Petugas), walau pemanggil juga pengelola/Pengawas.
  const c: Konteks = sp.get("milik") === "1" ? { ...kontekPenuh, lihatSemua: false, tugasBinaan: new Set<string>() } : kontekPenuh;
  if (!c.lihatSemua && c.tugasSaya.size === 0 && c.tugasBinaan.size === 0) {
    return galat("Anda tidak memiliki sampel pada kegiatan ini.", 403);
  }

  if (lihat === "cadangan") {
    const utamaId = sp.get("utama") ?? "";
    if (!RE_UUID.test(utamaId)) return galat("Sampel utama tidak valid.", 400);
    const { data: u, error } = await sb.from("sampel_lapangan").select(KOLOM_SAMPEL).eq("sampel_id", utamaId).eq("kegiatan_id", id).maybeSingle();
    if (error) throw new Error(error.message);
    if (!u) return galat("Sampel tidak ditemukan.", 404);
    const utama = u as BarisSampel;
    if (!bolehUbahSampel({ arsip: c.arsip, pengelola: c.pengelola, tugasSaya: c.tugasSaya, tugasIdSampel: utama.tugas_id })) {
      return galat("Anda tidak berhak mengubah sampel ini.", 403);
    }
    const semua = await ambilSemua<BarisSampel>((a, b) =>
      sb
        .from("sampel_lapangan")
        .select(KOLOM_SAMPEL)
        .eq("kegiatan_id", id)
        .eq("jenis_sampel", "CADANGAN")
        .eq("status_sampel", "BELUM")
        .is("menggantikan_sampel_id", null)
        .order("sampel_id")
        .range(a, b),
    );
    const layak = semua.filter((x) => c.lihatSemua || x.tugas_id === null || c.tugasSaya.has(x.tugas_id));
    const urut = urutkanCadangan(utama, layak).slice(0, 100);
    const wil = await petaWilayah(sb, urut);
    return NextResponse.json({
      items: urut.map((x) => ({
        sampel_id: x.sampel_id,
        nama_responden: x.nama_responden,
        alamat: x.alamat,
        nks: x.nks,
        no_urut_ruta: x.no_urut_ruta,
        ...wil(x),
        sama_desa: x.sama_desa,
        sama_kec: x.sama_kec,
      })),
      total: layak.length,
    });
  }

  // lihat === "tugas"
  const status = (sp.get("status") ?? "").toUpperCase();
  const jenis = (sp.get("jenis") ?? "").toUpperCase();
  const q = (sp.get("q") ?? "").slice(0, 100);
  const page = Math.max(1, Math.floor(Number(sp.get("page")) || 1));
  const pageSize = Math.min(UKURAN_HALAMAN_MAKS, Math.max(1, Math.floor(Number(sp.get("pageSize")) || UKURAN_HALAMAN_DEFAULT)));

  const semua = await ambilSampelLingkup(sb, c);
  if (lihat === "pohon") {
    const cocok = saringSampel(semua, {
      status: (STATUS_SAMPEL as readonly string[]).includes(status) ? status : undefined,
      jenis: jenis === "UTAMA" || jenis === "CADANGAN" ? jenis : undefined,
      q,
    });
    return susunPohon(sb, c, semua, cocok);
  }
  // 16.3: saring per simpul pohon. tugas = daftar tugas_id dipisah koma atau "tanpa"; sls = id_sub_sls atau "tanpa"; desa = desa_id.
  const fTugas = sp.get("tugas");
  const fSls = sp.get("sls");
  const fDesa = sp.get("desa");
  const tugasDipilih = new Set((fTugas ?? "").split(","));
  const tugasAda = new Set(c.tugas.map((t) => t.tugas_id));
  const dalamSimpul = semua.filter(
    (r) =>
      (!fTugas || (fTugas === "tanpa" ? !r.tugas_id || !tugasAda.has(r.tugas_id) : tugasDipilih.has(r.tugas_id ?? ""))) &&
      (!fSls || (fSls === "tanpa" ? !r.id_sub_sls : r.id_sub_sls === fSls)) &&
      (!fDesa || r.desa_id === fDesa),
  );
  const perStatus: Record<string, number> = {};
  for (const r of semua) perStatus[r.status_sampel] = (perStatus[r.status_sampel] ?? 0) + 1;
  const a = analisisSampel(semua);

  const saring = saringSampel(dalamSimpul, {
    status: (STATUS_SAMPEL as readonly string[]).includes(status) ? status : undefined,
    jenis: jenis === "UTAMA" || jenis === "CADANGAN" ? jenis : undefined,
    q,
  });
  const halaman = saring.slice((page - 1) * pageSize, page * pageSize);
  const wil = await petaWilayah(sb, halaman);
  const namaPetugas = await petaNamaPetugas(sb, c.tugas);
  // P5.2/16.1: jumlah foto per sampel di halaman ini (potongan 100 sampel x 5 foto < 1000 baris).
  const jumlahFoto = new Map<string, number>();
  if (halaman.length > 0) {
    for (const bagian of potong(halaman.map((r) => r.sampel_id), 100)) {
      const { data, error } = await sb.from("sampel_foto").select("sampel_id").in("sampel_id", bagian);
      if (error) throw new Error(error.message);
      for (const f of (data ?? []) as { sampel_id: string }[]) jumlahFoto.set(f.sampel_id, (jumlahFoto.get(f.sampel_id) ?? 0) + 1);
    }
  }
  const oleh = new Map<string, BarisSampel>(); // utama_id -> cadangan pengganti
  const idx = new Map(semua.map((r) => [r.sampel_id, r]));
  for (const r of semua) if (r.jenis_sampel === "CADANGAN" && r.menggantikan_sampel_id) oleh.set(r.menggantikan_sampel_id, r);

  const alihKe = (r: BarisSampel): string | null => {
    const p = r.jenis_sampel === "UTAMA" ? oleh.get(r.sampel_id) : undefined;
    if (!p || !p.dialihkan_dari_tugas_id || p.tugas_id === r.tugas_id) return null;
    return namaPetugas.get(p.tugas_id ?? "") || "Tanpa pemilik";
  };

  return NextResponse.json({
    kegiatan: {
      kegiatan_id: String(k.kegiatan.kegiatan_id),
      nama_kegiatan: String(k.kegiatan.nama_kegiatan ?? ""),
      status_kegiatan: String(k.kegiatan.status_kegiatan ?? ""),
      wajib_foto_sampel: !!k.kegiatan.wajib_foto_sampel,
      mode_cadangan: modeCadangan(k), // P5.3a: tombol "Cadangan saya habis" hanya pada GLOBAL_KAB
    },
    peran: { pengelola: c.lihatSemua && c.lihatPengelola, supervisi: c.supervisi, petugas: c.tugasSaya.size > 0, pengawas: c.tugasBinaan.size > 0 },
    arsip: c.arsip,
    bisa_ubah_kegiatan: !!k.hak.bisaUbah, // 16.2: tombol wajib foto di tab Lapangan
    ringkasan: {
      total: semua.length,
      utama: a.totalUtama,
      ditangani: a.ditangani,
      persen_ditangani: a.totalUtama > 0 ? Math.round((a.ditangani / a.totalUtama) * 100) : 0,
      per_status: perStatus,
    },
    items: halaman.map((r) => ({
      ...r,
      ...wil(r),
      petugas_nama: r.tugas_id ? namaPetugas.get(r.tugas_id) ?? "" : "",
      bisa_ubah: bolehUbahSampel({ arsip: c.arsip, pengelola: c.pengelola, tugasSaya: c.tugasSaya, tugasIdSampel: r.tugas_id }),
      jumlah_foto: jumlahFoto.get(r.sampel_id) ?? 0,
      diganti_oleh: r.jenis_sampel === "UTAMA" ? oleh.get(r.sampel_id)?.nama_responden ?? null : null,
      pengganti_untuk: r.menggantikan_sampel_id ? idx.get(r.menggantikan_sampel_id)?.nama_responden ?? null : null,
      titipan_dari: adalahTitipan(r) ? namaPetugas.get(r.dialihkan_dari_tugas_id as string) || null : null,
      dialihkan_ke: alihKe(r),
    })),
    total: saring.length,
    page,
    pageSize,
  });
}

const MAKS_ITEM_MONITORING = 300;

function modeCadangan(k: HasilHak): string {
  return String(k.kegiatan.mode_cadangan ?? "PER_PETUGAS");
}

/**
 * P5.3a — GET ?lihat=monitoring[&tugas=<tugas_id>] (Aturan 8, 15, 17, 18).
 * Cakupan: pengelola/Admin/Ketua Tim/Operator & Supervisi = semua petugas (Supervisi hanya-lihat); Pengawas = binaan; selain itu 403.
 * Tanpa &tugas= -> { kegiatan (+ tgl_mulai, tgl_selesai), peran, hanya_lihat, arsip, global, per_petugas[] (persen naik; + pengawas_id/pengawas_nama),
 *   per_pengawas[], sebaran[] } (P5.3f).
 * Dengan &tugas= -> { kegiatan, peran, hanya_lihat, arsip, petugas, items[], total_items, riwayat[] }.
 */
async function lihatMonitoring(req: NextRequest, userId: string, id: string, k: HasilHak) {
  const sb = getSupabaseAdmin();
  const c = await bangunKonteks(sb, userId, id, k);
  // P5.3b: Viewer = cakupan SEMUA (diteruskan sebagai lihatPengelola ke fungsi murni; hak tulis tetap ditolak lewat hanyaLihat).
  const cakupan = cakupanMonitoring({ lihatPengelola: c.lihatPengelola || c.viewer, supervisi: c.supervisi, jumlahBinaan: c.tugasBinaan.size });
  if (!cakupan) return galat("Anda tidak berhak melihat monitoring kegiatan ini.", 403);

  // Pengawas: hanya binaan (sampel miliknya sendiri sebagai petugas TIDAK ikut, Aturan 19).
  const semua = await ambilSampelLingkup(sb, cakupan === "SEMUA" ? c : { ...c, lihatSemua: false, tugasSaya: new Set<string>() });
  const nama = await petaNamaPetugas(sb, c.tugas);
  const namaPengawas = await petaNamaUser(sb, c.tugas.map((t) => t.pengawas_id));
  const tampil = c.tugas
    .filter((t) => String(t.status_tugas ?? "").toUpperCase() !== STATUS_TUGAS_SUPERVISI)
    .filter((t) => cakupan === "SEMUA" || c.tugasBinaan.has(t.tugas_id))
    .map((t) => ({
      tugas_id: t.tugas_id,
      user_id: t.user_id,
      nama: nama.get(t.tugas_id) ?? "",
      pengawas_id: t.pengawas_id ?? null,
      pengawas_nama: t.pengawas_id ? namaPengawas.get(t.pengawas_id) ?? "" : null,
    }));
  const hasil = hitungMonitoring(semua, tampil);

  // P5.3f: tanggal kegiatan (untuk status tempo di UI) dibaca langsung dari tabel kegiatan.
  const { data: tglRow, error: galatTgl } = await sb.from("kegiatan").select("tgl_mulai, tgl_selesai").eq("kegiatan_id", id).maybeSingle();
  if (galatTgl) throw new Error(galatTgl.message);
  const tgl = (tglRow ?? {}) as { tgl_mulai?: string | null; tgl_selesai?: string | null };
  const potongTgl = (v: string | null | undefined) => (v ? String(v).slice(0, 10) : null);

  const dasar = {
    kegiatan: {
      kegiatan_id: String(k.kegiatan.kegiatan_id),
      nama_kegiatan: String(k.kegiatan.nama_kegiatan ?? ""),
      status_kegiatan: String(k.kegiatan.status_kegiatan ?? ""),
      mode_cadangan: modeCadangan(k),
      tgl_mulai: potongTgl(tgl.tgl_mulai),
      tgl_selesai: potongTgl(tgl.tgl_selesai),
    },
    peran: { pengelola: c.lihatPengelola, supervisi: c.supervisi, pengawas: c.tugasBinaan.size > 0, viewer: c.viewer },
    hanya_lihat: c.hanyaLihat,
    arsip: c.arsip,
  };

  const tugasParam = req.nextUrl.searchParams.get("tugas");
  if (tugasParam === null || tugasParam === "") {
    return NextResponse.json({
      ...dasar,
      global: hasil.global,
      per_petugas: hasil.per_petugas,
      per_pengawas: kelompokPerPengawas(hasil.per_petugas),
      sebaran: sebaranPersen(hasil.per_petugas),
    });
  }

  if (!RE_UUID.test(tugasParam)) return galat("Petugas tidak valid.", 400);
  const petugas = hasil.per_petugas.find((p) => p.tugas_id === tugasParam);
  if (!petugas) return galat("Petugas tidak ditemukan.", 404);

  const milik = semua.filter((s) => s.tugas_id === tugasParam);
  const idUtama = new Set(milik.filter((s) => s.jenis_sampel === "UTAMA").map((s) => s.sampel_id));
  // Pengganti utama petugas ini yang dimiliki petugas lain / tanpa pemilik (slot dialihkan).
  const pelengkap = semua.filter((s) => s.jenis_sampel === "CADANGAN" && !!s.menggantikan_sampel_id && idUtama.has(s.menggantikan_sampel_id) && s.tugas_id !== tugasParam);
  const urut = saringSampel([...milik, ...pelengkap], {});
  const halaman = urut.slice(0, MAKS_ITEM_MONITORING);
  const wil = await petaWilayah(sb, halaman);

  const oleh = new Map<string, BarisSampel>();
  const idx = new Map(semua.map((r) => [r.sampel_id, r]));
  for (const r of semua) if (r.jenis_sampel === "CADANGAN" && r.menggantikan_sampel_id) oleh.set(r.menggantikan_sampel_id, r);
  const alihKe = (r: BarisSampel): string | null => {
    const p = r.jenis_sampel === "UTAMA" ? oleh.get(r.sampel_id) : undefined;
    if (!p || !p.dialihkan_dari_tugas_id || p.tugas_id === r.tugas_id) return null;
    return nama.get(p.tugas_id ?? "") || "Tanpa pemilik";
  };

  return NextResponse.json({
    ...dasar,
    petugas,
    items: halaman.map((r) => ({
      sampel_id: r.sampel_id,
      jenis_sampel: r.jenis_sampel,
      status_sampel: r.status_sampel,
      nama_responden: r.nama_responden,
      alamat: r.alamat,
      nks: r.nks,
      no_urut_ruta: r.no_urut_ruta,
      ...wil(r),
      alasan_non_respon: r.alasan_non_respon,
      catatan_petugas: hapusPenandaHabis(r.catatan_petugas),
      ditandai_habis: punyaPenandaHabis(r.catatan_petugas),
      petugas_nama: r.tugas_id ? nama.get(r.tugas_id) ?? "" : "",
      diganti_oleh: r.jenis_sampel === "UTAMA" ? oleh.get(r.sampel_id)?.nama_responden ?? null : null,
      pengganti_untuk: r.menggantikan_sampel_id ? idx.get(r.menggantikan_sampel_id)?.nama_responden ?? null : null,
      titipan_dari: adalahTitipan(r) ? nama.get(r.dialihkan_dari_tugas_id as string) || null : null,
      dialihkan_ke: alihKe(r),
    })),
    total_items: urut.length,
    riwayat: riwayatPergantian(semua, tugasParam, nama),
  });
}

/** P5.4b — GET ?lihat=antrean: utama NON_RESPON yang petugasnya kehabisan cadangan + rekomendasi petugas tujuan. */
async function lihatAntrean(userId: string, id: string, k: HasilHak) {
  const mode = periksaMode(k.kegiatan.mode_cadangan);
  if (mode) return galat(mode, 409);
  const sb = getSupabaseAdmin();
  const c = await bangunKonteks(sb, userId, id, k);
  if (!c.lihatSemua && c.tugasBinaan.size === 0) return galat("Hanya pengelola atau Pengawas yang dapat melihat antrean pengalihan.", 403);

  const semua = await ambilSemua<BarisSampel>((a, b) =>
    sb.from("sampel_lapangan").select(KOLOM_SAMPEL).eq("kegiatan_id", id).order("sampel_id").range(a, b),
  );
  const antrean = antreanPengalihan(semua).filter((u) => c.lihatSemua || (u.tugas_id !== null && c.tugasBinaan.has(u.tugas_id)));
  const tampil = antrean.slice(0, MAKS_ANTREAN);
  const kolam = kolamCadanganBebas(semua);
  const rekom = tampil.map((u) => rekomendasiPetugasTujuan(u, kolam));

  const butuhWilayah: BarisSampel[] = [...tampil];
  for (const r of rekom) for (const t of r) butuhWilayah.push(...t.cadangan);
  const wil = await petaWilayah(sb, butuhWilayah);
  const nama = await petaNamaPetugas(sb, c.tugas);
  const dari = (t: string | null) => (t ? nama.get(t) ?? "" : "");

  return NextResponse.json({
    kegiatan: {
      kegiatan_id: String(k.kegiatan.kegiatan_id),
      nama_kegiatan: String(k.kegiatan.nama_kegiatan ?? ""),
      status_kegiatan: String(k.kegiatan.status_kegiatan ?? ""),
    },
    mode_cadangan: MODE_GLOBAL_KAB,
    arsip: c.arsip,
    items: tampil.map((u, i) => ({
      utama: {
        sampel_id: u.sampel_id,
        nama_responden: u.nama_responden,
        alamat: u.alamat,
        nks: u.nks,
        no_urut_ruta: u.no_urut_ruta,
        alasan_non_respon: u.alasan_non_respon,
        ...wil(u),
      },
      petugas_asal: { tugas_id: u.tugas_id, nama: dari(u.tugas_id) },
      ditandai_habis: u.ditandai_habis,
      rekomendasi: rekom[i].map((t) => ({
        tugas_id: t.tugas_id,
        petugas_nama: t.tugas_id ? dari(t.tugas_id) : "Tanpa pemilik",
        sisa: t.sisa,
        sama_desa: t.sama_desa,
        sama_kec: t.sama_kec,
        cadangan: t.cadangan.map((x) => ({
          sampel_id: x.sampel_id,
          nama_responden: x.nama_responden,
          alamat: x.alamat,
          nks: x.nks,
          no_urut_ruta: x.no_urut_ruta,
          ...wil(x),
          sama_desa: x.sama_desa,
          sama_kec: x.sama_kec,
        })),
      })),
    })),
    total: antrean.length,
  });
}

type HasilGanti = { ok: true } | { ok: false; status: number; pesan: string };

/**
 * P5.4b — Alihkan slot: utama (NON_RESPON) -> DIGANTI, cadangan milik petugas lain / tanpa pemilik dikaitkan.
 * `tugas_id` cadangan TIDAK ditimpa; `dialihkan_dari_tugas_id` = tugas_id utama. Dua pembaruan bersyarat + rollback manual.
 */
async function alihkanSlot(sb: Klien, p: { kegiatanId: string; utama: BarisSampel; cadangan: BarisSampel }): Promise<HasilGanti> {
  const waktu = new Date().toISOString();
  let q1 = sb
    .from("sampel_lapangan")
    .update({ menggantikan_sampel_id: p.utama.sampel_id, dialihkan_dari_tugas_id: p.utama.tugas_id, updated_at: waktu })
    .eq("sampel_id", p.cadangan.sampel_id)
    .eq("kegiatan_id", p.kegiatanId)
    .eq("jenis_sampel", "CADANGAN")
    .eq("status_sampel", "BELUM")
    .is("menggantikan_sampel_id", null);
  q1 = p.cadangan.tugas_id === null ? q1.is("tugas_id", null) : q1.eq("tugas_id", p.cadangan.tugas_id);
  const { data: c1, error: e1 } = await q1.select("sampel_id");
  if (e1) {
    console.error("[sampel alihkan cadangan]", e1.message);
    return { ok: false, status: 500, pesan: "Gagal mengalihkan sampel." };
  }
  if (!c1?.length) return { ok: false, status: 409, pesan: "Sampel cadangan itu baru saja berubah. Muat ulang daftar." };

  const { data: u1, error: e2 } = await sb
    .from("sampel_lapangan")
    .update({ status_sampel: "DIGANTI", catatan_petugas: hapusPenandaHabis(p.utama.catatan_petugas), updated_at: waktu })
    .eq("sampel_id", p.utama.sampel_id)
    .eq("kegiatan_id", p.kegiatanId)
    .eq("jenis_sampel", "UTAMA")
    .eq("status_sampel", "NON_RESPON")
    .select("sampel_id");
  if (e2 || !u1?.length) {
    const { error: er } = await sb
      .from("sampel_lapangan")
      .update({ menggantikan_sampel_id: null, dialihkan_dari_tugas_id: null, updated_at: waktu })
      .eq("sampel_id", p.cadangan.sampel_id)
      .eq("menggantikan_sampel_id", p.utama.sampel_id);
    if (er) console.error("[sampel alihkan rollback]", er.message);
    if (e2) {
      console.error("[sampel alihkan utama]", e2.message);
      return { ok: false, status: 500, pesan: "Gagal mengalihkan sampel." };
    }
    return { ok: false, status: 409, pesan: "Status sampel utama berubah. Muat ulang daftar." };
  }
  return { ok: true };
}

/** P5.4b — Petugas menandai "cadangan saya habis": penanda di catatan_petugas semua utama NON_RESPON miliknya (status tidak berubah). */
async function tandaiHabisCadangan(sb: Klien, c: Konteks, k: HasilHak): Promise<{ ok: true; ditandai: number } | { ok: false; status: number; pesan: string }> {
  const milik = await ambilSampelLingkup(sb, { ...c, lihatSemua: false, tugasBinaan: new Set<string>() });
  const nonRespon = milik.filter((s) => s.jenis_sampel === "UTAMA" && s.status_sampel === "NON_RESPON" && s.tugas_id !== null && c.tugasSaya.has(s.tugas_id));
  const tolak = periksaHabisCadangan({
    mode: k.kegiatan.mode_cadangan,
    jumlahCadanganBelum: cadanganBelumDipakai(milik, c.tugasSaya).length,
    jumlahNonRespon: nonRespon.length,
  });
  if (tolak) return { ok: false, status: 409, pesan: tolak };

  let ditandai = nonRespon.filter((s) => punyaPenandaHabis(s.catatan_petugas)).length;
  const waktu = new Date().toISOString();
  for (const s of nonRespon.filter((x) => !punyaPenandaHabis(x.catatan_petugas))) {
    const { data, error } = await sb
      .from("sampel_lapangan")
      .update({ catatan_petugas: bubuhiPenandaHabis(s.catatan_petugas), updated_at: waktu })
      .eq("sampel_id", s.sampel_id)
      .eq("status_sampel", "NON_RESPON")
      .select("sampel_id");
    if (error) {
      console.error("[sampel habis cadangan]", error.message);
      return { ok: false, status: 500, pesan: "Gagal menyimpan penanda cadangan habis." };
    }
    if (data?.length) ditandai++;
  }
  return { ok: true, ditandai };
}

/**
 * Ganti sampel UTAMA dengan CADANGAN. Dua pembaruan dengan syarat kondisi (anti balapan):
 * cadangan dikaitkan dulu; bila utama gagal diubah, kaitan cadangan dibatalkan.
 * Cadangan mewarisi `tugas_id` sampel utama (milik petugas yang mengganti).
 */
async function replaceUtamaWithCadangan(
  sb: Klien,
  p: { kegiatanId: string; utama: BarisSampel; cadangan: BarisSampel; alasan: string },
): Promise<HasilGanti> {
  const waktu = new Date().toISOString();
  const { data: c1, error: e1 } = await sb
    .from("sampel_lapangan")
    .update({ menggantikan_sampel_id: p.utama.sampel_id, tugas_id: p.utama.tugas_id ?? p.cadangan.tugas_id, updated_at: waktu })
    .eq("sampel_id", p.cadangan.sampel_id)
    .eq("kegiatan_id", p.kegiatanId)
    .eq("jenis_sampel", "CADANGAN")
    .eq("status_sampel", "BELUM")
    .is("menggantikan_sampel_id", null)
    .select("sampel_id");
  if (e1) {
    console.error("[sampel ganti cadangan]", e1.message);
    return { ok: false, status: 500, pesan: "Gagal mengganti sampel." };
  }
  if (!c1?.length) return { ok: false, status: 409, pesan: "Sampel cadangan itu baru saja dipakai. Muat ulang daftar." };

  const { data: u1, error: e2 } = await sb
    .from("sampel_lapangan")
    .update({ status_sampel: "DIGANTI", alasan_non_respon: p.alasan, updated_at: waktu })
    .eq("sampel_id", p.utama.sampel_id)
    .eq("kegiatan_id", p.kegiatanId)
    .eq("jenis_sampel", "UTAMA")
    .in("status_sampel", ["BELUM", "NON_RESPON"])
    .select("sampel_id");
  if (e2 || !u1?.length) {
    const { error: er } = await sb
      .from("sampel_lapangan")
      .update({ menggantikan_sampel_id: null, tugas_id: p.cadangan.tugas_id, updated_at: waktu })
      .eq("sampel_id", p.cadangan.sampel_id)
      .eq("menggantikan_sampel_id", p.utama.sampel_id);
    if (er) console.error("[sampel ganti rollback]", er.message);
    if (e2) {
      console.error("[sampel ganti utama]", e2.message);
      return { ok: false, status: 500, pesan: "Gagal mengganti sampel." };
    }
    return { ok: false, status: 409, pesan: "Status sampel utama berubah. Muat ulang daftar." };
  }
  return { ok: true };
}

async function batalGanti(sb: Klien, kegiatanId: string, utama: BarisSampel, opsi: { hanyaAlih?: boolean } = {}): Promise<HasilGanti> {
  const { data, error } = await sb
    .from("sampel_lapangan")
    .select("sampel_id, status_sampel, dialihkan_dari_tugas_id")
    .eq("kegiatan_id", kegiatanId)
    .eq("menggantikan_sampel_id", utama.sampel_id);
  if (error) throw new Error(error.message);
  const pengganti = (data ?? []) as { sampel_id: string; status_sampel: string; dialihkan_dari_tugas_id: string | null }[];
  // P5.4b: Pengawas hanya boleh membatalkan penggantian yang berupa pengalihan.
  if (opsi.hanyaAlih && (pengganti.length === 0 || pengganti.some((x) => !x.dialihkan_dari_tugas_id))) {
    return { ok: false, status: 403, pesan: "Anda hanya dapat membatalkan pengalihan sampel." };
  }
  const tolak = periksaBatalGanti(pengganti);
  if (tolak) return { ok: false, status: 409, pesan: tolak };

  const waktu = new Date().toISOString();
  const idPengganti = pengganti.map((x) => x.sampel_id);
  if (idPengganti.length > 0) {
    const { error: e1 } = await sb
      .from("sampel_lapangan")
      .update({ menggantikan_sampel_id: null, dialihkan_dari_tugas_id: null, updated_at: waktu })
      .in("sampel_id", idPengganti)
      .in("status_sampel", ["BELUM", "TIDAK_DIGUNAKAN"]);
    if (e1) {
      console.error("[sampel batal ganti cadangan]", e1.message);
      return { ok: false, status: 500, pesan: "Gagal membatalkan penggantian." };
    }
  }
  const { data: u1, error: e2 } = await sb
    .from("sampel_lapangan")
    .update({ status_sampel: "BELUM", alasan_non_respon: null, updated_at: waktu })
    .eq("sampel_id", utama.sampel_id)
    .eq("status_sampel", "DIGANTI")
    .select("sampel_id");
  if (e2 || !u1?.length) {
    if (idPengganti.length > 0) {
      for (const x of pengganti) {
        const { error: er } = await sb
          .from("sampel_lapangan")
          .update({ menggantikan_sampel_id: utama.sampel_id, dialihkan_dari_tugas_id: x.dialihkan_dari_tugas_id })
          .eq("sampel_id", x.sampel_id);
        if (er) console.error("[sampel batal ganti rollback]", er.message);
      }
    }
    if (e2) {
      console.error("[sampel batal ganti utama]", e2.message);
      return { ok: false, status: 500, pesan: "Gagal membatalkan penggantian." };
    }
    return { ok: false, status: 409, pesan: "Status sampel berubah. Muat ulang daftar." };
  }
  return { ok: true };
}

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const sesi = await ambilSesi();
  if ("res" in sesi) return sesi.res;
  if (!RE_UUID.test(id)) return galat("Kegiatan tidak ditemukan.", 404);

  try {
    const k = await getKegiatanHak(sesi.userId, id);
    if (!k) return galat("Kegiatan tidak ditemukan.", 404);
    if (k.isViewer) return galat("Akses ditolak. Viewer hanya dapat melihat.", 403); // P5.3b
    if (k.kegiatan.tipe_kegiatan !== "LAPANGAN") return galat("Sampel lapangan hanya untuk kegiatan Lapangan.", 409);
    if (k.kegiatan.status_kegiatan === "ARSIP") return galat("Kegiatan sudah diarsipkan (hanya-lihat).", 409);

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return galat("Isi permintaan harus JSON.", 400);
    }
    const aksi = String(((body ?? {}) as Record<string, unknown>).aksi ?? "").toUpperCase();
    if (!["STATUS", "GANTI", "BATAL_GANTI", "ALIHKAN", "HABIS_CADANGAN"].includes(aksi)) {
      return galat('aksi harus "STATUS", "GANTI", "BATAL_GANTI", "ALIHKAN", atau "HABIS_CADANGAN".', 400);
    }

    const sb = getSupabaseAdmin();
    const c = await bangunKonteks(sb, sesi.userId, id, k);
    // P5.3a: Supervisi hanya-lihat atas sampel (Aturan 17).
    if (c.hanyaLihat) return galat("Supervisi hanya dapat melihat, tidak dapat mengubah sampel.", 403);
    const muat = async (sampelId: string): Promise<BarisSampel | null> => {
      const { data, error } = await sb.from("sampel_lapangan").select(KOLOM_SAMPEL).eq("sampel_id", sampelId).eq("kegiatan_id", id).maybeSingle();
      if (error) throw new Error(error.message);
      return (data as BarisSampel | null) ?? null;
    };
    const boleh = (s: BarisSampel) => bolehUbahSampel({ arsip: c.arsip, pengelola: c.pengelola, tugasSaya: c.tugasSaya, tugasIdSampel: s.tugas_id });

    if (aksi === "ALIHKAN") {
      const m = periksaMode(k.kegiatan.mode_cadangan);
      if (m) return galat(m, 409);
      const v = validateAlihkanInput(body);
      if (!v.ok) return galat(v.errors.join(" "), 422);
      const utama = await muat(v.data.utama_id);
      const cadangan = await muat(v.data.cadangan_id);
      if (!utama || !cadangan) return galat("Sampel tidak ditemukan.", 404);
      const pelaksana = tentukanPelaksana({ pengelola: c.pengelola, tugasSaya: c.tugasSaya, tugasBinaan: c.tugasBinaan, tugasIdUtama: utama.tugas_id });
      if (pelaksana === "LAIN" && !c.lihatSemua) return galat("Sampel tidak ditemukan.", 404);
      // P5.3a (Aturan 19a): pelaksana tidak boleh pemilik sampel utamanya sendiri.
      const pemilikUtama = utama.tugas_id !== null && c.tugasSaya.has(utama.tugas_id);
      const tolak = periksaAlihkan(utama, cadangan, { mode: k.kegiatan.mode_cadangan, pelaksana, pemilikUtama });
      if (tolak) return galat(tolak, !pemilikUtama && (pelaksana === "PENGELOLA" || pelaksana === "PENGAWAS") ? 409 : 403);
      const h = await alihkanSlot(sb, { kegiatanId: id, utama, cadangan });
      if (!h.ok) return galat(h.pesan, h.status);
      catatAudit(req, { userId: sesi.userId, aksi: "SAMPEL_ALIHKAN", entitas: "sampel_lapangan", entitasId: utama.sampel_id, kegiatanId: id, ringkasan: "Alihkan sampel", metadata: null });
      return NextResponse.json({ ok: true, aksi, utama_id: utama.sampel_id, cadangan_id: cadangan.sampel_id });
    }

    if (aksi === "HABIS_CADANGAN") {
      const m = periksaMode(k.kegiatan.mode_cadangan);
      if (m) return galat(m, 409);
      const v = validateHabisCadanganInput(body);
      if (!v.ok) return galat(v.errors.join(" "), 422);
      if (c.tugasSaya.size === 0) return galat("Hanya Petugas yang dapat menandai cadangan habis.", 403);
      const h = await tandaiHabisCadangan(sb, c, k);
      if (!h.ok) return galat(h.pesan, h.status);
      catatAudit(req, { userId: sesi.userId, aksi: "SAMPEL_HABIS_CADANGAN", entitas: "sampel_lapangan", entitasId: null, kegiatanId: id, ringkasan: "Tandai cadangan habis", metadata: null });
      return NextResponse.json({ ok: true, aksi, ditandai: h.ditandai });
    }

    if (aksi === "STATUS") {
      const v = validateStatusInput(body);
      if (!v.ok) return galat(v.errors.join(" "), 422);
      const s = await muat(v.data.sampel_id);
      if (!s || !(c.lihatSemua || c.tugasSaya.has(s.tugas_id ?? ""))) return galat("Sampel tidak ditemukan.", 404);
      if (!boleh(s)) return galat("Anda tidak berhak mengubah sampel ini.", 403);
      const tolak = periksaUbahStatus(s);
      if (tolak) return galat(tolak, 409);

      // P5.2: BERHASIL pada kegiatan wajib foto butuh >= 1 foto.
      if (v.data.status === "BERHASIL" && k.kegiatan.wajib_foto_sampel) {
        const { count, error: eFoto } = await sb.from("sampel_foto").select("foto_id", { count: "exact", head: true }).eq("sampel_id", s.sampel_id);
        if (eFoto) {
          console.error("[sampel PATCH foto]", eFoto.message);
          return galat("Gagal memeriksa foto sampel.", 500);
        }
        const tolakFoto = periksaBerhasilButuhFoto(true, count ?? 0);
        if (tolakFoto) return galat(tolakFoto, 409);
      }

      const perubahan: Record<string, unknown> = {
        status_sampel: v.data.status,
        alasan_non_respon: v.data.alasan_non_respon,
        updated_at: new Date().toISOString(),
      };
      if (v.data.catatan_petugas !== undefined) perubahan.catatan_petugas = v.data.catatan_petugas;
      else if (v.data.status !== "NON_RESPON" && punyaPenandaHabis(s.catatan_petugas)) perubahan.catatan_petugas = hapusPenandaHabis(s.catatan_petugas); // P5.4b
      const { data, error } = await sb
        .from("sampel_lapangan")
        .update(perubahan)
        .eq("sampel_id", s.sampel_id)
        .eq("status_sampel", s.status_sampel)
        .select("sampel_id");
      if (error) {
        console.error("[sampel PATCH status]", error.message);
        return galat("Gagal menyimpan status sampel.", 500);
      }
      if (!data?.length) return galat("Status sampel baru saja berubah. Muat ulang daftar.", 409);
      return NextResponse.json({ ok: true, aksi, status_sampel: v.data.status });
    }

    if (aksi === "GANTI") {
      const v = validateGantiInput(body);
      if (!v.ok) return galat(v.errors.join(" "), 422);
      const utama = await muat(v.data.utama_id);
      const cadangan = await muat(v.data.cadangan_id);
      if (!utama || !cadangan || !(c.lihatSemua || c.tugasSaya.has(utama.tugas_id ?? ""))) return galat("Sampel tidak ditemukan.", 404);
      if (!boleh(utama)) return galat("Anda tidak berhak mengubah sampel ini.", 403);
      if (!(c.lihatSemua || cadangan.tugas_id === null || c.tugasSaya.has(cadangan.tugas_id))) {
        return galat("Sampel cadangan itu milik petugas lain.", 403);
      }
      const tolak = periksaGanti(utama, cadangan);
      if (tolak) return galat(tolak, 409);
      // P5.4b: pada GLOBAL_KAB, GANTI tidak boleh menimpa tugas_id cadangan milik petugas lain (pakai ALIHKAN).
      if (c.modeGlobal && cadangan.tugas_id !== null && utama.tugas_id !== null && cadangan.tugas_id !== utama.tugas_id) {
        return galat("Cadangan itu milik petugas lain. Gunakan pengalihan sampel.", 409);
      }
      const h = await replaceUtamaWithCadangan(sb, { kegiatanId: id, utama, cadangan, alasan: v.data.alasan });
      if (!h.ok) return galat(h.pesan, h.status);
      catatAudit(req, { userId: sesi.userId, aksi: "SAMPEL_GANTI", entitas: "sampel_lapangan", entitasId: utama.sampel_id, kegiatanId: id, ringkasan: "Ganti sampel dengan cadangan", metadata: null });
      return NextResponse.json({ ok: true, aksi, utama_id: utama.sampel_id, cadangan_id: cadangan.sampel_id });
    }

    // BATAL_GANTI
    const v = validateBatalGantiInput(body);
    if (!v.ok) return galat(v.errors.join(" "), 422);
    const utama = await muat(v.data.utama_id);
    const pengawasAlih = c.modeGlobal && !c.pengelola && utama !== null && utama.tugas_id !== null && c.tugasBinaan.has(utama.tugas_id) && !c.tugasSaya.has(utama.tugas_id);
    if (!utama || !(c.lihatSemua || c.tugasSaya.has(utama.tugas_id ?? "") || pengawasAlih)) return galat("Sampel tidak ditemukan.", 404);
    if (!boleh(utama) && !pengawasAlih) return galat("Anda tidak berhak mengubah sampel ini.", 403);
    if (!bisaBatalGanti(utama)) return galat("Sampel ini tidak sedang berstatus diganti.", 409);
    const h = await batalGanti(sb, id, utama, { hanyaAlih: !boleh(utama) });
    if (!h.ok) return galat(h.pesan, h.status);
    catatAudit(req, { userId: sesi.userId, aksi: "SAMPEL_BATAL_GANTI", entitas: "sampel_lapangan", entitasId: utama.sampel_id, kegiatanId: id, ringkasan: "Batalkan ganti/alih sampel", metadata: null });
    return NextResponse.json({ ok: true, aksi, utama_id: utama.sampel_id });
  } catch (e) {
    console.error("[sampel PATCH]", e);
    return galat("Terjadi kesalahan saat memperbarui sampel.", 500);
  }
}
