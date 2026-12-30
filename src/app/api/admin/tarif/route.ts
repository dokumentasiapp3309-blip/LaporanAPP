import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { getSupabaseAdmin } from "@/lib/supabase";
import { RE_UUID } from "@/lib/validators";
import { ambilSemua } from "@/lib/supabase-util";
import { hariIniWIB } from "@/lib/tanggal";
import { catatAudit } from "@/lib/audit";

/**
 * P2.4 — master_tarif_transport (khusus ADMIN). Tarif per pasangan (kec_asal -> kec_tujuan).
 * GET  ?kec_asal_id= -> { kecamatan[], default_kec_asal_id, kec_asal_id, items[] }
 *      (tanpa kec_asal_id: pakai default instansi, atau kecamatan pertama)
 * POST { kec_asal_id, tarif_rp? }  -> { ok, dibuat, dilewati }  (buat tarif flat ke semua kecamatan aktif, default 100000;
 *      pasangan yang sudah ada dilewati)
 * PUT  { tarif_id, tarif_rp?, is_aktif? } -> { ok }
 * PUT  { kec_asal_id, tarif_rp }          -> { ok, diubah }  (ubah massal tarif aktif asal tersebut)
 * PUT  { aksi:"SET_DEFAULT_ASAL", kec_asal_id } -> { ok, default_kec_asal_id }  (P6.1d: simpan pengaturan_instansi.default_kec_asal_id, id=1;
 *      kecamatan harus ada dan aktif)
 * GET juga mengembalikan default_valid (default menunjuk kecamatan aktif) dan default_jumlah_tarif (tarif aktif dari kecamatan default).
 */

const TARIF_DEFAULT = 100000;
const TARIF_MAKS = 10_000_000;

function errAuth(e: unknown): NextResponse | null {
  const m = e instanceof Error ? e.message : "";
  if (m === "UNAUTHORIZED") return NextResponse.json({ ok: false, error: "Belum login." }, { status: 401 });
  if (m === "MUST_CHANGE_PASSWORD")
    return NextResponse.json({ ok: false, error: "Wajib ganti password terlebih dahulu." }, { status: 401 });
  if (m === "FORBIDDEN") return NextResponse.json({ ok: false, error: "Hanya Admin." }, { status: 403 });
  return null;
}

function tarifValid(v: unknown): number | null {
  const n = typeof v === "string" ? (v.trim() === "" ? NaN : Number(v)) : v;
  if (typeof n !== "number" || !Number.isFinite(n) || n < 0 || n > TARIF_MAKS) return null;
  return Math.round(n);
}

/** Tanggal hari ini (zona Asia/Jakarta, UTC+7) format YYYY-MM-DD. */
function hariIni(): string {
  return hariIniWIB();
}

export async function GET(req: Request) {
  try {
    await requireAdmin();
    const db = getSupabaseAdmin();

    const { data: kec, error: kecErr } = await db
      .from("master_kecamatan")
      .select("kec_id, kode_kec, nama_kec")
      .eq("is_aktif", true)
      .order("nama_kec", { ascending: true });
    if (kecErr) {
      console.error("[tarif GET] kec", kecErr);
      return NextResponse.json({ ok: false, error: "Gagal membaca kecamatan." }, { status: 500 });
    }
    const kecamatan = kec ?? [];

    const { data: inst, error: instErr } = await db
      .from("pengaturan_instansi")
      .select("default_kec_asal_id")
      .eq("id", 1)
      .maybeSingle();
    if (instErr) {
      console.error("[tarif GET] instansi", instErr);
      return NextResponse.json({ ok: false, error: "Gagal membaca pengaturan instansi." }, { status: 500 });
    }
    const defaultAsal: string | null = inst?.default_kec_asal_id ?? null;
    const defaultValid = Boolean(defaultAsal && kecamatan.some((k) => k.kec_id === defaultAsal));
    let defaultJumlahTarif = 0;
    if (defaultAsal && defaultValid) {
      const { count, error: hitungErr } = await db
        .from("master_tarif_transport")
        .select("tarif_id", { count: "exact", head: true })
        .eq("kec_asal_id", defaultAsal)
        .eq("is_aktif", true);
      if (hitungErr) {
        console.error("[tarif GET] hitung", hitungErr);
        return NextResponse.json({ ok: false, error: "Gagal membaca tarif." }, { status: 500 });
      }
      defaultJumlahTarif = count ?? 0;
    }

    const diminta = new URL(req.url).searchParams.get("kec_asal_id");
    const asal =
      (diminta && kecamatan.some((k) => k.kec_id === diminta) ? diminta : null) ??
      (defaultAsal && kecamatan.some((k) => k.kec_id === defaultAsal) ? defaultAsal : null) ??
      kecamatan[0]?.kec_id ??
      null;

    let items: unknown[] = [];
    if (asal) {
      const { data, error } = await db
        .from("master_tarif_transport")
        .select("tarif_id, kec_tujuan_id, tarif_rp, berlaku_mulai, is_aktif")
        .eq("kec_asal_id", asal)
        .limit(1000);
      if (error) {
        console.error("[tarif GET] tarif", error);
        return NextResponse.json({ ok: false, error: "Gagal membaca tarif." }, { status: 500 });
      }
      const nama = new Map(kecamatan.map((k) => [k.kec_id, k.nama_kec]));
      items = (data ?? [])
        .map((t) => ({
          tarif_id: t.tarif_id,
          kec_tujuan_id: t.kec_tujuan_id,
          nama_tujuan: nama.get(t.kec_tujuan_id) ?? "(kecamatan nonaktif)",
          tarif_rp: Number(t.tarif_rp),
          berlaku_mulai: t.berlaku_mulai,
          is_aktif: t.is_aktif,
        }))
        .sort((a, b) => a.nama_tujuan.localeCompare(b.nama_tujuan, "id"));
    }

    return NextResponse.json({
      kecamatan,
      default_kec_asal_id: defaultAsal,
      default_valid: defaultValid,
      default_jumlah_tarif: defaultJumlahTarif,
      kec_asal_id: asal,
      items,
    });
  } catch (e) {
    return errAuth(e) ?? NextResponse.json({ ok: false, error: "Terjadi kesalahan server." }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const admin = await requireAdmin();
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    const asal = typeof body?.kec_asal_id === "string" ? body.kec_asal_id : "";
    if (!body || !asal) return NextResponse.json({ ok: false, error: "kec_asal_id wajib." }, { status: 400 });
    const tarif = body.tarif_rp === undefined ? TARIF_DEFAULT : tarifValid(body.tarif_rp);
    if (tarif === null) {
      return NextResponse.json({ ok: false, error: `Tarif harus angka 0–${TARIF_MAKS}.` }, { status: 422 });
    }

    const db = getSupabaseAdmin();
    const { data: kec, error: kecErr } = await db.from("master_kecamatan").select("kec_id").eq("is_aktif", true);
    if (kecErr) {
      console.error("[tarif POST] kec", kecErr);
      return NextResponse.json({ ok: false, error: "Gagal membaca kecamatan." }, { status: 500 });
    }
    const aktif = (kec ?? []).map((k) => k.kec_id as string);
    if (!aktif.includes(asal)) {
      return NextResponse.json({ ok: false, error: "Kecamatan asal tidak ditemukan atau nonaktif." }, { status: 422 });
    }

    let ada: { kec_tujuan_id: string }[];
    try {
      ada = await ambilSemua((dari, sampai) =>
        db.from("master_tarif_transport").select("kec_tujuan_id").eq("kec_asal_id", asal).order("tarif_id").range(dari, sampai),
      );
    } catch (adaErr) {
      console.error("[tarif POST] baca", adaErr);
      return NextResponse.json({ ok: false, error: "Gagal membaca tarif." }, { status: 500 });
    }
    const sudah = new Set(ada.map((r) => r.kec_tujuan_id));
    const baru = aktif
      .filter((t) => !sudah.has(t))
      .map((t) => ({
        kec_asal_id: asal,
        kec_tujuan_id: t,
        tarif_rp: tarif,
        berlaku_mulai: hariIni(),
        is_aktif: true,
      }));
    if (baru.length) {
      const { error } = await db.from("master_tarif_transport").insert(baru);
      if (error) {
        console.error("[tarif POST] insert", error);
        return NextResponse.json({ ok: false, error: "Gagal membuat tarif." }, { status: 500 });
      }
    }
    catatAudit(req, { userId: admin.userId, aksi: "TARIF_BUAT", entitas: "master_tarif_transport", entitasId: asal, ringkasan: `Buat ${baru.length} tarif`, metadata: { tarif, dibuat: baru.length } });
    return NextResponse.json({ ok: true, dibuat: baru.length, dilewati: aktif.length - baru.length });
  } catch (e) {
    return errAuth(e) ?? NextResponse.json({ ok: false, error: "Terjadi kesalahan server." }, { status: 500 });
  }
}

export async function PUT(req: Request) {
  try {
    const admin = await requireAdmin();
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body) return NextResponse.json({ ok: false, error: "Body tidak valid." }, { status: 400 });
    const db = getSupabaseAdmin();

    // P6.1d: simpan kecamatan asal default instansi (pengaturan_instansi id=1).
    if (body.aksi === "SET_DEFAULT_ASAL") {
      const asal = typeof body.kec_asal_id === "string" ? body.kec_asal_id : "";
      if (!RE_UUID.test(asal)) return NextResponse.json({ ok: false, error: "kec_asal_id tidak valid." }, { status: 422 });
      const { data: kec, error: kecErr } = await db
        .from("master_kecamatan")
        .select("kec_id")
        .eq("kec_id", asal)
        .eq("is_aktif", true)
        .maybeSingle();
      if (kecErr) {
        console.error("[tarif PUT default] kec", kecErr);
        return NextResponse.json({ ok: false, error: "Gagal membaca kecamatan." }, { status: 500 });
      }
      if (!kec) return NextResponse.json({ ok: false, error: "Kecamatan tidak ditemukan atau nonaktif." }, { status: 422 });

      const { data: instLama, error: lamaErr } = await db.from("pengaturan_instansi").select("default_kec_asal_id").eq("id", 1).maybeSingle();
      if (lamaErr) {
        console.error("[tarif PUT default] baca", lamaErr);
        return NextResponse.json({ ok: false, error: "Gagal membaca pengaturan instansi." }, { status: 500 });
      }

      const { data: upd, error: updErr } = await db
        .from("pengaturan_instansi")
        .update({ default_kec_asal_id: asal })
        .eq("id", 1)
        .select("id");
      if (updErr) {
        console.error("[tarif PUT default] update", updErr);
        return NextResponse.json({ ok: false, error: "Gagal menyimpan kecamatan asal default." }, { status: 500 });
      }
      if (!upd?.length) {
        // Baris pengaturan belum ada: buat (id=1).
        const { error: insErr } = await db.from("pengaturan_instansi").upsert({ id: 1, default_kec_asal_id: asal }, { onConflict: "id" });
        if (insErr) {
          console.error("[tarif PUT default] upsert", insErr);
          return NextResponse.json({ ok: false, error: "Baris pengaturan_instansi (id=1) belum ada dan gagal dibuat. Isi data instansi di Pengaturan lebih dulu." }, { status: 409 });
        }
      }
      catatAudit(req, { userId: admin.userId, aksi: "TARIF_DEFAULT_ASAL", entitas: "pengaturan_instansi", entitasId: asal, ringkasan: "Ubah kecamatan asal default", metadata: { lama: instLama?.default_kec_asal_id ?? null, baru: asal } });
      return NextResponse.json({ ok: true, default_kec_asal_id: asal });
    }

    // Ubah massal.
    if (typeof body.tarif_id !== "string" && typeof body.kec_asal_id === "string") {
      if (!RE_UUID.test(body.kec_asal_id)) return NextResponse.json({ ok: false, error: "kec_asal_id tidak valid." }, { status: 422 });
      const tarif = tarifValid(body.tarif_rp);
      if (tarif === null) {
        return NextResponse.json({ ok: false, error: `Tarif harus angka 0–${TARIF_MAKS}.` }, { status: 422 });
      }
      let sebelum: { kec_tujuan_id: string; tarif_rp: number | string }[];
      try {
        const asalId = body.kec_asal_id;
        sebelum = await ambilSemua((dari, sampai) =>
          db.from("master_tarif_transport").select("kec_tujuan_id, tarif_rp").eq("kec_asal_id", asalId).eq("is_aktif", true).order("tarif_id").range(dari, sampai),
        );
      } catch (bacaErr) {
        console.error("[tarif PUT massal] baca", bacaErr);
        return NextResponse.json({ ok: false, error: "Gagal membaca tarif." }, { status: 500 });
      }
      const { data, error } = await db
        .from("master_tarif_transport")
        .update({ tarif_rp: tarif })
        .eq("kec_asal_id", body.kec_asal_id)
        .eq("is_aktif", true)
        .select("tarif_id");
      if (error) {
        console.error("[tarif PUT massal]", error);
        return NextResponse.json({ ok: false, error: "Gagal mengubah tarif." }, { status: 500 });
      }
      catatAudit(req, { userId: admin.userId, aksi: "TARIF_UBAH_MASSAL", entitas: "master_tarif_transport", entitasId: body.kec_asal_id, ringkasan: `Ubah massal ${data?.length ?? 0} tarif`, metadata: { tarif, lama: sebelum.map((r) => [r.kec_tujuan_id, Number(r.tarif_rp)]) }, maksMetadata: 20000 });
      return NextResponse.json({ ok: true, diubah: data?.length ?? 0 });
    }

    // Ubah satu baris.
    const id = typeof body.tarif_id === "string" ? body.tarif_id : "";
    if (!id) return NextResponse.json({ ok: false, error: "tarif_id atau kec_asal_id wajib." }, { status: 400 });
    if (!RE_UUID.test(id)) return NextResponse.json({ ok: false, error: "tarif_id tidak valid." }, { status: 422 });
    const update: Record<string, unknown> = {};
    if (body.tarif_rp !== undefined) {
      const tarif = tarifValid(body.tarif_rp);
      if (tarif === null) {
        return NextResponse.json({ ok: false, error: `Tarif harus angka 0–${TARIF_MAKS}.` }, { status: 422 });
      }
      update.tarif_rp = tarif;
    }
    if (body.is_aktif !== undefined) {
      if (typeof body.is_aktif !== "boolean") {
        return NextResponse.json({ ok: false, error: "is_aktif harus true/false." }, { status: 422 });
      }
      update.is_aktif = body.is_aktif;
    }
    if (!Object.keys(update).length) {
      return NextResponse.json({ ok: false, error: "Tidak ada perubahan." }, { status: 400 });
    }
    const { data: lama, error: lamaErr } = await db
      .from("master_tarif_transport")
      .select("kec_asal_id, kec_tujuan_id, tarif_rp, is_aktif")
      .eq("tarif_id", id)
      .maybeSingle();
    if (lamaErr) {
      console.error("[tarif PUT] baca", lamaErr);
      return NextResponse.json({ ok: false, error: "Gagal membaca tarif." }, { status: 500 });
    }
    const { data, error } = await db
      .from("master_tarif_transport")
      .update(update)
      .eq("tarif_id", id)
      .select("tarif_id");
    if (error) {
      console.error("[tarif PUT]", error);
      return NextResponse.json({ ok: false, error: "Gagal mengubah tarif." }, { status: 500 });
    }
    if (!data?.length) return NextResponse.json({ ok: false, error: "Tarif tidak ditemukan." }, { status: 404 });
    catatAudit(req, { userId: admin.userId, aksi: "TARIF_UBAH", entitas: "master_tarif_transport", entitasId: id, ringkasan: "Ubah tarif", metadata: { lama, baru: update } });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return errAuth(e) ?? NextResponse.json({ ok: false, error: "Terjadi kesalahan server." }, { status: 500 });
  }
}
