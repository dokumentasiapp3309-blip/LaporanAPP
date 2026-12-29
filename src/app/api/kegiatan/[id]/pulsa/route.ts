// PL.1 — Bukti transfer pulsa.
// GET -> {aktif, saya, monitoring?}   GET ?lihat=bukti_id -> isi gambar (lewat API agar tidak kena 429 Google)
// POST multipart {file, termin} (milik sendiri, maks 3)
// PUT {termin, user_id, ikut: true|false|null} (pengelola)   PATCH {termin, dikirim: boolean} (pengelola)   DELETE ?bukti_id= (pengelola)
import { kirimFoto } from "@/lib/foto-respons";
import { NextResponse } from "next/server";
import { getKegiatanHak, requireSession } from "@/lib/auth";
import { getSupabaseAdmin } from "@/lib/supabase";
import { tautanBerkas } from "@/lib/berkas";
import { ambilSemua } from "@/lib/supabase-util";
import { ensureSubfolder, pastikanFolderKegiatan, pesanGalatDrive, trashDriveFile, uploadFileToDrive } from "@/lib/drive";
import { periksaFileFoto } from "@/lib/sampel-foto";
import { isiBerkasCocok, PESAN_ISI_TIDAK_COCOK, RE_UUID } from "@/lib/validators";
import { MAKS_FOTO_PULSA, TERMIN_PULSA, dikirimPada, hitungWajib, kolomDikirim, pengaturanTermin, type TerminPulsa } from "@/lib/pulsa";
import { catatAudit } from "@/lib/audit";

type Ctx = { params: Promise<{ id: string }> };
type Bukti = { bukti_id: string; user_id: string; termin: string; urutan: number; drive_file_id: string; drive_url: string };

const galat = (status: number, error: string) => NextResponse.json({ error }, { status });
const terminSah = (v: unknown): v is TerminPulsa => (TERMIN_PULSA as readonly unknown[]).includes(v);

async function siap(ctx: Ctx) {
  const s = await requireSession();
  const { id } = await ctx.params;
  const h = RE_UUID.test(id) ? await getKegiatanHak(s.userId, id) : null;
  if (!h) throw new Error("NOT_FOUND");
  // Pemantau: Admin, Viewer, Ketua Tim/pembuat, Operator (juga saat ARSIP). Pengawas/Supervisi tidak.
  const pantau = h.isAdmin || h.isViewer || h.hak.peranSaya.some((p) => ["Ketua Tim", "Pembuat", "Operator"].includes(p));
  return { id, uid: s.userId, h, pantau, arsip: h.kegiatan.status_kegiatan === "ARSIP", db: getSupabaseAdmin() };
}

function tangani(e: unknown) {
  const m = e instanceof Error ? e.message : "";
  if (m === "UNAUTHORIZED") return galat(401, "Sesi berakhir. Silakan login ulang.");
  if (m === "MUST_CHANGE_PASSWORD") return galat(403, "Anda wajib mengganti password dulu.");
  if (m === "FORBIDDEN") return galat(403, "Akses ditolak.");
  if (m === "NOT_FOUND") return galat(404, "Kegiatan tidak ditemukan.");
  console.error("[pulsa]", e);
  return galat(500, pesanGalatDrive(e, "Terjadi kesalahan server."));
}

/** Penugasan, pegawai, dan pengecualian satu kegiatan (opsional hanya satu user). `tambahan`: user lain yang namanya ikut dibaca. */
async function dataWajib(id: string, hanyaUid?: string, tambahan: string[] = []) {
  const db = getSupabaseAdmin();
  const penugasan = await ambilSemua<{ user_id: string; status_tugas: string | null }>((a, b) => {
    let q = db.from("penugasan_petugas").select("tugas_id, user_id, status_tugas").eq("kegiatan_id", id);
    if (hanyaUid) q = q.eq("user_id", hanyaUid);
    return q.order("tugas_id").range(a, b);
  });
  const ids = Array.from(new Set([...penugasan.map((p) => p.user_id), ...tambahan]));
  const users = new Map<string, { nama: string; pegawai: string }>();
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error } = await db.from("users").select("user_id, nama_lengkap, status_pegawai").in("user_id", ids.slice(i, i + 200));
    if (error) throw error;
    for (const u of data ?? []) users.set(String(u.user_id), { nama: String(u.nama_lengkap), pegawai: String(u.status_pegawai) });
  }
  const { data: manual, error } = await db.from("pulsa_peserta").select("termin, user_id, ikut").eq("kegiatan_id", id);
  if (error) throw error;
  const pegawai = new Map([...users].map(([k, v]) => [k, v.pegawai]));
  const wajib = (k: Record<string, unknown>, t: TerminPulsa) =>
    hitungWajib(
      pengaturanTermin(k, t),
      penugasan,
      pegawai,
      new Map((manual ?? []).filter((m) => m.termin === t).map((m) => [String(m.user_id), m.ikut === true])),
    );
  return { penugasan, users, manual: manual ?? [], wajib };
}

const foto = (f: Bukti, kegiatanId: string, userId: string) => ({
  bukti_id: f.bukti_id,
  urutan: f.urutan,
  drive_url: tautanBerkas(userId, f.drive_file_id),
  thumb_url: `/api/kegiatan/${kegiatanId}/pulsa?lihat=${f.bukti_id}&ukuran=kecil`,
});

/** Isi satu foto bukti: pemantau semua, selain itu hanya milik sendiri (tidak berhak -> 404). */
async function kirimGambar(a: Awaited<ReturnType<typeof siap>>, buktiId: string, kecil: boolean) {
  if (!RE_UUID.test(buktiId)) return galat(422, "bukti_id tidak valid.");
  let q = a.db.from("pulsa_bukti").select("drive_file_id").eq("bukti_id", buktiId).eq("kegiatan_id", a.id);
  if (!a.pantau) q = q.eq("user_id", a.uid);
  const { data, error } = await q.maybeSingle();
  if (error) throw error;
  if (!data?.drive_file_id) return galat(404, "Foto tidak ditemukan.");
  return kirimFoto(String(data.drive_file_id), kecil);
}

export async function GET(req: Request, ctx: Ctx) {
  try {
    const a = await siap(ctx);
    const lihat = new URL(req.url).searchParams.get("lihat");
    if (lihat) return await kirimGambar(a, lihat, new URL(req.url).searchParams.get("ukuran") === "kecil");
    if (new URL(req.url).searchParams.has("saya")) a.pantau = false; // tampilan HP: data sendiri saja
    const k = a.h.kegiatan;
    const aktif = TERMIN_PULSA.filter((t) => pengaturanTermin(k, t).aktif);
    if (!aktif.length) return NextResponse.json({ aktif, saya: {}, monitoring: null });
    const bukti = await ambilSemua<Bukti>((x, y) => {
      let q = a.db.from("pulsa_bukti").select("bukti_id, user_id, termin, urutan, drive_file_id, drive_url").eq("kegiatan_id", a.id);
      if (!a.pantau) q = q.eq("user_id", a.uid);
      return q.order("bukti_id").range(x, y);
    });
    // Pemilik bukti yang penugasannya sudah dihapus tetap tampil di monitoring agar fotonya bisa dihapus.
    const pemilik = Array.from(new Set(bukti.map((f) => f.user_id)));
    const d = await dataWajib(a.id, a.pantau ? undefined : a.uid, pemilik);
    const bertugas = new Set(d.penugasan.map((p) => p.user_id));
    const milik = (t: string, u: string) => bukti.filter((f) => f.termin === t && f.user_id === u).sort((p, q) => p.urutan - q.urutan).map((f) => foto(f, a.id, a.uid));
    const saya = Object.fromEntries(aktif.map((t) => [t, { wajib: !!dikirimPada(k, t) && d.wajib(k, t).has(a.uid), foto: milik(t, a.uid) }]));
    const monitoring = a.pantau
      ? Object.fromEntries(
          aktif.map((t) => {
            const w = d.wajib(k, t);
            const lepas = bukti.filter((f) => f.termin === t && !bertugas.has(f.user_id)).map((f) => f.user_id);
            const orang = Array.from(new Set([...bertugas, ...lepas])).map((u) => ({
              user_id: u,
              nama: d.users.get(u)?.nama ?? "-",
              pegawai: d.users.get(u)?.pegawai ?? "-",
              tugas: Array.from(new Set(d.penugasan.filter((p) => p.user_id === u).map((p) => p.status_tugas))),
              wajib: w.has(u),
              tanpaTugas: !bertugas.has(u),
              manual: bertugas.has(u) ? (d.manual.find((m) => m.termin === t && m.user_id === u)?.ikut ?? null) : null,
              foto: milik(t, u),
            }));
            orang.sort((p, q) => p.nama.localeCompare(q.nama, "id"));
            return [t, { total: w.size, sudah: orang.filter((o) => o.wajib && o.foto.length).length, orang }];
          }),
        )
      : null;
    const dikirim = Object.fromEntries(aktif.map((t) => [t, dikirimPada(k, t)]));
    return NextResponse.json({ aktif, saya, monitoring, dikirim, bisa_kelola: a.h.hak.bisaUbah, arsip: a.arsip, maks: MAKS_FOTO_PULSA });
  } catch (e) {
    return tangani(e);
  }
}

export async function POST(req: Request, ctx: Ctx) {
  try {
    const a = await siap(ctx);
    if (a.arsip) return galat(409, "Kegiatan diarsipkan.");
    const form = await req.formData().catch(() => null);
    const termin = form?.get("termin");
    const file = form?.get("file");
    if (!terminSah(termin)) return galat(422, "Termin tidak valid.");
    if (!(file instanceof File)) return galat(422, "File foto wajib dikirim.");
    const pesan = periksaFileFoto(file.name, file.size);
    if (pesan) return galat(422, pesan);
  if (!(await isiBerkasCocok(file, file.name))) return galat(422, PESAN_ISI_TIDAK_COCOK);
    const kg = a.h.kegiatan;
    if (!dikirimPada(kg, termin)) return galat(409, "Pulsa termin ini belum ditandai dikirim.");
    const d = await dataWajib(a.id, a.uid);
    if (!d.wajib(kg, termin).has(a.uid)) return galat(403, "Anda tidak terdaftar sebagai penerima pulsa termin ini.");

    const { data: ada, error: eAda } = await a.db.from("pulsa_bukti").select("urutan").eq("kegiatan_id", a.id).eq("termin", termin).eq("user_id", a.uid);
    if (eAda) throw eAda;
    const urutan = [1, 2, 3].find((n) => !(ada ?? []).some((f) => f.urutan === n));
    if (!urutan) return galat(409, `Foto maksimal ${MAKS_FOTO_PULSA} per termin.`);

    const folderKegiatan = await pastikanFolderKegiatan({
      tahunAnggaran: kg.tahun_anggaran as number,
      kodeKegiatan: String(kg.kode_kegiatan),
      namaKegiatan: String(kg.nama_kegiatan),
      kegiatanFolderId: (kg.folder_drive_id as string | null) ?? undefined,
    });
    if (folderKegiatan !== kg.folder_drive_id) {
      await a.db.from("kegiatan").update({ folder_drive_id: folderKegiatan }).eq("kegiatan_id", a.id);
    }
    const png = file.name.toLowerCase().endsWith(".png");
    const up = await uploadFileToDrive({
      buffer: Buffer.from(await file.arrayBuffer()),
      fileName: `pulsa_${termin.toLowerCase()}_${a.uid.slice(0, 8)}_${urutan}_${Date.now()}.${png ? "png" : "jpg"}`,
      mimeType: png ? "image/png" : "image/jpeg",
      folderId: await ensureSubfolder(folderKegiatan, "Bukti Pulsa"),
    });
    const { data, error } = await a.db
      .from("pulsa_bukti")
      .insert({ kegiatan_id: a.id, user_id: a.uid, termin, urutan, drive_file_id: up.fileId, drive_url: up.url })
      .select("bukti_id, user_id, termin, urutan, drive_file_id, drive_url")
      .single();
    if (error) {
      await trashDriveFile(up.fileId).catch(() => {});
      if (error.code === "23505") return galat(409, "Foto bentrok dengan unggahan lain, coba lagi.");
      throw error;
    }
    return NextResponse.json({ item: foto(data as Bukti, a.id, a.uid) }, { status: 201 });
  } catch (e) {
    return tangani(e);
  }
}

export async function PUT(req: Request, ctx: Ctx) {
  try {
    const a = await siap(ctx);
    if (!a.h.hak.bisaUbah) return galat(403, "Hanya pengelola kegiatan.");
    const b = (await req.json().catch(() => null)) as { termin?: unknown; user_id?: unknown; ikut?: unknown } | null;
    const termin = b?.termin;
    const uid = String(b?.user_id ?? "");
    const ikut = b?.ikut;
    if (!terminSah(termin) || !RE_UUID.test(uid) || !(ikut === null || typeof ikut === "boolean")) return galat(422, "Data tidak valid.");
    const d = await dataWajib(a.id, uid);
    if (!d.penugasan.length) return galat(422, "Orang ini tidak punya penugasan di kegiatan ini.");
    const { error } =
      ikut === null
        ? await a.db.from("pulsa_peserta").delete().eq("kegiatan_id", a.id).eq("termin", termin).eq("user_id", uid)
        : await a.db.from("pulsa_peserta").upsert({ kegiatan_id: a.id, termin, user_id: uid, ikut });
    if (error) throw error;
    catatAudit(req, { userId: a.uid, aksi: "PULSA_PESERTA", entitas: "pulsa_peserta", entitasId: uid, kegiatanId: a.id, ringkasan: "Ubah peserta pulsa", metadata: { termin, ikut } });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return tangani(e);
  }
}

export async function PATCH(req: Request, ctx: Ctx) {
  try {
    const a = await siap(ctx);
    if (!a.h.hak.bisaUbah) return galat(403, "Hanya pengelola kegiatan.");
    const b = (await req.json().catch(() => null)) as { termin?: unknown; dikirim?: unknown } | null;
    const termin = b?.termin;
    if (!terminSah(termin) || typeof b?.dikirim !== "boolean") return galat(422, "Data tidak valid.");
    if (!pengaturanTermin(a.h.kegiatan, termin).aktif) return galat(409, "Pulsa termin ini tidak diaktifkan.");
    if (!b.dikirim) {
      const { count, error } = await a.db.from("pulsa_bukti").select("bukti_id", { count: "exact", head: true }).eq("kegiatan_id", a.id).eq("termin", termin);
      if (error) throw error;
      if (count) return galat(409, "Sudah ada foto bukti, tanda tidak bisa dibatalkan.");
    }
    const { error } = await a.db
      .from("kegiatan")
      .update({ [kolomDikirim(termin)]: b.dikirim ? new Date().toISOString() : null })
      .eq("kegiatan_id", a.id);
    if (error) throw error;
    catatAudit(req, { userId: a.uid, aksi: "PULSA_DIKIRIM", entitas: "kegiatan", entitasId: null, kegiatanId: a.id, ringkasan: `${b.dikirim ? "Tandai" : "Batalkan tanda"} pulsa dikirim (${termin})`, metadata: null });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return tangani(e);
  }
}

export async function DELETE(req: Request, ctx: Ctx) {
  try {
    const a = await siap(ctx);
    if (!a.h.hak.bisaUbah) return galat(403, "Hanya pengelola kegiatan yang boleh menghapus foto.");
    const buktiId = new URL(req.url).searchParams.get("bukti_id") ?? "";
    if (!RE_UUID.test(buktiId)) return galat(422, "bukti_id tidak valid.");
    const { data, error } = await a.db.from("pulsa_bukti").delete().eq("bukti_id", buktiId).eq("kegiatan_id", a.id).select("drive_file_id");
    if (error) throw error;
    if (!data?.length) return galat(404, "Foto tidak ditemukan.");
    const driveDihapus = await trashDriveFile(String(data[0].drive_file_id)).then(() => true, () => false);
    catatAudit(req, { userId: a.uid, aksi: "PULSA_BUKTI_HAPUS", entitas: "pulsa_bukti", entitasId: buktiId, kegiatanId: a.id, ringkasan: "Hapus bukti pulsa", metadata: null });
    return NextResponse.json({ ok: true, driveDihapus });
  } catch (e) {
    return tangani(e);
  }
}
