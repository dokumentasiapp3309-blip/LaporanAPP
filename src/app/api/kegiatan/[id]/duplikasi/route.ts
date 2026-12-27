import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { bolehBuatKegiatan, getKegiatanHak, periksaRujukanKegiatan, requireSession } from "@/lib/auth";
import { getSupabaseAdmin } from "@/lib/supabase";
import { RE_UUID, validateKegiatanInput } from "@/lib/validators";
import { ambilTahunAktif, buatKodeOtomatis } from "@/lib/kegiatan-baru";
import { bolehDuplikasi, geserTanggal, selisihHari } from "@/lib/kegiatan-duplikasi";
import { KOLOM_SALIN_SAMPEL, salinSampel, type SampelBaru } from "@/lib/sampel-import";
import { catatAudit } from "@/lib/audit";

export const maxDuration = 60;

/**
 * P3.4 — Duplikasi kegiatan ("Salin ke periode berikutnya", Aturan 14).
 * POST body {nama_kegiatan, tgl_mulai, tgl_selesai, kode_kegiatan?, salin_penugasan, salin_sampel?}
 *   -> 201 {ok, item{kegiatan_id, kode_kegiatan}, disalin{penugasan, sampel}, peringatan[]}
 * Hak: Admin / pembuat / Ketua Tim / Operator sumber (sumber boleh ARSIP). Petugas/Pengawas 403.
 * 10.4: salin_sampel (hanya Lapangan) menyalin daftar sampel dengan status BELUM, tanpa foto dan penggantian.
 *   Pemilik sampel ikut hanya bila petugasnya ikut disalin; selain itu kosong.
 * TIDAK disalin: nomor/berkas ST (st_id NULL), folder_drive_id, dokumen, foto sampel, perjadin, SPJ, penilaian, archived_at.
 */

type Ctx = { params: Promise<{ id: string }> };

function galatAuth(e: unknown): NextResponse | null {
  const m = e instanceof Error ? e.message : "";
  if (m === "UNAUTHORIZED") return NextResponse.json({ error: "Sesi berakhir. Silakan login ulang." }, { status: 401 });
  if (m === "MUST_CHANGE_PASSWORD") return NextResponse.json({ error: "Anda wajib mengganti password dulu." }, { status: 403 });
  if (m === "FORBIDDEN") return NextResponse.json({ error: "Akses ditolak." }, { status: 403 });
  return null;
}

const tidakAda = () => NextResponse.json({ error: "Kegiatan tidak ditemukan." }, { status: 404 });
const tgl = (v: unknown) => String(v ?? "").slice(0, 10);
const teksNull = (v: unknown) => (v == null || v === "" ? null : String(v));

/** Peta user_id -> is_aktif untuk daftar id (batch 200 agar URL .in() tidak kepanjangan). */
async function petaAktif(ids: string[]): Promise<Map<string, boolean>> {
  const db = getSupabaseAdmin();
  const peta = new Map<string, boolean>();
  const unik = Array.from(new Set(ids.filter((x) => RE_UUID.test(x))));
  for (let i = 0; i < unik.length; i += 200) {
    const { data, error } = await db.from("users").select("user_id, is_aktif").in("user_id", unik.slice(i, i + 200));
    if (error) throw new Error("Gagal memeriksa data petugas.");
    for (const u of data ?? []) peta.set(String(u.user_id), u.is_aktif === true);
  }
  return peta;
}

async function bacaPenugasanSumber(kegiatanId: string): Promise<Record<string, unknown>[]> {
  const db = getSupabaseAdmin();
  const hasil: Record<string, unknown>[] = [];
  for (let dari = 0; dari < 20000; dari += 1000) {
    const { data, error } = await db
      .from("penugasan_petugas")
      .select("user_id, pengawas_id, status_tugas, uraian_kegiatan, tgl_mulai_tugas, tgl_selesai_tugas, kec_id, desa_id, max_perjadin, tugas_id")
      .eq("kegiatan_id", kegiatanId)
      .order("tugas_id", { ascending: true })
      .range(dari, dari + 999);
    if (error) throw new Error("Gagal membaca penugasan sumber.");
    hasil.push(...((data ?? []) as Record<string, unknown>[]));
    if (!data || data.length < 1000) break;
  }
  return hasil;
}

async function bacaSampelSumber(kegiatanId: string): Promise<SampelBaru[]> {
  const db = getSupabaseAdmin();
  const hasil: SampelBaru[] = [];
  for (let dari = 0; ; dari += 1000) {
    const { data, error } = await db
      .from("sampel_lapangan")
      .select(KOLOM_SALIN_SAMPEL)
      .eq("kegiatan_id", kegiatanId)
      .order("sampel_id", { ascending: true })
      .range(dari, dari + 999);
    if (error) throw new Error("Gagal membaca sampel sumber.");
    hasil.push(...((data ?? []) as unknown as SampelBaru[]));
    if (!data || data.length < 1000) break;
  }
  return hasil;
}

export async function POST(req: Request, ctx: Ctx) {
  try {
    const { id } = await ctx.params;
    if (!RE_UUID.test(id)) return tidakAda();
    const s = await requireSession();
    const h = await getKegiatanHak(s.userId, id);
    if (!h) return tidakAda();
    if (!(await bolehBuatKegiatan(s.userId))) {
      return NextResponse.json({ error: "Hanya Admin atau Ketua Tim yang dapat membuat kegiatan." }, { status: 403 });
    }
    if (!bolehDuplikasi(h.hak.peranSaya)) {
      return NextResponse.json({ error: "Hanya Admin, pembuat, Ketua Tim, atau Operator yang dapat menduplikasi kegiatan." }, { status: 403 });
    }

    let body: Record<string, unknown>;
    try {
      const b = await req.json();
      if (!b || typeof b !== "object" || Array.isArray(b)) throw new Error("bukan objek");
      body = b as Record<string, unknown>;
    } catch {
      return NextResponse.json({ error: "Body harus JSON." }, { status: 400 });
    }
    if (body.salin_penugasan !== undefined && typeof body.salin_penugasan !== "boolean") {
      return NextResponse.json({ error: "salin_penugasan harus true atau false." }, { status: 422 });
    }
    const salinPenugasan = body.salin_penugasan === true;
    if (body.salin_sampel !== undefined && typeof body.salin_sampel !== "boolean") {
      return NextResponse.json({ error: "salin_sampel harus true atau false." }, { status: 422 });
    }
    const mintaSampel = body.salin_sampel === true;

    const db = getSupabaseAdmin();
    const k = h.kegiatan; // getKegiatanHak memakai select("*"): termasuk 5 kolom dasar surat & seri_id
    if (!("seri_id" in k)) {
      return NextResponse.json({ error: "Kolom seri_id belum ada. Jalankan migrations/p3-4-seri-kegiatan.sql di Supabase SQL Editor." }, { status: 500 });
    }
    const peringatan: string[] = [];

    // Ketua Tim: non-Admin otomatis dirinya; Admin mewarisi dari sumber.
    const ketuaId = h.isAdmin ? ((k.ketua_tim_id as string | null) ?? null) : s.userId;
    if (!ketuaId) return NextResponse.json({ error: "Kegiatan sumber tidak punya Ketua Tim. Ubah kegiatan sumber dulu." }, { status: 422 });

    // Operator sumber (tanpa Ketua Tim baru), yang nonaktif dilewati.
    const { data: rOp, error: eOp } = await db.from("kegiatan_role").select("user_id").eq("kegiatan_id", id).eq("peran", "OPERATOR");
    if (eOp) throw new Error("Gagal membaca Operator sumber.");
    const opSumber = Array.from(new Set((rOp ?? []).map((r) => String(r.user_id)))).filter((u) => u !== ketuaId);

    const penSumber = salinPenugasan && String(k.tipe_kegiatan) === "LAPANGAN" ? await bacaPenugasanSumber(id) : [];
    // Dibaca sebelum kegiatan baru dibuat: bila gagal, tidak ada salinan setengah jadi.
    const sampelSumber = mintaSampel && String(k.tipe_kegiatan) === "LAPANGAN" ? await bacaSampelSumber(id) : [];
    const aktif = await petaAktif([
      ...opSumber,
      ...penSumber.flatMap((p) => [String(p.user_id), ...(p.pengawas_id ? [String(p.pengawas_id)] : [])]),
    ]);
    const operatorIds = opSumber.filter((u) => aktif.get(u) === true);
    const opDilewati = opSumber.length - operatorIds.length;
    if (opDilewati) peringatan.push(`${opDilewati} Operator sumber nonaktif sehingga tidak disalin.`);

    // Anggaran nonaktif -> dikosongkan (bisa diisi lagi lewat Ubah).
    let anggaranId = (k.anggaran_id as string | null) ?? null;
    if (anggaranId) {
      const { data: ag, error: eAg } = await db.from("master_anggaran").select("is_aktif").eq("anggaran_id", anggaranId).maybeSingle();
      if (eAg) throw new Error("Gagal memeriksa data anggaran.");
      if (!ag || !ag.is_aktif) {
        anggaranId = null;
        peringatan.push("Anggaran kegiatan sumber sudah nonaktif, kolom anggaran dikosongkan. Pilih anggaran lewat Ubah.");
      }
    }

    // Validasi penuh (nama 3–200, tanggal, kode, dasar surat) lewat validator yang sama dengan form kegiatan.
    const v = validateKegiatanInput({
      kode_kegiatan: body.kode_kegiatan,
      nama_kegiatan: body.nama_kegiatan,
      tipe_kegiatan: k.tipe_kegiatan,
      ketua_tim_id: ketuaId,
      anggaran_id: anggaranId,
      tgl_mulai: body.tgl_mulai,
      tgl_selesai: body.tgl_selesai,
      lokasi_pelatihan: k.lokasi_pelatihan,
      ada_pelatihan: k.ada_pelatihan,
      ada_translok: k.ada_translok,
      ada_updating: k.ada_updating,
      wajib_foto_sampel: k.wajib_foto_sampel,
      status_kegiatan: "AKTIF",
      operator_ids: operatorIds,
      dasar_surat_pengirim: k.dasar_surat_pengirim,
      dasar_surat_nomor: k.dasar_surat_nomor,
      dasar_surat_tanggal: k.dasar_surat_tanggal ? tgl(k.dasar_surat_tanggal) : null,
      dasar_surat_perihal: k.dasar_surat_perihal,
      sebutan_tugas: k.sebutan_tugas,
      mode_cadangan: k.mode_cadangan, // P5.4a: ikut disalin
      pulsa_pelatihan: k.pulsa_pelatihan,
      pulsa_pelatihan_tugas: k.pulsa_pelatihan_tugas,
      pulsa_pelatihan_pegawai: k.pulsa_pelatihan_pegawai,
      pulsa_lapangan: k.pulsa_lapangan,
      pulsa_lapangan_tugas: k.pulsa_lapangan_tugas,
      pulsa_lapangan_pegawai: k.pulsa_lapangan_pegawai,
    });
    if (!v.ok) return NextResponse.json({ error: v.errors[0], errors: v.errors }, { status: 422 });
    const d = v.data;

    const galatRujukan = await periksaRujukanKegiatan({ ketuaId, operatorIds: d.operator_ids, anggaranId: d.anggaran_id, ketuaLama: h.isAdmin ? ketuaId : null });
    if (galatRujukan.length) return NextResponse.json({ error: galatRujukan[0], errors: galatRujukan }, { status: 422 });

    const tahun = await ambilTahunAktif();
    if (Number(d.tgl_mulai.slice(0, 4)) !== tahun) {
      peringatan.push(`Periode baru berada di luar Tahun Aktif ${tahun}; kegiatan tetap dicatat pada tahun anggaran ${tahun}.`);
    }
    if (d.kode_kegiatan) {
      const { data: ada } = await db.from("kegiatan").select("kegiatan_id").eq("kode_kegiatan", d.kode_kegiatan).limit(1);
      if (ada && ada.length) return NextResponse.json({ error: "Kode kegiatan sudah dipakai." }, { status: 409 });
    }

    // seri_id: sumber belum punya -> buat satu UUID untuk sumber DAN kegiatan baru (atomik: hanya bila masih NULL).
    let seriId = (k.seri_id as string | null) ?? null;
    if (!seriId) {
      const calon = randomUUID();
      const { data: upd, error: eSeri } = await db
        .from("kegiatan")
        .update({ seri_id: calon })
        .eq("kegiatan_id", id)
        .is("seri_id", null)
        .select("kegiatan_id");
      if (eSeri) {
        console.error("[POST /api/kegiatan/[id]/duplikasi] seri", eSeri);
        return NextResponse.json({ error: "Gagal menyiapkan seri kegiatan." }, { status: 500 });
      }
      if (upd && upd.length) seriId = calon;
      else {
        const { data: ulang } = await db.from("kegiatan").select("seri_id").eq("kegiatan_id", id).maybeSingle();
        seriId = (ulang?.seri_id as string | null) ?? calon;
      }
    }

    let baru: { kegiatan_id: string; kode_kegiatan: string } | null = null;
    for (let percobaan = 0; percobaan < 3 && !baru; percobaan++) {
      const kode = d.kode_kegiatan ?? (await buatKodeOtomatis(d.tipe_kegiatan, tahun));
      const { data, error } = await db
        .from("kegiatan")
        .insert({
          kode_kegiatan: kode,
          nama_kegiatan: d.nama_kegiatan,
          tahun_anggaran: tahun,
          tipe_kegiatan: d.tipe_kegiatan,
          ketua_tim_id: ketuaId,
          created_by: s.userId,
          anggaran_id: d.anggaran_id,
          tgl_mulai: d.tgl_mulai,
          tgl_selesai: d.tgl_selesai,
          lokasi_pelatihan: d.lokasi_pelatihan,
          ada_pelatihan: d.ada_pelatihan,
          ada_translok: d.ada_translok,
          ada_updating: d.ada_updating,
          wajib_foto_sampel: d.wajib_foto_sampel,
          status_kegiatan: "AKTIF",
          dasar_surat_pengirim: d.dasar_surat_pengirim,
          dasar_surat_nomor: d.dasar_surat_nomor,
          dasar_surat_tanggal: d.dasar_surat_tanggal,
          dasar_surat_perihal: d.dasar_surat_perihal,
          sebutan_tugas: d.sebutan_tugas,
          mode_cadangan: d.mode_cadangan,
          pulsa_pelatihan: d.pulsa_pelatihan,
          pulsa_pelatihan_tugas: d.pulsa_pelatihan_tugas,
          pulsa_pelatihan_pegawai: d.pulsa_pelatihan_pegawai,
          pulsa_lapangan: d.pulsa_lapangan,
          pulsa_lapangan_tugas: d.pulsa_lapangan_tugas,
          pulsa_lapangan_pegawai: d.pulsa_lapangan_pegawai,
          seri_id: seriId,
        })
        .select("kegiatan_id, kode_kegiatan")
        .single();
      if (!error && data) {
        baru = { kegiatan_id: String(data.kegiatan_id), kode_kegiatan: String(data.kode_kegiatan) };
        break;
      }
      if (error?.code === "23505") {
        if (d.kode_kegiatan) return NextResponse.json({ error: "Kode kegiatan sudah dipakai." }, { status: 409 });
        continue;
      }
      console.error("[POST /api/kegiatan/[id]/duplikasi] insert", error);
      return NextResponse.json({ error: "Gagal menyimpan kegiatan." }, { status: 500 });
    }
    if (!baru) return NextResponse.json({ error: "Gagal membuat kode kegiatan otomatis. Coba lagi." }, { status: 409 });

    if (d.operator_ids.length) {
      const { error: errRole } = await db
        .from("kegiatan_role")
        .insert(d.operator_ids.map((uid) => ({ kegiatan_id: baru!.kegiatan_id, user_id: uid, peran: "OPERATOR" })));
      if (errRole) {
        console.error("[POST /api/kegiatan/[id]/duplikasi] role", errRole);
        await db.from("kegiatan").delete().eq("kegiatan_id", baru.kegiatan_id);
        return NextResponse.json({ error: "Gagal menyimpan Operator kegiatan. Coba lagi." }, { status: 500 });
      }
    }

    // Penugasan (opsional, hanya Lapangan): st_id NULL, tanggal tugas digeser selisih tgl_mulai baru − lama.
    let jumlahPenugasan = 0;
    const petaTugas = new Map<string, string>(); // 10.4: tugas_id lama -> baru, untuk pemilik sampel
    if (salinPenugasan && d.tipe_kegiatan !== "LAPANGAN") {
      peringatan.push("Kegiatan Rapat Rutin tidak memakai penugasan; penugasan tidak disalin.");
    } else if (penSumber.length) {
      const geser = selisihHari(d.tgl_mulai, tgl(k.tgl_mulai));
      const baris: Record<string, unknown>[] = [];
      let petugasLewat = 0;
      let pengawasKosong = 0;
      for (const p of penSumber) {
        if (aktif.get(String(p.user_id)) !== true) {
          petugasLewat++;
          continue;
        }
        let pengawas = (p.pengawas_id as string | null) ?? null;
        if (pengawas && aktif.get(pengawas) !== true) {
          pengawas = null;
          pengawasKosong++;
        }
        const tugasBaru = randomUUID();
        petaTugas.set(String(p.tugas_id), tugasBaru);
        baris.push({
          tugas_id: tugasBaru,
          kegiatan_id: baru.kegiatan_id,
          st_id: null,
          user_id: p.user_id,
          pengawas_id: pengawas,
          status_tugas: p.status_tugas,
          uraian_kegiatan: teksNull(p.uraian_kegiatan),
          tgl_mulai_tugas: geserTanggal(p.tgl_mulai_tugas, geser),
          tgl_selesai_tugas: geserTanggal(p.tgl_selesai_tugas, geser),
          kec_id: p.kec_id ?? null,
          desa_id: p.desa_id ?? null,
          max_perjadin: p.max_perjadin,
        });
      }
      if (petugasLewat) peringatan.push(`${petugasLewat} penugasan dilewati karena petugasnya nonaktif.`);
      if (pengawasKosong) peringatan.push(`${pengawasKosong} penugasan disalin tanpa pengawas karena pengawasnya nonaktif.`);

      let gagal = false;
      for (let i = 0; i < baris.length && !gagal; i += 100) {
        const { error: eIns } = await db.from("penugasan_petugas").insert(baris.slice(i, i + 100));
        if (eIns) {
          console.error("[POST /api/kegiatan/[id]/duplikasi] penugasan", eIns);
          gagal = true;
        }
      }
      if (gagal) {
        await db.from("penugasan_petugas").delete().eq("kegiatan_id", baru.kegiatan_id); // bersihkan salinan setengah jadi
        petaTugas.clear();
        peringatan.push("Penugasan gagal disalin; tambahkan lewat panel Penugasan di kegiatan baru.");
      } else {
        jumlahPenugasan = baris.length;
        if (jumlahPenugasan) peringatan.push("Tanggal tugas digeser mengikuti periode baru; periksa kembali di panel Penugasan.");
      }
    }

    // Sampel (opsional, hanya Lapangan). Gagal sebagian -> semua salinan sampel dihapus, kegiatan tetap ada.
    let jumlahSampel = 0;
    if (mintaSampel && d.tipe_kegiatan !== "LAPANGAN") {
      peringatan.push("Kegiatan Rapat Rutin tidak memakai sampel; sampel tidak disalin.");
    } else if (sampelSumber.length) {
      const { baris, kehilanganPetugas } = salinSampel(sampelSumber, petaTugas, baru.kegiatan_id);
      let gagal = false;
      for (let i = 0; i < baris.length && !gagal; i += 500) {
        const { error: eIns } = await db.from("sampel_lapangan").insert(baris.slice(i, i + 500));
        if (eIns) {
          console.error("[POST /api/kegiatan/[id]/duplikasi] sampel", eIns);
          gagal = true;
        }
      }
      if (gagal) {
        const { error: eHapus } = await db.from("sampel_lapangan").delete().eq("kegiatan_id", baru.kegiatan_id);
        if (eHapus) console.error("[POST /api/kegiatan/[id]/duplikasi] hapus sampel", eHapus);
        peringatan.push(
          eHapus
            ? "Sampel hanya tersalin sebagian; periksa dan bersihkan di panel Sampel kegiatan baru."
            : "Sampel gagal disalin; impor lewat panel Sampel di kegiatan baru.",
        );
      } else {
        jumlahSampel = baris.length;
        if (kehilanganPetugas) peringatan.push(`${kehilanganPetugas} sampel disalin tanpa petugas; alokasikan di panel Sampel.`);
      }
    } else if (mintaSampel) {
      peringatan.push("Kegiatan sumber belum punya sampel.");
    }

    catatAudit(req, { userId: s.userId, aksi: "KEGIATAN_DUPLIKASI", entitas: "kegiatan", entitasId: baru.kegiatan_id, kegiatanId: baru.kegiatan_id, ringkasan: "Duplikasi kegiatan", metadata: { sumber: id, penugasan: jumlahPenugasan, sampel: jumlahSampel } });
    return NextResponse.json(
      { ok: true, item: baru, disalin: { penugasan: jumlahPenugasan, sampel: jumlahSampel }, peringatan },
      { status: 201 },
    );
  } catch (e) {
    const r = galatAuth(e);
    if (r) return r;
    console.error("[POST /api/kegiatan/[id]/duplikasi]", e);
    return NextResponse.json({ error: "Terjadi kesalahan server." }, { status: 500 });
  }
}
