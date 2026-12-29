import { NextRequest, NextResponse } from "next/server";
import { getKegiatanHak, requireSession } from "@/lib/auth";
import { EXCEL_MAX_FILE_BYTES, parseExcelFile } from "@/lib/excel";
import { kunciSampel, normNama, petakanBarisSampel, type KonteksSampel, type SampelBaru } from "@/lib/sampel-import";
import { getSupabaseAdmin } from "@/lib/supabase";
import { ambilSemua, idPengguna, potong } from "@/lib/supabase-util";
import { RE_UUID } from "@/lib/validators";
import { catatAudit } from "@/lib/audit";

/**
 * P4.4 — Import Excel sampel lapangan.
 *  POST multipart { file, mode?: "TAMBAH" (default) | "GANTI" }
 *   -> 200 { ok, totalBaris, ditambah, dilewati, diganti, utama, cadangan, peringatan[] }
 *   -> 422 { ok:false, error, errors[{baris,kolom,pesan}] (maks 200), jumlahError }  (all-or-nothing, tidak ada yang disimpan)
 * TAMBAH: baris yang sudah ada (kunci sama) dilewati, jadi unggah ulang file yang sama aman.
 * GANTI : hapus SEMUA sampel kegiatan ini setelah data baru berhasil masuk; ditolak (409) bila ada sampel yang sudah diproses.
 */

const MAKS_GALAT_DITAMPILKAN = 200;
const UKURAN_BATCH_INSERT = 500;
const galat = (error: string, status: number) => NextResponse.json({ ok: false, error }, { status });

interface GalatBaris {
  baris: number;
  kolom: string | null;
  pesan: string;
}
const galat422 = (error: string, errors: GalatBaris[]) =>
  NextResponse.json(
    { ok: false, error, errors: errors.slice(0, MAKS_GALAT_DITAMPILKAN), jumlahError: errors.length },
    { status: 422 },
  );

async function hapusSampelId(ids: string[]): Promise<string | null> {
  const sb = getSupabaseAdmin();
  for (const bagian of potong(ids, 100)) {
    const { error } = await sb.from("sampel_lapangan").delete().in("sampel_id", bagian);
    if (error) return error.message;
  }
  return null;
}

async function siapkanKonteks(kegiatanId: string, subSlsIds: string[], adaUpdating: boolean): Promise<KonteksSampel> {
  const sb = getSupabaseAdmin();

  // Petugas yang punya penugasan di kegiatan ini -> tugas_id (hanya yang aktif).
  const tugas = await ambilSemua<{ tugas_id: string; user_id: string; status_tugas: string }>((a, b) =>
    sb.from("penugasan_petugas").select("tugas_id, user_id, status_tugas").eq("kegiatan_id", kegiatanId).order("tugas_id").range(a, b),
  );
  const tugasByIdPegawai = new Map<string, string>();
  const userIds = Array.from(new Set(tugas.map((t) => t.user_id)));
  const userAktif = new Set<string>();
  // Hanya Pencacah yang boleh memiliki sampel, sama dengan aturan Alokasi.
  const tugasPerUser = new Map(tugas.filter((t) => t.status_tugas === "PENDATAAN").map((t) => [t.user_id, t.tugas_id]));
  for (const bagian of potong(userIds, 100)) {
    const { data, error } = await sb.from("users").select("user_id, id_pegawai, is_aktif").in("user_id", bagian);
    if (error) throw new Error(error.message);
    for (const u of (data ?? []) as { user_id: string; id_pegawai: string; is_aktif: boolean }[]) {
      if (u.is_aktif !== false) userAktif.add(u.user_id);
      const t = tugasPerUser.get(u.user_id);
      if (t && u.is_aktif !== false) tugasByIdPegawai.set(String(u.id_pegawai).trim().toLowerCase(), t);
    }
  }

  const subSls = new Map<string, { kec_id: string; desa_id: string }>();
  for (const bagian of potong(subSlsIds, 100)) {
    const { data, error } = await sb.from("master_sub_sls").select("id_sub_sls, kec_id, desa_id, is_aktif").in("id_sub_sls", bagian);
    if (error) throw new Error(error.message);
    for (const w of (data ?? []) as { id_sub_sls: string; kec_id: string; desa_id: string; is_aktif: boolean }[]) {
      if (w.is_aktif !== false) subSls.set(String(w.id_sub_sls).trim(), { kec_id: w.kec_id, desa_id: w.desa_id });
    }
  }

  const kecamatan = await ambilSemua<{ kec_id: string; nama_kec: string; is_aktif: boolean }>((a, b) =>
    sb.from("master_kecamatan").select("kec_id, nama_kec, is_aktif").order("kec_id").range(a, b),
  );
  const kecByNama = new Map<string, string>();
  for (const x of kecamatan) if (x.is_aktif !== false) kecByNama.set(normNama(x.nama_kec), x.kec_id);

  const desa = await ambilSemua<{ desa_id: string; kec_id: string; nama_desa: string }>((a, b) =>
    sb.from("master_desa").select("desa_id, kec_id, nama_desa").order("desa_id").range(a, b),
  );
  const desaByKecNama = new Map<string, string>();
  for (const d of desa) desaByKecNama.set(`${d.kec_id}|${normNama(d.nama_desa)}`, d.desa_id);

  let updating: KonteksSampel["updating"];
  if (adaUpdating) {
    const pemilik = new Map(tugas.map((t) => [t.tugas_id, t.user_id]));
    updating = new Map();
    for (const bagian of potong(subSlsIds, 100)) {
      const { data, error } = await sb.from("updating_sls").select("id_sub_sls, tugas_id, status").eq("kegiatan_id", kegiatanId).in("id_sub_sls", bagian);
      if (error) throw new Error(error.message);
      for (const u of (data ?? []) as { id_sub_sls: string; tugas_id: string | null; status: string }[]) {
        updating.set(u.id_sub_sls, { status: u.status, tugasId: u.tugas_id, aktif: userAktif.has(pemilik.get(u.tugas_id ?? "") ?? "") });
      }
    }
  }

  return { subSls, kecByNama, desaByKecNama, tugasByIdPegawai, updating };
}

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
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
    if (k.kegiatan.tipe_kegiatan !== "LAPANGAN") return galat("Sampel lapangan hanya untuk kegiatan Lapangan.", 409);
    if (k.kegiatan.status_kegiatan === "ARSIP") return galat("Kegiatan sudah diarsipkan (hanya-lihat).", 409);
    if (!k.hak.bisaUbah) return galat("Anda tidak berhak mengelola sampel kegiatan ini.", 403);

    let form: FormData;
    try {
      form = await req.formData();
    } catch {
      return galat("Permintaan harus berupa form unggah file.", 400);
    }
    const berkas = form.get("file");
    if (!(berkas instanceof File)) return galat("File Excel belum dipilih.", 400);
    if (berkas.size > EXCEL_MAX_FILE_BYTES) {
      return galat(`Ukuran file melebihi batas ${Math.round(EXCEL_MAX_FILE_BYTES / 1024 / 1024)} MB.`, 413);
    }
    const modeMentah = String(form.get("mode") ?? "TAMBAH").toUpperCase();
    if (modeMentah !== "TAMBAH" && modeMentah !== "GANTI") return galat('mode harus "TAMBAH" atau "GANTI".', 400);
    const mode = modeMentah;

    // 1) Parse & validasi isi file.
    const hasil = parseExcelFile(Buffer.from(await berkas.arrayBuffer()), "SAMPEL_LAPANGAN");
    if (hasil.errors.length > 0) return galat422("File tidak lolos validasi. Tidak ada data yang disimpan.", hasil.errors);

    // 2) Petakan ke wilayah & petugas (rujukan DB).
    const subSlsIds = Array.from(new Set(hasil.rows.map((r) => (r.id_sub_sls ?? "").trim()).filter(Boolean)));
    const konteks = await siapkanKonteks(id, subSlsIds, k.kegiatan.ada_updating === true);
    const baru: { baris: number; data: SampelBaru }[] = [];
    const errPeta: GalatBaris[] = [];
    let petugasDiabaikan = 0;
    for (const r of hasil.rows) {
      const nomor = Number(r.baris) || 0;
      const p = petakanBarisSampel(r, konteks);
      if (p.ok) {
        baru.push({ baris: nomor, data: p.data });
        if (p.petugasDiabaikan) petugasDiabaikan++;
      } else errPeta.push({ baris: nomor, kolom: p.kolom, pesan: p.pesan });
    }
    if (errPeta.length > 0) return galat422("Ada data yang tidak cocok dengan master / penugasan. Tidak ada data yang disimpan.", errPeta);

    // 3) Sampel yang sudah ada.
    const sb = getSupabaseAdmin();
    const ada = await ambilSemua<{
      sampel_id: string;
      jenis_sampel: string;
      nama_responden: string;
      id_sub_sls: string | null;
      kec_id: string;
      desa_id: string;
      nks: string | null;
      no_urut_ruta: string | null;
      status_sampel: string;
      menggantikan_sampel_id: string | null;
    }>((a, b) =>
      sb
        .from("sampel_lapangan")
        .select("sampel_id, jenis_sampel, nama_responden, id_sub_sls, kec_id, desa_id, nks, no_urut_ruta, status_sampel, menggantikan_sampel_id")
        .eq("kegiatan_id", id)
        .order("sampel_id")
        .range(a, b),
    );

    const peringatan: string[] = [];
    if (petugasDiabaikan) peringatan.push(`${petugasDiabaikan} baris memuat id_pegawai_petugas lain; sampel tetap diberikan ke petugas SLS-nya.`);
    let dilewati = 0;
    let masuk = baru;
    if (mode === "GANTI") {
      if (ada.some((s) => s.status_sampel !== "BELUM" || s.menggantikan_sampel_id)) {
        return galat("Tidak bisa mengganti semua sampel: sudah ada sampel yang diproses petugas (status bukan BELUM atau sudah diganti). Gunakan mode Tambah.", 409);
      }
    }
    {
      // Mode GANTI menghapus data lama, jadi yang disaring hanya baris kembar di dalam file.
      const kunciAda = new Set(mode === "GANTI" ? [] : ada.map((s) => kunciSampel(s)));
      masuk = [];
      for (const b of baru) {
        const kunci = kunciSampel(b.data);
        if (kunciAda.has(kunci)) dilewati++;
        else {
          kunciAda.add(kunci);
          masuk.push(b);
        }
      }
      if (dilewati > 0) peringatan.push(`${dilewati} baris dilewati karena kembar di file atau sudah ada.`);
    }

    // 4) Simpan (batch). Gagal di tengah -> batalkan yang sudah masuk.
    const idBaru: string[] = [];
    for (const bagian of potong(masuk, UKURAN_BATCH_INSERT)) {
      const { data, error } = await sb
        .from("sampel_lapangan")
        .insert(bagian.map((b) => ({ ...b.data, kegiatan_id: id, menggantikan_sampel_id: null, status_sampel: "BELUM" })))
        .select("sampel_id");
      if (error) {
        console.error("[sampel import insert]", error.message);
        const sisa = await hapusSampelId(idBaru);
        if (sisa) console.error("[sampel import rollback]", sisa);
        return galat(sisa ? "Gagal menyimpan sampel dan pembatalannya juga gagal. Sebagian data mungkin tersimpan; periksa daftar sampel." : "Gagal menyimpan sampel. Tidak ada data yang tersimpan; coba lagi.", 500);
      }
      for (const d of (data ?? []) as { sampel_id: string }[]) idBaru.push(d.sampel_id);
    }

    // 5) Mode GANTI: hapus yang lama setelah yang baru aman.
    let diganti = 0;
    if (mode === "GANTI" && ada.length > 0) {
      // Satu transaksi di database: semua terhapus, atau tidak sama sekali.
      const { error: eGanti } = await sb.rpc("ganti_sampel_hapus_lama", { p_kegiatan: id, p_ids: ada.map((s) => s.sampel_id) });
      const err = eGanti?.message;
      if (err) {
        console.error("[sampel import hapus lama]", err);
        const sisa = await hapusSampelId(idBaru);
        if (sisa) {
          console.error("[sampel import rollback]", sisa);
          return galat("Sampel lama tidak terhapus dan sebagian data baru mungkin tersimpan. Periksa daftar sampel.", 500);
        }
        if (err.includes("SAMPEL_SUDAH_BERFOTO")) return galat("Tidak bisa mengganti semua sampel: ada sampel yang sudah punya foto. Hapus fotonya dulu atau gunakan mode Tambah.", 409);
        return galat("Gagal menghapus sampel lama (mungkin sudah dipakai data lain). Data baru dibatalkan; tidak ada perubahan.", 500);
      }
      diganti = ada.length;
    }

    if (masuk.some((b) => !b.data.tugas_id)) {
      peringatan.push("Sebagian sampel belum dikaitkan ke petugas (kolom id_pegawai_petugas kosong).");
    }

    catatAudit(req, { userId: userId, aksi: "SAMPEL_IMPOR", entitas: "sampel_lapangan", entitasId: null, kegiatanId: id, ringkasan: `Impor sampel: ${masuk.length} ditambah`, metadata: { mode, ditambah: masuk.length, diganti } });
    return NextResponse.json({
      ok: true,
      mode,
      totalBaris: hasil.totalBaris,
      ditambah: masuk.length,
      dilewati,
      diganti,
      utama: masuk.filter((b) => b.data.jenis_sampel === "UTAMA").length,
      cadangan: masuk.filter((b) => b.data.jenis_sampel === "CADANGAN").length,
      peringatan,
    });
  } catch (e) {
    console.error("[sampel import POST]", e);
    return galat("Terjadi kesalahan saat mengimpor sampel.", 500);
  }
}
