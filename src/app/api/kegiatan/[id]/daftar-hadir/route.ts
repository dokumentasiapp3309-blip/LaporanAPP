import { NextRequest, NextResponse } from "next/server";
import { getKegiatanHak, requireSession } from "@/lib/auth";
import { pastikanSubfolder, pesanGalatDrive } from "@/lib/drive";
import { renderDocFromTemplate } from "@/lib/docgen";
import { pengambilField } from "@/lib/data-field-dokumen";
import { rakitDokumen } from "@/lib/field-dokumen";
import { getSupabaseAdmin } from "@/lib/supabase";
import { tautanBerkas } from "@/lib/berkas";
import { ambilSemua, idPengguna, potong } from "@/lib/supabase-util";
import { formatTanggalKegiatan } from "@/lib/format-tanggal";
import { RE_UUID, bersihkanNamaFile } from "@/lib/validators";
import { kolomPetugas, type OrangKolom, type TugasKolom } from "@/lib/kolom-petugas";
import { catatAudit } from "@/lib/audit";

/**
 * P3.3 — Daftar Hadir (template Google Docs kode DAFTAR_HADIR).
 *  GET  -> data untuk panel: kegiatan, hak, template_siap, users (nama+jabatan saja), default_peserta_ids, petugas_ids, panitia_ids, sesi
 *  POST -> { mode: "KOSONG", jumlah_baris? } | { mode: "TERISI", peserta_ids[] }, + { kategori?, sesi_id? }
 *          TERISI boleh membawa jabatan { user_id: teks } -> mengganti {{status_tugas}} orang itu (tidak disimpan).
 *  11.3: tanggal, lokasi, {{gelombang}}, {{kelas}} dari sesi; sesi kosong = mengikuti kegiatan.
 * Hasil disimpan di sub-folder Drive "1 - Pelatihan" (evaluasi: "3 - Lapangan"), tidak dicatat di DB.
 */

const KODE_TEMPLATE = "DAFTAR_HADIR";
const BARIS_KOSONG_DEFAULT = 30;
const BARIS_KOSONG_MAKS = 100;
const PESERTA_MAKS = 300;
const USERS_MAKS = 3000;

/** Urutan Daftar Hadir: status tugas (Pendataan, Pengawasan, Supervisi), lalu Mitra, ASN, lalu nama. */
/** Tanda tangan selang-seling: nomor ganjil di kolom kiri, genap di kolom kanan. */
const TITIK_TTD = " . . . . . . . . . .";
const barisTtd = (rows: Record<string, string>[]) =>
  rows.map((row, i) => {
    const teks = `${i + 1}${TITIK_TTD}`;
    return { ...row, ttd_kiri: i % 2 === 0 ? teks : "", ttd_kanan: i % 2 === 0 ? "" : teks };
  });

const URUTAN_TUGAS = ["PENDATAAN", "PENGAWASAN", "SUPERVISI"];
const URUTAN_PEGAWAI = ["MITRA", "ASN"];
const rankDari = (daftar: string[], nilai: string | null | undefined) => {
  const i = daftar.indexOf(String(nilai ?? "").toUpperCase());
  return i === -1 ? daftar.length : i;
};

interface KegRow {
  kegiatan_id: string;
  kode_kegiatan: string;
  nama_kegiatan: string;
  tahun_anggaran: number;
  tgl_mulai: string;
  tgl_selesai: string;
  lokasi_pelatihan: string;
  ketua_tim_id: string | null;
  status_kegiatan: string;
  folder_drive_id: string | null;
}

async function sesiAtauGalat(): Promise<{ userId: string } | NextResponse> {
  try {
    const sesi = await requireSession();
    const userId = idPengguna(sesi);
    if (!userId) return NextResponse.json({ ok: false, error: "Sesi tidak valid." }, { status: 401 });
    return { userId };
  } catch (e) {
    const pesan = e instanceof Error ? e.message : "";
    if (pesan === "MUST_CHANGE_PASSWORD") {
      return NextResponse.json({ ok: false, error: "Anda harus mengganti password terlebih dahulu." }, { status: 403 });
    }
    return NextResponse.json({ ok: false, error: "Sesi berakhir. Silakan login ulang." }, { status: 401 });
  }
}

async function bacaKegiatan(id: string): Promise<KegRow | null> {
  const { data, error } = await getSupabaseAdmin()
    .from("kegiatan")
    .select("kegiatan_id, kode_kegiatan, nama_kegiatan, tahun_anggaran, tgl_mulai, tgl_selesai, lokasi_pelatihan, ketua_tim_id, status_kegiatan, folder_drive_id")
    .eq("kegiatan_id", id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return (data as KegRow | null) ?? null;
}

interface SesiRow {
  sesi_id: string;
  jenis_pertemuan_id: string;
  kategori: "PELATIHAN" | "EVALUASI";
  gelombang: string;
  kelas: string;
  lokasi: string;
  tgl_mulai: string | null;
  tgl_selesai: string | null;
}

async function bacaSesi(kegiatanId: string, adaPelatihan: boolean): Promise<SesiRow[]> {
  const { data, error } = await getSupabaseAdmin()
    .from("sesi")
    .select("sesi_id, jenis_pertemuan_id, kategori, gelombang, kelas, lokasi, tgl_mulai, tgl_selesai")
    .eq("kegiatan_id", kegiatanId)
    .order("created_at")
    .order("sesi_id");
  if (error) throw new Error(error.message);
  return ((data ?? []) as SesiRow[]).filter((x) => x.kategori !== "PELATIHAN" || adaPelatihan);
}

async function idTemplate(): Promise<string | null> {
  const { data, error } = await getSupabaseAdmin()
    .from("master_template_doc")
    .select("google_doc_id")
    .eq("kode_template", KODE_TEMPLATE)
    .eq("is_aktif", true)
    .limit(1);
  if (error) throw new Error(error.message);
  const id = (data as { google_doc_id: string }[] | null)?.[0]?.google_doc_id;
  return id ? String(id) : null;
}

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const s = await sesiAtauGalat();
  if (s instanceof NextResponse) return s;
  if (!RE_UUID.test(id)) return NextResponse.json({ ok: false, error: "Kegiatan tidak ditemukan." }, { status: 404 });

  try {
    const hak = await getKegiatanHak(s.userId, id);
    if (!hak) return NextResponse.json({ ok: false, error: "Kegiatan tidak ditemukan." }, { status: 404 });
    const keg = await bacaKegiatan(id);
    if (!keg) return NextResponse.json({ ok: false, error: "Kegiatan tidak ditemukan." }, { status: 404 });

    // Kartu mandiri disembunyikan bila sesi pelatihan sudah ada: tidak perlu memuat pengguna.
    if (req.nextUrl.searchParams.has("kartu") && (await bacaSesi(id, !!hak.kegiatan.ada_pelatihan)).some((x) => x.kategori === "PELATIHAN")) {
      return NextResponse.json({ sembunyi: true });
    }

    const sb = getSupabaseAdmin();
    const bisaUbah = !!hak.hak.bisaUbah && keg.status_kegiatan !== "ARSIP";

    let users: { user_id: string; nama_lengkap: string; jabatan: string; status_pegawai: string }[] = [];
    let defaultIds: string[] = [];
    let petugasIds: string[] = [];
    let panitiaIds: string[] = [];
    let daftarSesi: { sesi_id: string; kategori: string; label: string; peserta_ids: string[] }[] = [];
    if (bisaUbah) {
      const [semuaUser, roles, tugas] = await Promise.all([
        ambilSemua<(typeof users)[number]>((a, b) =>
          sb.from("users").select("user_id, nama_lengkap, jabatan, status_pegawai").eq("is_aktif", true).order("nama_lengkap").order("user_id").range(a, b),
        ),
        ambilSemua<{ user_id: string }>((a, b) =>
          sb.from("kegiatan_role").select("user_id").eq("kegiatan_id", id).order("id").range(a, b),
        ),
        ambilSemua<{ user_id: string; pengawas_id: string | null }>((a, b) =>
          sb.from("penugasan_petugas").select("user_id, pengawas_id").eq("kegiatan_id", id).order("tugas_id").range(a, b),
        ),
      ]);
      users = semuaUser.slice(0, USERS_MAKS);
      const tim = new Set<string>();
      if (keg.ketua_tim_id) tim.add(keg.ketua_tim_id);
      for (const r of roles) tim.add(r.user_id);
      for (const t of tugas) {
        tim.add(t.user_id);
        if (t.pengawas_id) tim.add(t.pengawas_id);
      }
      const aktif = new Set(users.map((u) => u.user_id));
      defaultIds = Array.from(tim).filter((x) => aktif.has(x));
      petugasIds = Array.from(new Set(tugas.map((t) => t.user_id))).filter((x) => aktif.has(x));
      const petugasSet = new Set(petugasIds);
      // Panitia = Ketua Tim / Operator yang tidak punya penugasan.
      panitiaIds = Array.from(new Set([keg.ketua_tim_id, ...roles.map((r) => r.user_id)])).filter(
        (x): x is string => !!x && aktif.has(x) && !petugasSet.has(x),
      );

      const baris = await bacaSesi(id, !!hak.kegiatan.ada_pelatihan);
      if (baris.length) {
        const { data: jenis, error } = await sb.from("jenis_pertemuan").select("jenis_pertemuan_id, nama");
        if (error) throw new Error(error.message);
        const namaJenis = new Map((jenis ?? []).map((j) => [j.jenis_pertemuan_id as string, j.nama as string]));
        const peserta = await ambilSemua<{ sesi_id: string; user_id: string }>((a, b) =>
          sb.from("sesi_peserta").select("sesi_id, user_id").eq("kegiatan_id", id).order("sesi_id").order("user_id").range(a, b),
        );
        // Hanya peserta yang masih punya penugasan.
        const petugas = new Set(tugas.map((t) => t.user_id));
        daftarSesi = baris.map((x) => ({
          sesi_id: x.sesi_id,
          kategori: x.kategori,
          label: [
            namaJenis.get(x.jenis_pertemuan_id),
            x.gelombang && `Gelombang ${x.gelombang}`,
            x.kelas && `Kelas ${x.kelas}`,
            x.lokasi,
            x.tgl_mulai && formatTanggalKegiatan(x.tgl_mulai, x.tgl_selesai ?? x.tgl_mulai),
          ].filter(Boolean).join(", "),
          peserta_ids: peserta
            .filter((p) => p.sesi_id === x.sesi_id && petugas.has(p.user_id) && aktif.has(p.user_id))
            .map((p) => p.user_id),
        }));
      }
    }

    const templ = await idTemplate();
    return NextResponse.json({
      kegiatan: {
        kegiatan_id: keg.kegiatan_id,
        kode_kegiatan: keg.kode_kegiatan,
        nama_kegiatan: keg.nama_kegiatan,
        status_kegiatan: keg.status_kegiatan,
      },
      hak: { bisaUbah },
      template_siap: !!templ,
      maks_peserta: PESERTA_MAKS,
      baris_kosong: { default: BARIS_KOSONG_DEFAULT, maks: BARIS_KOSONG_MAKS },
      users,
      default_peserta_ids: defaultIds,
      sesi: daftarSesi,
      petugas_ids: petugasIds,
      panitia_ids: panitiaIds,
    });
  } catch (e) {
    console.error("[daftar-hadir GET]", e);
    return NextResponse.json({ ok: false, error: "Gagal memuat data daftar hadir." }, { status: 500 });
  }
}

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const s = await sesiAtauGalat();
  if (s instanceof NextResponse) return s;
  if (!RE_UUID.test(id)) return NextResponse.json({ ok: false, error: "Kegiatan tidak ditemukan." }, { status: 404 });

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let body: any = null;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Body harus berupa JSON." }, { status: 422 });
  }
  const mode = body?.mode;
  if (mode !== "KOSONG" && mode !== "TERISI") {
    return NextResponse.json({ ok: false, error: "Mode harus KOSONG atau TERISI." }, { status: 422 });
  }

  let jumlahBaris = BARIS_KOSONG_DEFAULT;
  let pesertaIds: string[] = [];
  if (mode === "KOSONG") {
    if (body.jumlah_baris !== undefined && body.jumlah_baris !== null && body.jumlah_baris !== "") {
      const n = Number(body.jumlah_baris);
      if (!Number.isInteger(n) || n < 1 || n > BARIS_KOSONG_MAKS) {
        return NextResponse.json({ ok: false, error: `Jumlah baris harus bilangan bulat 1–${BARIS_KOSONG_MAKS}.` }, { status: 422 });
      }
      jumlahBaris = n;
    }
  } else {
    const arr = Array.isArray(body.peserta_ids) ? (body.peserta_ids as unknown[]) : [];
    pesertaIds = Array.from(new Set(arr.map((x) => String(x))));
    if (pesertaIds.length === 0) return NextResponse.json({ ok: false, error: "Pilih minimal 1 peserta." }, { status: 422 });
    if (pesertaIds.length > PESERTA_MAKS) {
      return NextResponse.json({ ok: false, error: `Maksimal ${PESERTA_MAKS} peserta per daftar hadir.` }, { status: 422 });
    }
    if (pesertaIds.some((x) => !RE_UUID.test(x))) {
      return NextResponse.json({ ok: false, error: "Ada id peserta yang tidak valid." }, { status: 422 });
    }
  }

  try {
    const hak = await getKegiatanHak(s.userId, id);
    if (!hak) return NextResponse.json({ ok: false, error: "Kegiatan tidak ditemukan." }, { status: 404 });
    const keg = await bacaKegiatan(id);
    if (!keg) return NextResponse.json({ ok: false, error: "Kegiatan tidak ditemukan." }, { status: 404 });
    if (keg.status_kegiatan === "ARSIP") {
      return NextResponse.json({ ok: false, error: "Kegiatan sudah diarsipkan (hanya-lihat)." }, { status: 409 });
    }
    if (!hak.hak.bisaUbah) {
      return NextResponse.json({ ok: false, error: "Anda tidak berhak membuat daftar hadir kegiatan ini." }, { status: 403 });
    }

    const kategori = body.kategori === "EVALUASI" ? "EVALUASI" : "PELATIHAN";
    const pilihanSesi = (await bacaSesi(id, !!hak.kegiatan.ada_pelatihan)).filter((x) => x.kategori === kategori);
    const dipilih = body.sesi_id
      ? pilihanSesi.find((x) => x.sesi_id === body.sesi_id)
      : pilihanSesi.length === 1 ? pilihanSesi[0] : undefined;
    if (!dipilih && (body.sesi_id || kategori === "EVALUASI" || pilihanSesi.length > 1)) {
      return NextResponse.json({ ok: false, error: "Pilih sesi. Bila daftar sesi sudah berubah, muat ulang halaman." }, { status: 422 });
    }

    const templateId = await idTemplate();
    if (!templateId) {
      return NextResponse.json(
        { ok: false, error: `Template ${KODE_TEMPLATE} belum diisi Admin (menu Template & Upload).` },
        { status: 409 },
      );
    }

    // Baris tabel: kosong = baris bernomor tanpa isi; terisi = peserta urut status tugas, Mitra/ASN, lalu nama.
    let rows: Record<string, string>[] = [];
    if (mode === "KOSONG") {
      rows = Array.from({ length: jumlahBaris }, () => ({ nama: "" }));
    } else {
      const sb = getSupabaseAdmin();
      const ditemukan: (OrangKolom & { user_id: string; status_pegawai: string })[] = [];
      for (const bagian of potong(pesertaIds, 100)) {
        const { data, error } = await sb
          .from("users")
          .select("user_id, id_pegawai, nama_lengkap, pangkat, golongan, jabatan, status_pegawai")
          .in("user_id", bagian);
        if (error) throw new Error(error.message);
        ditemukan.push(...((data ?? []) as typeof ditemukan));
      }
      if (ditemukan.length !== pesertaIds.length) {
        return NextResponse.json({ ok: false, error: "Sebagian peserta tidak ditemukan. Muat ulang halaman lalu coba lagi." }, { status: 422 });
      }
      // Penugasan per peserta di kegiatan ini (bila bertugas ganda, dipakai yang paling awal urutannya).
      const tugas = await ambilSemua<TugasKolom & { user_id: string }>((a, b) =>
        sb
          .from("penugasan_petugas")
          .select("user_id, status_tugas, uraian_kegiatan, tgl_mulai_tugas, tgl_selesai_tugas, kec_id, desa_id")
          .eq("kegiatan_id", id)
          .order("tugas_id")
          .range(a, b),
      );
      const tugasOrang = new Map<string, TugasKolom>();
      for (const tg of tugas) {
        const lama = tugasOrang.get(tg.user_id);
        if (!lama || rankDari(URUTAN_TUGAS, tg.status_tugas) < rankDari(URUTAN_TUGAS, lama.status_tugas)) tugasOrang.set(tg.user_id, tg);
      }
      const rt = (uid: string) => rankDari(URUTAN_TUGAS, tugasOrang.get(uid)?.status_tugas);
      ditemukan.sort(
        (p, q) =>
          rt(p.user_id) - rt(q.user_id) ||
          rankDari(URUTAN_PEGAWAI, p.status_pegawai) - rankDari(URUTAN_PEGAWAI, q.status_pegawai) ||
          p.nama_lengkap.localeCompare(q.nama_lengkap, "id"),
      );

      // Peserta tanpa penugasan: Ketua Tim, atau Operator ("Panitia").
      const peran = await ambilSemua<{ user_id: string; peran: string }>((a, b) =>
        sb.from("kegiatan_role").select("user_id, peran").eq("kegiatan_id", id).order("id").range(a, b),
      );
      const peranTanpaTugas = (uid: string) => {
        const milik = peran.filter((x) => x.user_id === uid).map((x) => x.peran);
        if (uid === keg.ketua_tim_id || milik.includes("KETUA_TIM")) return "Ketua Tim";
        return milik.includes("OPERATOR") ? "Panitia" : "";
      };

      const kecNama = new Map<string, string>();
      const desaNama = new Map<string, string>();
      const idUnik = (nilai: (string | null | undefined)[]) => Array.from(new Set(nilai.filter((x): x is string => !!x)));
      for (const bagian of potong(idUnik(tugas.map((t) => t.kec_id)), 100)) {
        const { data, error } = await sb.from("master_kecamatan").select("kec_id, nama_kec").in("kec_id", bagian);
        if (error) throw new Error(error.message);
        for (const k of (data ?? []) as { kec_id: string; nama_kec: string }[]) kecNama.set(k.kec_id, k.nama_kec);
      }
      for (const bagian of potong(idUnik(tugas.map((t) => t.desa_id)), 100)) {
        const { data, error } = await sb.from("master_desa").select("desa_id, nama_desa").in("desa_id", bagian);
        if (error) throw new Error(error.message);
        for (const d of (data ?? []) as { desa_id: string; nama_desa: string }[]) desaNama.set(d.desa_id, d.nama_desa);
      }

      rows = ditemukan.map((u) => {
        const kolom = kolomPetugas(u, tugasOrang.get(u.user_id) ?? null, { kecNama, desaNama }, peranTanpaTugas(u.user_id));
        const isian = body.jabatan?.[u.user_id];
        const manual = typeof isian === "string" ? isian.trim().slice(0, 50) : "";
        return manual ? { ...kolom, status_tugas: manual } : kolom;
      });
    }

    // Folder Drive kegiatan (dibuat bila belum ada, lalu disimpan).
    let folderId: string;
    try {
      const peta = await pastikanSubfolder(
        {
          tahunAnggaran: keg.tahun_anggaran,
          kodeKegiatan: keg.kode_kegiatan,
          namaKegiatan: keg.nama_kegiatan,
          kegiatanFolderId: keg.folder_drive_id ?? undefined,
        },
        kategori === "EVALUASI" ? "lapangan" : "pelatihan",
      );
      folderId = peta.subfolderId;
      if (peta.kegiatanFolderId !== keg.folder_drive_id) {
        const { error } = await getSupabaseAdmin().from("kegiatan").update({ folder_drive_id: peta.kegiatanFolderId }).eq("kegiatan_id", id);
        if (error) console.error("[daftar-hadir] simpan folder_drive_id:", error.message);
      }
    } catch (e) {
      console.error("[daftar-hadir] drive", e);
      return NextResponse.json({ ok: false, error: pesanGalatDrive(e, "Gagal menyiapkan folder Google Drive.") }, { status: 502 });
    }

    const tandaSesi = dipilih
      ? [dipilih.gelombang && `Gel ${dipilih.gelombang}`, dipilih.kelas && `Kelas ${dipilih.kelas}`, dipilih.lokasi].filter(Boolean).join(" ")
      : "";
    const namaBerkas = bersihkanNamaFile(
      [`Daftar Hadir ${mode === "KOSONG" ? "Kosong" : "Terisi"}`, keg.kode_kegiatan, kategori === "EVALUASI" ? "Evaluasi" : "", tandaSesi]
        .filter(Boolean)
        .join(" - "),
      "Daftar Hadir",
    );
    const fieldUntuk = pengambilField(getSupabaseAdmin(), id);
    let hasil;
    try {
      hasil = await renderDocFromTemplate({
        templateId,
        outName: namaBerkas,
        folderId,
        ...rakitDokumen({ ...(await fieldUntuk(templateId)), tables: [{ marker: "nama", rows: barisTtd(rows), ulangHeader: true }], khusus: {
          nama_kegiatan: keg.nama_kegiatan,
          tgl_kegiatan: dipilih?.tgl_mulai
            ? formatTanggalKegiatan(dipilih.tgl_mulai, dipilih.tgl_selesai ?? dipilih.tgl_mulai)
            : formatTanggalKegiatan(keg.tgl_mulai, keg.tgl_selesai),
          lokasi_pelatihan: dipilih?.lokasi || keg.lokasi_pelatihan,
          gelombang: dipilih?.gelombang ?? "",
          kelas: dipilih?.kelas ?? "",
        } }),
      });
    } catch (e) {
      console.error("[daftar-hadir] docgen", e);
      return NextResponse.json(
        { ok: false, error: pesanGalatDrive(e, "Gagal membuat dokumen dari template. Pastikan ID template benar dan dapat diakses akun Drive penyimpan.") },
        { status: 502 },
      );
    }

    const peringatan: string[] = [];
    if (hasil.tabelTidakDitemukan?.length) {
      peringatan.push("Tabel peserta tidak ditemukan di template (baris template harus memuat {{nama}}). Periksa template DAFTAR_HADIR.");
    }
    // Hanya kunci inti Daftar Hadir; field terpadu yang tidak dipakai template tidak diperingatkan.
    const hilang = (hasil.placeholderTidakDitemukan ?? []).filter((k) => ["nama_kegiatan", "tgl_kegiatan", "lokasi_pelatihan"].includes(k));
    if (hilang.length) {
      peringatan.push(`Placeholder tidak ditemukan di template: ${hilang.join(", ")}.`);
    }

    catatAudit(req, { userId: s.userId, aksi: "DAFTAR_HADIR_BUAT", entitas: "kegiatan", entitasId: null, kegiatanId: id, ringkasan: "Buat daftar hadir", metadata: { mode, baris: rows.length } });
    return NextResponse.json({
      ok: true,
      mode,
      jumlah_baris: rows.length,
      nama_berkas: namaBerkas,
      pdf_url: tautanBerkas(s.userId, hasil.pdfId),
      docx_url: tautanBerkas(s.userId, hasil.docxId),
      peringatan,
    });
  } catch (e) {
    console.error("[daftar-hadir POST]", e);
    return NextResponse.json({ ok: false, error: "Gagal membuat daftar hadir." }, { status: 500 });
  }
}