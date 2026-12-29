import { NextResponse } from "next/server";
import { bolehKegiatanDesktop, getKegiatanHak, requireSession, type SessionUser } from "@/lib/auth";
import { pastikanSubfolder, pesanGalatDrive, subfolderKeyByTahap, trashDriveFile, uploadFileToDrive } from "@/lib/drive";
import { labelSesi } from "@/lib/progres";
import { getSupabaseAdmin } from "@/lib/supabase";
import { tautanBerkas, tautanDariUrlDrive } from "@/lib/berkas";
import { isiBerkasCocok, PESAN_ISI_TIDAK_COCOK,
  DOKUMEN_MAX_BYTES,
  DOKUMEN_MAX_PER_JENIS,
  RE_UUID,
  TAHAP_MAX,
  TAHAP_MIN,
  bersihkanNamaFile,
  ekstensiFile,
  mimeDariEkstensi,
  periksaFileUpload,
} from "@/lib/validators";
import { catatAudit } from "@/lib/audit";

/**
 * P3.2 — Dokumen kegiatan (tabel dokumen_kegiatan) sesuai daftar default Admin
 * (master_jenis_upload). File disimpan di Google Drive pada sub-folder tahap
 * kegiatan (lib/drive.ts), baris metadata di Supabase.
 *
 * GET    ?tahap=1..5 (opsional)  -> daftar jenis dokumen + file yang sudah diunggah
 * POST   multipart {file, jenis_id} -> 201 {item}
 * DELETE ?doc_id=                -> {ok, driveDihapus}
 *
 * Hak: lihat = cakupan desktop (Admin, Viewer, Ketua Tim, Operator), sama dengan halaman detail; unggah/hapus = hak.bisaUbah
 * (Admin, pembuat, Ketua Tim, Operator) dan kegiatan bukan ARSIP.
 * 11.4: tahap 1 (lebih dari satu sesi pelatihan) dan tahap 3 (ada rapat evaluasi) mengenal `sesi_id`.
 *       NULL di tahap 1 = sesi pertama; NULL di tahap 3 = dokumen umum lapangan.
 * Tanpa `export const dynamic` / segment config lain (lihat ROADMAP Bagian 10, cacheComponents).
 */

type Ctx = { params: Promise<{ id: string }> };

interface JenisRow {
  jenis_id: string;
  tipe_kegiatan: string;
  tahap: number;
  nama_dokumen: string;
  is_wajib: boolean;
  format_izin: string;
  urutan: number | null;
}

interface DokumenRow {
  doc_id: string;
  jenis_id: string | null;
  judul_file: string;
  drive_url: string | null;
  mime_type: string | null;
  uploaded_by: string | null;
  uploaded_at: string | null;
  sesi_id: string | null;
}

/** 11.4 — Sesi yang menjadi wadah unggahan pada tahap ini (urut; pertama = paling awal). */
async function sesiTahap(kegiatanId: string, kegiatan: Record<string, unknown>, tahap: number | null) {
  if (String(kegiatan.tipe_kegiatan) !== "LAPANGAN") return [];
  const kategori = tahap === 1 && kegiatan.ada_pelatihan ? "PELATIHAN" : tahap === 3 ? "EVALUASI" : null;
  if (!kategori) return [];
  const { data, error } = await getSupabaseAdmin()
    .from("sesi")
    .select("sesi_id, gelombang, kelas, lokasi, tgl_mulai, tgl_selesai")
    .eq("kegiatan_id", kegiatanId)
    .eq("kategori", kategori)
    .order("created_at")
    .order("sesi_id");
  if (error) throw new Error(error.message);
  const daftar = (data ?? []).map((s) => ({ sesi_id: String(s.sesi_id), label: labelSesi(s) }));
  // Satu sesi pelatihan = tampilan seperti biasa.
  return kategori === "PELATIHAN" && daftar.length < 2 ? [] : daftar;
}

function galat(status: number, error: string) {
  return NextResponse.json({ ok: false, error }, { status });
}

/** Sesi wajib login & sudah ganti password; kembali SessionUser atau Response galat. */
async function ambilSesi(): Promise<SessionUser | NextResponse> {
  try {
    return await requireSession();
  } catch (e) {
    const pesan = e instanceof Error ? e.message : "";
    if (pesan === "MUST_CHANGE_PASSWORD") return galat(403, "Anda wajib mengganti password terlebih dahulu.");
    return galat(401, "Sesi berakhir. Silakan login kembali.");
  }
}

/** Sesi + hak kegiatan. null id/akses -> 404 (keberadaan kegiatan tidak dibocorkan). */
async function ambilKonteks(ctx: Ctx) {
  const sesi = await ambilSesi();
  if (sesi instanceof NextResponse) return { err: sesi } as const;
  const { id } = await ctx.params;
  if (!RE_UUID.test(id)) return { err: galat(404, "Kegiatan tidak ditemukan.") } as const;
  const hasil = await getKegiatanHak(sesi.userId, id);
  if (!hasil) return { err: galat(404, "Kegiatan tidak ditemukan.") } as const;
  return { sesi, id, ...hasil } as const;
}

function tolakBilaTidakBisaUbah(kegiatan: Record<string, unknown>, bisaUbah: boolean): NextResponse | null {
  if (bisaUbah) return null;
  if (String(kegiatan.status_kegiatan) === "ARSIP") {
    return galat(409, "Kegiatan sudah diarsipkan (hanya-lihat). Dokumen tidak dapat diubah.");
  }
  return galat(403, "Anda tidak berhak mengubah dokumen kegiatan ini.");
}

export async function GET(request: Request, ctx: Ctx) {
  const k = await ambilKonteks(ctx);
  if ("err" in k) return k.err;
  const { id, kegiatan, hak } = k;

  // Dokumen kegiatan hanya untuk cakupan desktop; petugas/pengawas memakai jalur dokumen miliknya sendiri.
  if (!(await bolehKegiatanDesktop(k.sesi.userId, id))) return galat(404, "Kegiatan tidak ditemukan.");

  const tipe = String(kegiatan.tipe_kegiatan);
  const { searchParams } = new URL(request.url);
  const tahapMentah = searchParams.get("tahap");
  let tahapFilter: number | null = null;
  if (tahapMentah !== null && tahapMentah !== "") {
    const n = Number(tahapMentah);
    if (!Number.isInteger(n) || n < TAHAP_MIN || n > TAHAP_MAX) {
      return galat(422, `Tahap harus angka ${TAHAP_MIN}-${TAHAP_MAX}.`);
    }
    tahapFilter = n;
  }

  const db = getSupabaseAdmin();

  // 1) Jenis dokumen yang berlaku untuk tipe kegiatan ini (Rapat Rutin hanya Tahap 1).
  let qJenis = db
    .from("master_jenis_upload")
    .select("jenis_id, tipe_kegiatan, tahap, nama_dokumen, is_wajib, format_izin, urutan")
    .in("tipe_kegiatan", [tipe, "SEMUA"]);
  if (tipe === "RAPAT_RUTIN") qJenis = qJenis.eq("tahap", 1);
  if (tahapFilter !== null) qJenis = qJenis.eq("tahap", tahapFilter);
  // 2) File yang sudah diunggah untuk kegiatan ini.
  const qDokumen = db
    .from("dokumen_kegiatan")
    .select("doc_id, jenis_id, judul_file, drive_url, mime_type, uploaded_by, uploaded_at, sesi_id")
    .eq("kegiatan_id", id)
    .order("uploaded_at", { ascending: true });
  const qJenisUrut = qJenis
    .order("tahap", { ascending: true })
    .order("urutan", { ascending: true })
    .order("nama_dokumen", { ascending: true });

  let sesiGagal: unknown = null;
  const [{ data: jenisData, error: jenisErr }, { data: dokData, error: dokErr }, sesiList] = await Promise.all([
    qJenisUrut,
    qDokumen,
    sesiTahap(id, kegiatan, tahapFilter).catch((e: unknown) => {
      sesiGagal = e ?? new Error("sesi");
      return [] as { sesi_id: string; label: string }[];
    }),
  ]);
  if (jenisErr) {
    console.error("[dokumen GET] jenis:", jenisErr);
    return galat(500, "Gagal membaca daftar jenis dokumen.");
  }
  const jenis = (jenisData ?? []) as JenisRow[];

  if (dokErr) {
    console.error("[dokumen GET] dokumen:", dokErr);
    return galat(500, "Gagal membaca dokumen kegiatan.");
  }
  const dokumen = (dokData ?? []) as DokumenRow[];

  // 3) Jenis yang tak lagi berlaku (Admin mengubah tipe sesudah ada unggahan) tetap ditampilkan agar file tidak "hilang".
  const idBerlaku = new Set(jenis.map((j) => j.jenis_id));
  const idYatim = Array.from(
    new Set(dokumen.map((d) => d.jenis_id).filter((x): x is string => !!x && !idBerlaku.has(x)))
  );
  let jenisYatim: JenisRow[] = [];
  if (idYatim.length) {
    let qYatim = db
      .from("master_jenis_upload")
      .select("jenis_id, tipe_kegiatan, tahap, nama_dokumen, is_wajib, format_izin, urutan")
      .in("jenis_id", idYatim);
    if (tahapFilter !== null) qYatim = qYatim.eq("tahap", tahapFilter);
    const { data: y, error: yErr } = await qYatim;
    if (yErr) {
      console.error("[dokumen GET] jenis lama:", yErr);
      return galat(500, "Gagal membaca daftar jenis dokumen.");
    }
    jenisYatim = (y ?? []) as JenisRow[];
  }

  // 4) Nama pengunggah (hanya nama).
  const idUser = Array.from(new Set(dokumen.map((d) => d.uploaded_by).filter((x): x is string => !!x)));
  const namaUser = new Map<string, string>();
  if (idUser.length) {
    const { data: u, error: uErr } = await db.from("users").select("user_id, nama_lengkap").in("user_id", idUser);
    // Nama kosong tidak menghalangi daftar dokumen, cukup dicatat.
    if (uErr) console.error("[dokumen GET] pengunggah:", uErr);
    for (const r of u ?? []) namaUser.set(String(r.user_id), String(r.nama_lengkap ?? ""));
  }

  if (sesiGagal) {
    console.error("[dokumen GET] sesi:", sesiGagal);
    return galat(500, "Gagal membaca sesi kegiatan.");
  }
  const sesiBawaan = tahapFilter === 1 ? sesiList[0]?.sesi_id ?? "" : "";

  const bentukDokumen = (jenisId: string) =>
    dokumen
      .filter((d) => d.jenis_id === jenisId)
      .map((d) => ({
        doc_id: d.doc_id,
        sesi_id: d.sesi_id ?? sesiBawaan,
        judul_file: d.judul_file,
        drive_url: tautanDariUrlDrive(k.sesi.userId, d.drive_url),
        mime_type: d.mime_type,
        uploaded_at: d.uploaded_at,
        uploaded_by_nama: d.uploaded_by ? namaUser.get(d.uploaded_by) ?? "" : "",
      }));

  const items = [
    ...jenis.map((j) => ({ ...j, berlaku: true, dokumen: bentukDokumen(j.jenis_id) })),
    ...jenisYatim.map((j) => ({ ...j, berlaku: false, dokumen: bentukDokumen(j.jenis_id) })),
  ];

  const berlaku = items.filter((x) => x.berlaku);
  const wajib = berlaku.filter((x) => x.is_wajib);
  const ringkasan = {
    wajibTotal: wajib.length,
    wajibTerpenuhi: wajib.filter((x) => x.dokumen.length > 0).length,
    totalFile: items.reduce((n, x) => n + x.dokumen.length, 0),
  };

  return NextResponse.json({
    kegiatan: {
      kegiatan_id: id,
      kode_kegiatan: kegiatan.kode_kegiatan,
      nama_kegiatan: kegiatan.nama_kegiatan,
      tipe_kegiatan: tipe,
      status_kegiatan: kegiatan.status_kegiatan,
    },
    hak: { bisaUbah: hak.bisaUbah },
    maks_byte: DOKUMEN_MAX_BYTES,
    jenis: items,
    ringkasan,
    sesi: sesiList,
  });
}

export async function POST(request: Request, ctx: Ctx) {
  const k = await ambilKonteks(ctx);
  if ("err" in k) return k.err;
  const { sesi, id, kegiatan, hak } = k;

  const tolak = tolakBilaTidakBisaUbah(kegiatan, hak.bisaUbah);
  if (tolak) return tolak;

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return galat(400, "Permintaan upload tidak valid (harus multipart/form-data).");
  }

  const jenisId = String(form.get("jenis_id") ?? "").trim();
  if (!RE_UUID.test(jenisId)) return galat(422, "Jenis dokumen tidak valid.");

  const berkas = form.get("file");
  if (!(berkas instanceof File)) return galat(422, "File belum dipilih.");

  const db = getSupabaseAdmin();

  // Jenis harus ada dan berlaku untuk tipe kegiatan ini.
  const { data: jRow, error: jErr } = await db
    .from("master_jenis_upload")
    .select("jenis_id, tipe_kegiatan, tahap, nama_dokumen, format_izin")
    .eq("jenis_id", jenisId)
    .maybeSingle();
  if (jErr) {
    console.error("[dokumen POST] jenis:", jErr);
    return galat(500, "Gagal memeriksa jenis dokumen.");
  }
  const tipe = String(kegiatan.tipe_kegiatan);
  if (!jRow || (jRow.tipe_kegiatan !== tipe && jRow.tipe_kegiatan !== "SEMUA")) {
    return galat(422, "Jenis dokumen tidak tersedia untuk kegiatan ini.");
  }
  const tahap = Number(jRow.tahap);
  if (tipe === "RAPAT_RUTIN" && tahap !== 1) {
    return galat(422, "Rapat Rutin hanya memiliki Tahap 1.");
  }
  const kunciSub = subfolderKeyByTahap(tahap);
  if (!kunciSub) return galat(422, "Tahap jenis dokumen tidak valid.");

  // Aturan file: ukuran + ekstensi sesuai format_izin jenis ini.
  const namaFile = bersihkanNamaFile(berkas.name);
  const pesanFile = periksaFileUpload({
    namaFile,
    ukuranByte: berkas.size,
    formatIzin: String(jRow.format_izin ?? ""),
  });
  if (pesanFile) return galat(422, pesanFile);
  if (!(await isiBerkasCocok(berkas, namaFile))) return galat(422, PESAN_ISI_TIDAK_COCOK);

  // 11.4: sesi tujuan unggahan.
  const sesiId = String(form.get("sesi_id") ?? "").trim();
  let sesiList: { sesi_id: string }[];
  try {
    sesiList = await sesiTahap(id, kegiatan, tahap);
  } catch (e) {
    console.error("[dokumen POST] sesi:", e);
    return galat(500, "Gagal memeriksa sesi kegiatan.");
  }
  if (sesiId ? !sesiList.some((s) => s.sesi_id === sesiId) : tahap === 1 && sesiList.length > 0) {
    return galat(422, "Sesi tujuan tidak valid. Muat ulang halaman lalu pilih sesi.");
  }

  // Pagar jumlah file per jenis (per sesi bila ada).
  let hitung = db
    .from("dokumen_kegiatan")
    .select("doc_id", { count: "exact", head: true })
    .eq("kegiatan_id", id)
    .eq("jenis_id", jenisId);
  if (sesiId && tahap === 1 && sesiId === sesiList[0].sesi_id) hitung = hitung.or(`sesi_id.is.null,sesi_id.eq.${sesiId}`);
  else if (sesiId) hitung = hitung.eq("sesi_id", sesiId);
  else if (tahap === 3) hitung = hitung.is("sesi_id", null);
  const { count, error: cErr } = await hitung;
  if (cErr) {
    console.error("[dokumen POST] hitung:", cErr);
    return galat(500, "Gagal memeriksa jumlah dokumen.");
  }
  if ((count ?? 0) >= DOKUMEN_MAX_PER_JENIS) {
    return galat(409, `Jumlah file untuk dokumen ini sudah mencapai batas ${DOKUMEN_MAX_PER_JENIS}. Hapus yang tidak perlu.`);
  }

  // Drive: pastikan folder kegiatan + sub-folder tahap (idempotent), lalu unggah.
  let fileId: string;
  let url: string;
  try {
    const folderLama = (kegiatan.folder_drive_id as string | null) ?? null;
    const peta = await pastikanSubfolder(
      {
        tahunAnggaran: Number(kegiatan.tahun_anggaran),
        kodeKegiatan: String(kegiatan.kode_kegiatan ?? ""),
        namaKegiatan: String(kegiatan.nama_kegiatan ?? ""),
        kegiatanFolderId: folderLama ?? undefined,
      },
      kunciSub
    );
    if (peta.kegiatanFolderId !== folderLama) {
      const { error: fErr } = await db
        .from("kegiatan")
        .update({ folder_drive_id: peta.kegiatanFolderId })
        .eq("kegiatan_id", id);
      // Tidak fatal: unggahan berikutnya menemukan folder yang sama lewat nama (idempotent).
      if (fErr) console.error("[dokumen POST] simpan folder_drive_id:", fErr);
    }

    const buffer = Buffer.from(await berkas.arrayBuffer());
    const hasil = await uploadFileToDrive({
      buffer,
      fileName: namaFile,
      mimeType: mimeDariEkstensi(ekstensiFile(namaFile)),
      folderId: peta.subfolderId,
    });
    fileId = hasil.fileId;
    url = hasil.url;
  } catch (e) {
    console.error("[dokumen POST] Drive:", e);
    return galat(502, pesanGalatDrive(e, "Gagal mengunggah ke Google Drive. Coba lagi beberapa saat."));
  }

  const { data: baris, error: iErr } = await db
    .from("dokumen_kegiatan")
    .insert({
      kegiatan_id: id,
      jenis_id: jenisId,
      sesi_id: sesiId || null,
      judul_file: namaFile,
      drive_file_id: fileId,
      drive_url: url,
      mime_type: mimeDariEkstensi(ekstensiFile(namaFile)),
      uploaded_by: sesi.userId,
      uploaded_at: new Date().toISOString(),
    })
    .select("doc_id, jenis_id, judul_file, drive_url, mime_type, uploaded_at")
    .single();

  if (iErr || !baris) {
    console.error("[dokumen POST] insert:", iErr);
    // Jangan tinggalkan file yatim di Drive.
    try {
      await trashDriveFile(fileId);
    } catch (e) {
      console.error("[dokumen POST] bersihkan Drive:", e);
    }
    return galat(500, "File terunggah tetapi gagal dicatat. Silakan coba lagi.");
  }

  catatAudit(request, { userId: sesi.userId, aksi: "DOKUMEN_UNGGAH", entitas: "dokumen_kegiatan", entitasId: String(baris.doc_id), kegiatanId: id, ringkasan: `Unggah dokumen: ${namaFile} (${jRow.nama_dokumen})`, metadata: null });
  return NextResponse.json(
    { ok: true, item: { ...baris, drive_url: tautanBerkas(sesi.userId, fileId), uploaded_by_nama: sesi.nama } },
    { status: 201 }
  );
}

export async function DELETE(request: Request, ctx: Ctx) {
  const k = await ambilKonteks(ctx);
  if ("err" in k) return k.err;
  const { id, kegiatan, hak } = k;

  const tolak = tolakBilaTidakBisaUbah(kegiatan, hak.bisaUbah);
  if (tolak) return tolak;

  const docId = new URL(request.url).searchParams.get("doc_id") ?? "";
  if (!RE_UUID.test(docId)) return galat(422, "doc_id tidak valid.");

  const db = getSupabaseAdmin();
  const { data: baris, error: rErr } = await db
    .from("dokumen_kegiatan")
    .select("doc_id, drive_file_id, judul_file")
    .eq("doc_id", docId)
    .eq("kegiatan_id", id)
    .maybeSingle();
  if (rErr) {
    console.error("[dokumen DELETE] baca:", rErr);
    return galat(500, "Gagal membaca dokumen.");
  }
  if (!baris) return galat(404, "Dokumen tidak ditemukan.");

  const { error: dErr } = await db.from("dokumen_kegiatan").delete().eq("doc_id", docId).eq("kegiatan_id", id);
  if (dErr) {
    console.error("[dokumen DELETE] hapus:", dErr);
    return galat(500, "Gagal menghapus dokumen.");
  }

  // Baris sudah terhapus; file Drive dipindah ke Sampah (best-effort).
  let driveDihapus = true;
  const fileId = baris.drive_file_id ? String(baris.drive_file_id) : "";
  if (fileId) {
    try {
      await trashDriveFile(fileId);
    } catch (e) {
      driveDihapus = false;
      console.error("[dokumen DELETE] Drive:", e);
    }
  }
  catatAudit(request, { userId: k.sesi.userId, aksi: "DOKUMEN_HAPUS", entitas: "dokumen_kegiatan", entitasId: docId, kegiatanId: id, ringkasan: `Hapus dokumen: ${baris.judul_file}`, metadata: null });
  return NextResponse.json({ ok: true, driveDihapus });
}
