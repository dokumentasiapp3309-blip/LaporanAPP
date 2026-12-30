import { NextResponse } from "next/server";
import { bolehKegiatanDesktop, getKegiatanHak, periksaRujukanKegiatan, requireAdmin, requireSession } from "@/lib/auth";
import { getSupabaseAdmin } from "@/lib/supabase";
import { RE_UUID, validateKegiatanInput } from "@/lib/validators";
import { catatAudit } from "@/lib/audit";

/**
 * P3.1 — Detail, ubah, arsipkan, hapus kegiatan.
 * GET    -> {item, hak}                       (yang boleh membuka detail desktop; selain itu 404)
 * PUT    body form kegiatan -> {item}         (Admin / pembuat / Ketua Tim / Operator; ARSIP = hanya-lihat)
 * PATCH  {aksi:"ARSIPKAN"} -> {ok}            (Admin / pembuat / Ketua Tim)
 * PATCH  {aksi:"BATAL_ARSIP"} -> {ok}       (khusus ADMIN; status menjadi SELESAI)
 * DELETE -> {ok}                              (khusus ADMIN, hapus permanen; 409 bila sudah punya data turunan)
 */

type Ctx = { params: Promise<{ id: string }> };

function galatAuth(e: unknown): NextResponse | null {
  const m = e instanceof Error ? e.message : "";
  if (m === "UNAUTHORIZED") return NextResponse.json({ error: "Sesi berakhir. Silakan login ulang." }, { status: 401 });
  if (m === "MUST_CHANGE_PASSWORD") return NextResponse.json({ error: "Anda wajib mengganti password dulu." }, { status: 403 });
  if (m === "FORBIDDEN") return NextResponse.json({ error: "Akses ditolak." }, { status: 403 });
  return null;
}

const tgl = (v: unknown) => String(v ?? "").slice(0, 10);
const tidakAda = () => NextResponse.json({ error: "Kegiatan tidak ditemukan." }, { status: 404 });

async function operatorIdsLama(kegiatanId: string): Promise<string[]> {
  const { data, error } = await getSupabaseAdmin()
    .from("kegiatan_role")
    .select("user_id")
    .eq("kegiatan_id", kegiatanId)
    .eq("peran", "OPERATOR");
  if (error) throw new Error(`kegiatan_role: ${error.message}`);
  return (data ?? []).map((r) => String(r.user_id));
}

/**
 * 10.1 — Data yang menghalangi sebuah tahap dimatikan. Kembalian: nama data pertama yang ditemukan, atau null.
 * Updating = baris updating_sls (12.1). Galat query dilempar (tolak, jangan loloskan).
 */
async function isiTahap(kegiatanId: string, tahap: "ada_pelatihan" | "ada_translok" | "ada_updating"): Promise<string | null> {
  const db = getSupabaseAdmin();
  const hitung = async (tabel: string, saring?: { kolom: string; nilai: string[] }) => {
    let q = db.from(tabel).select("*", { count: "exact", head: true }).eq("kegiatan_id", kegiatanId);
    if (saring) q = q.in(saring.kolom, saring.nilai);
    const { count, error } = await q;
    if (error) throw new Error(`${tabel}: ${error.message}`);
    return count ?? 0;
  };
  // Updating tidak punya dokumen unggahan.
  if (tahap === "ada_updating") return (await hitung("updating_sls")) ? "pembagian SLS" : null;
  // Dokumen unggahan pada tab tahap tersebut (1 = Pelatihan, 4 = Perjadin & SPJ).
  const { data: jenis, error } = await db
    .from("master_jenis_upload")
    .select("jenis_id")
    .eq("tahap", tahap === "ada_pelatihan" ? 1 : 4);
  if (error) throw new Error(`master_jenis_upload: ${error.message}`);
  const jenisIds = (jenis ?? []).map((j) => String(j.jenis_id));
  if (jenisIds.length && (await hitung("dokumen_kegiatan", { kolom: "jenis_id", nilai: jenisIds }))) return "dokumen unggahan";

  if (tahap === "ada_pelatihan") {
    if (await hitung("sesi", { kolom: "kategori", nilai: ["PELATIHAN"] })) return "sesi pelatihan";
    return (await hitung("pulsa_bukti", { kolom: "termin", nilai: ["PELATIHAN"] })) ? "bukti pulsa pelatihan" : null;
  }
  if (await hitung("laporan_perjadin")) return "laporan perjalanan dinas";
  return (await hitung("dokumen_spj")) ? "dokumen SPJ" : null;
}

export async function GET(_req: Request, ctx: Ctx) {
  try {
    const { id } = await ctx.params;
    if (!RE_UUID.test(id)) return tidakAda();
    const s = await requireSession();
    const h = await getKegiatanHak(s.userId, id);
    // RL.2: sama dengan halaman detail; Petugas/Pengawas saja tidak berhak.
    if (!h || !(await bolehKegiatanDesktop(s.userId, id))) return tidakAda();

    const db = getSupabaseAdmin();
    const opIds = await operatorIdsLama(id);
    const dasar = h.kegiatan; // getKegiatanHak memakai select("*")
    const userIds = Array.from(new Set([...(h.kegiatan.ketua_tim_id ? [String(h.kegiatan.ketua_tim_id)] : []), ...opIds]));
    const nama = new Map<string, string>();
    let anggaran: { anggaran_id: string; label_ringkas: string } | null = null;
    await Promise.all([
      (async () => {
        if (!userIds.length) return;
        const { data } = await db.from("users").select("user_id, nama_lengkap").in("user_id", userIds);
        for (const u of data ?? []) nama.set(String(u.user_id), String(u.nama_lengkap));
      })(),
      (async () => {
        if (!h.kegiatan.anggaran_id) return;
        const { data } = await db
          .from("master_anggaran")
          .select("anggaran_id, label_ringkas")
          .eq("anggaran_id", String(h.kegiatan.anggaran_id))
          .maybeSingle();
        if (data) anggaran = { anggaran_id: String(data.anggaran_id), label_ringkas: String(data.label_ringkas) };
      })(),
    ]);
    return NextResponse.json({
      item: {
        ...h.kegiatan,
        folder_drive_id: undefined, // tidak dikirim ke browser
        catatan_selesai: undefined, // dibaca lewat /selesai (hak khusus)
        dasar_surat_tanggal: dasar.dasar_surat_tanggal ? tgl(dasar.dasar_surat_tanggal) : null,
        ketua_tim_nama: h.kegiatan.ketua_tim_id ? nama.get(String(h.kegiatan.ketua_tim_id)) ?? "-" : null,
        operators: opIds.map((u) => ({ user_id: u, nama: nama.get(u) ?? "-" })),
        operator_ids: opIds,
        anggaran,
      },
      hak: h.hak,
    });
  } catch (e) {
    const r = galatAuth(e);
    if (r) return r;
    console.error("[GET /api/kegiatan/[id]]", e);
    return NextResponse.json({ error: "Terjadi kesalahan server." }, { status: 500 });
  }
}

export async function PUT(req: Request, ctx: Ctx) {
  try {
    const { id } = await ctx.params;
    if (!RE_UUID.test(id)) return tidakAda();
    const s = await requireSession();
    const h = await getKegiatanHak(s.userId, id);
    if (!h) return tidakAda();
    if (String(h.kegiatan.status_kegiatan) === "ARSIP") {
      return NextResponse.json({ error: "Kegiatan yang sudah diarsipkan bersifat hanya-lihat." }, { status: 409 });
    }
    if (!h.hak.bisaUbah) return NextResponse.json({ error: "Anda tidak berhak mengubah kegiatan ini." }, { status: 403 });

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: "Body harus JSON." }, { status: 400 });
    }

    // Pola PUT (P2.5): data lama digabung dengan perubahan, lalu divalidasi penuh.
    const k = h.kegiatan;
    const opLama = await operatorIdsLama(id);
    const dasarLama = k;
    const ketuaLama = (k.ketua_tim_id as string | null) ?? null;
    const anggaranLama = (k.anggaran_id as string | null) ?? null;
    const gabung = {
      kode_kegiatan: k.kode_kegiatan,
      nama_kegiatan: k.nama_kegiatan,
      tipe_kegiatan: k.tipe_kegiatan,
      ketua_tim_id: ketuaLama,
      anggaran_id: anggaranLama,
      tgl_mulai: tgl(k.tgl_mulai),
      tgl_selesai: tgl(k.tgl_selesai),
      lokasi_pelatihan: k.lokasi_pelatihan,
      wajib_foto_sampel: k.wajib_foto_sampel,
      status_kegiatan: k.status_kegiatan,
      operator_ids: opLama,
      pulsa_pelatihan: k.pulsa_pelatihan,
      pulsa_pelatihan_tugas: k.pulsa_pelatihan_tugas,
      pulsa_pelatihan_pegawai: k.pulsa_pelatihan_pegawai,
      pulsa_lapangan: k.pulsa_lapangan,
      pulsa_lapangan_tugas: k.pulsa_lapangan_tugas,
      pulsa_lapangan_pegawai: k.pulsa_lapangan_pegawai,
      dasar_surat_pengirim: dasarLama.dasar_surat_pengirim,
      dasar_surat_nomor: dasarLama.dasar_surat_nomor,
      dasar_surat_tanggal: dasarLama.dasar_surat_tanggal ? tgl(dasarLama.dasar_surat_tanggal) : null,
      dasar_surat_perihal: dasarLama.dasar_surat_perihal,
      sebutan_tugas: dasarLama.sebutan_tugas,
      mode_cadangan: dasarLama.mode_cadangan,
      ada_pelatihan: dasarLama.ada_pelatihan,
      ada_translok: dasarLama.ada_translok,
      ada_updating: dasarLama.ada_updating,
      ...(body && typeof body === "object" ? (body as Record<string, unknown>) : {}),
    };
    const v = validateKegiatanInput(gabung);
    if (!v.ok) return NextResponse.json({ error: v.errors[0], errors: v.errors }, { status: 422 });
    const d = v.data;

    if (d.tipe_kegiatan !== k.tipe_kegiatan) {
      return NextResponse.json({ error: "Tipe kegiatan tidak dapat diubah setelah dibuat." }, { status: 422 });
    }
    if (d.kode_kegiatan && d.kode_kegiatan !== k.kode_kegiatan) {
      return NextResponse.json({ error: "Kode kegiatan tidak dapat diubah setelah dibuat." }, { status: 422 });
    }

    const ketuaBaru = d.ketua_tim_id ?? ketuaLama;
    if (!ketuaBaru) return NextResponse.json({ error: "Ketua Tim wajib dipilih." }, { status: 422 });
    if (d.operator_ids.includes(ketuaBaru)) {
      return NextResponse.json({ error: "Ketua Tim tidak perlu dipilih lagi sebagai Operator." }, { status: 422 });
    }

    const samaOperator =
      d.operator_ids.length === opLama.length && d.operator_ids.every((x) => opLama.includes(x));
    // Status Selesai hanya lewat /selesai (wajib alasan per tahap).
    if (d.status_kegiatan !== k.status_kegiatan && (d.status_kegiatan === "SELESAI" || k.status_kegiatan === "SELESAI")) {
      return NextResponse.json({ error: "Gunakan menu “Tandai selesai” atau “Batalkan selesai” untuk mengubah status ini." }, { status: 422 });
    }
    if (!h.hak.bisaKelolaTim) {
      if (ketuaBaru !== ketuaLama || !samaOperator || d.status_kegiatan !== k.status_kegiatan) {
        return NextResponse.json(
          { error: "Hanya Ketua Tim atau Admin yang dapat mengubah Ketua Tim, Operator, dan status." },
          { status: 403 }
        );
      }
    }

    const galat = await periksaRujukanKegiatan({
      ketuaId: ketuaBaru,
      operatorIds: d.operator_ids,
      anggaranId: d.anggaran_id,
      ketuaLama,
      tetapBoleh: [...(ketuaLama ? [ketuaLama] : []), ...opLama, ...(anggaranLama ? [anggaranLama] : [])],
    });
    if (galat.length) return NextResponse.json({ error: galat[0], errors: galat }, { status: 422 });

    // 10.1 — tahap hanya boleh dimatikan selama belum berisi data.
    for (const [tahap, label] of [
      ["ada_pelatihan", "Pelatihan"],
      ["ada_translok", "Translok"],
      ["ada_updating", "Updating"],
    ] as const) {
      if (dasarLama[tahap] !== true || d[tahap]) continue;
      const isi = await isiTahap(id, tahap);
      if (isi) return NextResponse.json({ error: `${label} tidak bisa dimatikan karena sudah ada ${isi}.` }, { status: 409 });
    }

    const db = getSupabaseAdmin();
    const { data: upd, error } = await db
      .from("kegiatan")
      .update({
        nama_kegiatan: d.nama_kegiatan,
        ketua_tim_id: ketuaBaru,
        anggaran_id: d.anggaran_id,
        tgl_mulai: d.tgl_mulai,
        tgl_selesai: d.tgl_selesai,
        lokasi_pelatihan: d.lokasi_pelatihan,
        wajib_foto_sampel: d.wajib_foto_sampel,
        status_kegiatan: d.status_kegiatan,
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
        ada_pelatihan: d.ada_pelatihan,
        ada_translok: d.ada_translok,
        ada_updating: d.ada_updating,
      })
      .eq("kegiatan_id", id)
      .neq("status_kegiatan", "ARSIP")
      .select("kegiatan_id");
    if (error) {
      console.error("[PUT /api/kegiatan/[id]]", error);
      return NextResponse.json({ error: "Gagal menyimpan perubahan." }, { status: 500 });
    }
    if (!upd || upd.length === 0) {
      return NextResponse.json({ error: "Kegiatan sudah diarsipkan atau tidak ditemukan." }, { status: 409 });
    }

    if (!samaOperator) {
      const dihapus = opLama.filter((x) => !d.operator_ids.includes(x));
      const ditambah = d.operator_ids.filter((x) => !opLama.includes(x));
      if (dihapus.length) {
        const { error: e1 } = await db
          .from("kegiatan_role")
          .delete()
          .eq("kegiatan_id", id)
          .eq("peran", "OPERATOR")
          .in("user_id", dihapus);
        if (e1) {
          console.error("[PUT /api/kegiatan/[id]] hapus operator", e1);
          return NextResponse.json({ error: "Data tersimpan, tetapi Operator gagal diperbarui. Simpan ulang." }, { status: 500 });
        }
      }
      if (ditambah.length) {
        const { error: e2 } = await db
          .from("kegiatan_role")
          .insert(ditambah.map((u) => ({ kegiatan_id: id, user_id: u, peran: "OPERATOR" })));
        if (e2) {
          console.error("[PUT /api/kegiatan/[id]] tambah operator", e2);
          return NextResponse.json({ error: "Data tersimpan, tetapi Operator gagal diperbarui. Simpan ulang." }, { status: 500 });
        }
      }
    }
    catatAudit(req, { userId: s.userId, aksi: "KEGIATAN_UBAH", entitas: "kegiatan", entitasId: id, kegiatanId: id, ringkasan: `Ubah kegiatan ${d.nama_kegiatan}`, metadata: { wajib_foto: d.wajib_foto_sampel, status: d.status_kegiatan } });
    return NextResponse.json({ item: { kegiatan_id: id } });
  } catch (e) {
    const r = galatAuth(e);
    if (r) return r;
    console.error("[PUT /api/kegiatan/[id]]", e);
    return NextResponse.json({ error: "Terjadi kesalahan server." }, { status: 500 });
  }
}

export async function PATCH(req: Request, ctx: Ctx) {
  try {
    const { id } = await ctx.params;
    if (!RE_UUID.test(id)) return tidakAda();
    const s = await requireSession();

    let body: { aksi?: unknown } = {};
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: "Body harus JSON." }, { status: 400 });
    }
    const aksi = String(body.aksi ?? "").toUpperCase();
    if (aksi !== "ARSIPKAN" && aksi !== "BATAL_ARSIP") {
      return NextResponse.json({ error: "Aksi tidak dikenal. Gunakan ARSIPKAN atau BATAL_ARSIP." }, { status: 422 });
    }

    const h = await getKegiatanHak(s.userId, id);
    if (!h) return tidakAda();
    if (aksi === "BATAL_ARSIP") {
      if (!h.isAdmin) return NextResponse.json({ error: "Hanya Admin yang dapat membatalkan arsip." }, { status: 403 });
      const { data, error } = await getSupabaseAdmin()
        .from("kegiatan")
        .update({ status_kegiatan: "SELESAI", archived_at: null })
        .eq("kegiatan_id", id)
        .eq("status_kegiatan", "ARSIP")
        .select("kegiatan_id");
      if (error) {
        console.error("[PATCH /api/kegiatan/[id]] batal arsip", error);
        return NextResponse.json({ error: "Gagal membatalkan arsip." }, { status: 500 });
      }
      if (!data?.length) return NextResponse.json({ error: "Kegiatan tidak sedang diarsipkan." }, { status: 409 });
      catatAudit(req, { userId: s.userId, aksi: "KEGIATAN_BATAL_ARSIP", entitas: "kegiatan", entitasId: id, kegiatanId: id, ringkasan: "Batalkan arsip kegiatan", metadata: null });
      return NextResponse.json({ ok: true });
    }
    if (String(h.kegiatan.status_kegiatan) === "ARSIP") {
      return NextResponse.json({ error: "Kegiatan sudah diarsipkan." }, { status: 409 });
    }
    if (!h.hak.bisaArsip) {
      return NextResponse.json({ error: "Hanya Ketua Tim atau Admin yang dapat mengarsipkan kegiatan." }, { status: 403 });
    }

    const { data, error } = await getSupabaseAdmin()
      .from("kegiatan")
      .update({ status_kegiatan: "ARSIP", archived_at: new Date().toISOString() })
      .eq("kegiatan_id", id)
      .neq("status_kegiatan", "ARSIP")
      .select("kegiatan_id");
    if (error) {
      console.error("[PATCH /api/kegiatan/[id]]", error);
      return NextResponse.json({ error: "Gagal mengarsipkan kegiatan." }, { status: 500 });
    }
    if (!data || data.length === 0) return NextResponse.json({ error: "Kegiatan sudah diarsipkan." }, { status: 409 });
    catatAudit(req, { userId: s.userId, aksi: "KEGIATAN_ARSIP", entitas: "kegiatan", entitasId: id, kegiatanId: id, ringkasan: "Arsipkan kegiatan", metadata: null });
    return NextResponse.json({ ok: true });
  } catch (e) {
    const r = galatAuth(e);
    if (r) return r;
    console.error("[PATCH /api/kegiatan/[id]]", e);
    return NextResponse.json({ error: "Terjadi kesalahan server." }, { status: 500 });
  }
}

/** Tabel turunan yang harus kosong sebelum kegiatan boleh dihapus permanen. */
const TABEL_TURUNAN = [
  "dokumentasi_umum",
  "dokumen_kegiatan",
  "surat_tugas",
  "penugasan_petugas",
  "sampel_lapangan",
  "laporan_perjadin",
  "dokumen_spj",
  "penilaian_header",
  "pulsa_bukti",
  "updating_sls",
  "sesi",
  "pulsa_peserta",
] as const;

export async function DELETE(_req: Request, ctx: Ctx) {
  try {
    const { id } = await ctx.params;
    if (!RE_UUID.test(id)) return tidakAda();
    const admin = await requireAdmin();

    const db = getSupabaseAdmin();
    const { data: ada } = await db.from("kegiatan").select("kegiatan_id, nama_kegiatan").eq("kegiatan_id", id).maybeSingle();
    if (!ada) return tidakAda();

    for (const t of TABEL_TURUNAN) {
      const { count, error } = await db.from(t).select("*", { count: "exact", head: true }).eq("kegiatan_id", id);
      if (error) {
        console.error(`[DELETE /api/kegiatan/[id]] hitung ${t}`, error);
        return NextResponse.json({ error: "Gagal memeriksa data turunan kegiatan." }, { status: 500 });
      }
      if ((count ?? 0) > 0) {
        return NextResponse.json(
          { error: "Kegiatan sudah memiliki data turunan (dokumen, sesi, penugasan, sampel, SPJ, pembagian SLS, dll). Arsipkan saja." },
          { status: 409 }
        );
      }
    }

    // kegiatan_role ikut terhapus (ON DELETE CASCADE), jadi Operator tidak hilang bila penghapusan ditolak.
    const { error } = await db.from("kegiatan").delete().eq("kegiatan_id", id);
    if (error) {
      if (error.code === "23503") {
        return NextResponse.json({ error: "Kegiatan masih dirujuk data lain. Arsipkan saja." }, { status: 409 });
      }
      console.error("[DELETE /api/kegiatan/[id]]", error);
      return NextResponse.json({ error: "Gagal menghapus kegiatan." }, { status: 500 });
    }
    catatAudit(_req, { userId: admin.userId, aksi: "KEGIATAN_HAPUS", entitas: "kegiatan", entitasId: id, kegiatanId: id, ringkasan: `Hapus kegiatan ${ada.nama_kegiatan}`, metadata: null });
    return NextResponse.json({ ok: true });
  } catch (e) {
    const r = galatAuth(e);
    if (r) return r;
    console.error("[DELETE /api/kegiatan/[id]]", e);
    return NextResponse.json({ error: "Terjadi kesalahan server." }, { status: 500 });
  }
}
