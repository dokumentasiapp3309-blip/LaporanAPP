import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { getSupabaseAdmin } from "@/lib/supabase";
import { catatAudit } from "@/lib/audit";
import { ambilSemua } from "@/lib/supabase-util";
import { hariIniWIB } from "@/lib/tanggal";

/**
 * P2.1 — Arsipkan kegiatan tahun sebelumnya + ubah Tahun Aktif. Khusus ADMIN.
 * POST { tahun } -> { archivedCount, tahunAktif }
 *
 * `tahun` = Tahun Aktif BARU. Semua kegiatan dengan tahun_anggaran < tahun yang
 * belum ARSIP diubah menjadi status_kegiatan = 'ARSIP' (+ archived_at), lalu
 * pengaturan_instansi.tahun_aktif = tahun. Idempotent: aman diulang bila langkah
 * kedua gagal. Tidak ada penghapusan data.
 */

class ValidationError extends Error {}

type Sebelum = { kegiatan_id: string; status_kegiatan: string };

async function archiveKegiatanByYear(tahun: number): Promise<{ archivedCount: number; sebelum: Sebelum[]; tahunGagal: boolean }> {
  const db = getSupabaseAdmin();

  const { data: cfg, error: cErr } = await db
    .from("pengaturan_instansi")
    .select("tahun_aktif")
    .eq("id", 1)
    .maybeSingle();
  if (cErr) throw cErr;
  if (!cfg) throw new ValidationError("Pengaturan instansi belum ada. Simpan pengaturan instansi lebih dulu.");
  if (tahun < cfg.tahun_aktif)
    throw new ValidationError(`Tahun tidak boleh lebih kecil dari Tahun Aktif saat ini (${cfg.tahun_aktif}).`);

  const now = new Date().toISOString();
  // Status lama dibaca dulu agar bisa dipulihkan dari log.
  const calon = await ambilSemua<Sebelum>((dari, sampai) =>
    db.from("kegiatan").select("kegiatan_id, status_kegiatan").lt("tahun_anggaran", tahun).neq("status_kegiatan", "ARSIP").order("kegiatan_id").range(dari, sampai),
  );
  const { data: diarsipkan, error: aErr } = await db
    .from("kegiatan")
    .update({ status_kegiatan: "ARSIP", archived_at: now })
    .lt("tahun_anggaran", tahun)
    .neq("status_kegiatan", "ARSIP")
    .select("kegiatan_id");
  if (aErr) throw aErr;

  const { error: uErr } = await db
    .from("pengaturan_instansi")
    .update({ tahun_aktif: tahun, updated_at: now })
    .eq("id", 1);
  const diubah = new Set((diarsipkan ?? []).map((k) => k.kegiatan_id));
  return { archivedCount: diubah.size, sebelum: calon.filter((k) => diubah.has(k.kegiatan_id)), tahunGagal: Boolean(uErr) };
}

export async function POST(req: Request) {
  try {
    const admin = await requireAdmin();

    let body: Record<string, unknown>;
    try {
      body = (await req.json()) as Record<string, unknown>;
    } catch {
      return NextResponse.json({ error: "Body JSON tidak valid." }, { status: 400 });
    }

    const tahun = Number(body.tahun);
    if (!Number.isInteger(tahun) || tahun < 2000 || tahun > 2100)
      return NextResponse.json({ error: "Tahun harus bilangan bulat 2000–2100." }, { status: 400 });
    const tahunMaks = Number(hariIniWIB().slice(0, 4)) + 1;
    if (tahun > tahunMaks)
      return NextResponse.json({ error: `Tahun Aktif baru paling besar ${tahunMaks}.` }, { status: 400 });

    try {
      const { archivedCount, sebelum, tahunGagal } = await archiveKegiatanByYear(tahun);
      catatAudit(req, { userId: admin.userId, aksi: "ARSIP_TAHUN", entitas: "kegiatan", entitasId: null, ringkasan: `Arsip tahun ${tahun}: ${archivedCount} kegiatan${tahunGagal ? " (Tahun Aktif gagal diubah)" : ""}`, metadata: { tahun, archivedCount, statusLama: sebelum.map((k) => [k.kegiatan_id, k.status_kegiatan]) }, maksMetadata: 100000 });
      if (tahunGagal)
        return NextResponse.json(
          { error: "Kegiatan sudah diarsipkan, tetapi Tahun Aktif gagal diubah. Ulangi proses ini." },
          { status: 500 }
        );
      return NextResponse.json({ archivedCount, tahunAktif: tahun });
    } catch (e) {
      if (e instanceof ValidationError) return NextResponse.json({ error: e.message }, { status: 400 });
      throw e;
    }
  } catch (e) {
    const msg = e instanceof Error ? e.message : "";
    if (msg === "UNAUTHORIZED") return NextResponse.json({ error: "Belum login." }, { status: 401 });
    if (msg === "MUST_CHANGE_PASSWORD")
      return NextResponse.json({ error: "Wajib ganti password terlebih dahulu." }, { status: 403 });
    if (msg === "FORBIDDEN") return NextResponse.json({ error: "Hanya Admin yang dapat mengakses." }, { status: 403 });
    console.error("[api/admin/arsip-tahun]", e);
    return NextResponse.json({ error: "Terjadi kesalahan server." }, { status: 500 });
  }
}
