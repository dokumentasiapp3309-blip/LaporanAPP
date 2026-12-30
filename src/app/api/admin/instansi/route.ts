import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { getSupabaseAdmin } from "@/lib/supabase";
import { catatAudit } from "@/lib/audit";
import { ambilSemua } from "@/lib/supabase-util";

/**
 * P2.1 — CRUD pengaturan_instansi (baris tunggal id = 1). Khusus ADMIN.
 * GET -> { instansi, opsi: { users[], kecamatan[] }, belumArsip{tahun: jumlah}, pejabatNonaktif[] }
 * PUT -> { instansi }
 */

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function errorResponse(e: unknown) {
  const msg = e instanceof Error ? e.message : "";
  if (msg === "UNAUTHORIZED") return NextResponse.json({ error: "Belum login." }, { status: 401 });
  if (msg === "MUST_CHANGE_PASSWORD")
    return NextResponse.json({ error: "Wajib ganti password terlebih dahulu." }, { status: 403 });
  if (msg === "FORBIDDEN")
    return NextResponse.json({ error: "Hanya Admin yang dapat mengakses." }, { status: 403 });
  console.error("[api/admin/instansi]", e);
  return NextResponse.json({ error: "Terjadi kesalahan server." }, { status: 500 });
}

export async function GET() {
  try {
    await requireAdmin();
    const db = getSupabaseAdmin();

    const { data: instansi, error } = await db
      .from("pengaturan_instansi")
      .select(
        "id, nama_instansi, kode_prov, kode_kab, nama_kabupaten, tahun_aktif, bendahara_id, ppk_id, default_kec_asal_id, default_pejabat_ttd_st_id, updated_at"
      )
      .eq("id", 1)
      .maybeSingle();
    if (error) throw error;

    type Pegawai = { user_id: string; id_pegawai: string; nama_lengkap: string; jabatan: string | null };
    const [users, kecRes, kegiatan] = await Promise.all([
      ambilSemua<Pegawai>((a, b) =>
        db.from("users").select("user_id, id_pegawai, nama_lengkap, jabatan").eq("is_aktif", true)
          .order("nama_lengkap", { ascending: true }).order("user_id").range(a, b),
      ),
      db
        .from("master_kecamatan")
        .select("kec_id, kode_kec, nama_kec")
        .eq("is_aktif", true)
        .order("nama_kec", { ascending: true }),
      ambilSemua<{ tahun_anggaran: number }>((a, b) =>
        db.from("kegiatan").select("tahun_anggaran").neq("status_kegiatan", "ARSIP").order("kegiatan_id").range(a, b),
      ),
    ]);
    if (kecRes.error) throw kecRes.error;

    // Jumlah kegiatan belum arsip per tahun anggaran (dipakai hitungan sebelum mengarsipkan).
    const belumArsip: Record<string, number> = {};
    for (const k of kegiatan) belumArsip[k.tahun_anggaran] = (belumArsip[k.tahun_anggaran] ?? 0) + 1;

    // Pejabat tersimpan yang sudah tidak ada di daftar akun aktif.
    const aktif = new Set(users.map((u) => u.user_id));
    const jabatanTersimpan = [
      ["Bendahara", instansi?.bendahara_id],
      ["PPK", instansi?.ppk_id],
      ["Pejabat TTD Surat Tugas", instansi?.default_pejabat_ttd_st_id],
    ].filter((x): x is [string, string] => !!x[1] && !aktif.has(x[1] as string));
    let pejabatNonaktif: string[] = [];
    if (jabatanTersimpan.length) {
      const { data: n, error: nErr } = await db.from("users").select("user_id, nama_lengkap").in("user_id", jabatanTersimpan.map((x) => x[1]));
      if (nErr) throw nErr;
      pejabatNonaktif = jabatanTersimpan.map(([peran, id]) => `${peran}: ${n?.find((u) => u.user_id === id)?.nama_lengkap ?? "akun tidak ditemukan"}`);
    }

    return NextResponse.json({
      instansi: instansi ?? null,
      opsi: { users, kecamatan: kecRes.data ?? [] },
      belumArsip,
      pejabatNonaktif,
    });
  } catch (e) {
    return errorResponse(e);
  }
}

function str(v: unknown): string {
  return typeof v === "string" ? v.trim() : "";
}

function uuidOrNull(v: unknown, label: string, wajib: boolean): string | null {
  if (v === null || v === undefined || v === "") {
    if (wajib) throw new ValidationError(`${label} wajib dipilih.`);
    return null;
  }
  if (typeof v !== "string" || !UUID_RE.test(v)) throw new ValidationError(`${label} tidak valid.`);
  return v;
}

class ValidationError extends Error {}

export async function PUT(req: Request) {
  try {
    const admin = await requireAdmin();

    let body: Record<string, unknown>;
    try {
      body = (await req.json()) as Record<string, unknown>;
    } catch {
      return NextResponse.json({ error: "Body JSON tidak valid." }, { status: 400 });
    }

    try {
      const nama_instansi = str(body.nama_instansi);
      const nama_kabupaten = str(body.nama_kabupaten);
      const kode_prov = str(body.kode_prov);
      const kode_kab = str(body.kode_kab);
      const tahun_aktif = Number(body.tahun_aktif);

      if (!nama_instansi) throw new ValidationError("Nama instansi wajib diisi.");
      if (!nama_kabupaten) throw new ValidationError("Nama kabupaten wajib diisi.");
      if (!/^\d{2}$/.test(kode_prov)) throw new ValidationError("Kode provinsi harus 2 digit angka.");
      if (!/^\d{2}$/.test(kode_kab)) throw new ValidationError("Kode kabupaten harus 2 digit angka.");
      if (!Number.isInteger(tahun_aktif) || tahun_aktif < 2000 || tahun_aktif > 2100)
        throw new ValidationError("Tahun aktif harus bilangan bulat 2000–2100.");

      const bendahara_id = uuidOrNull(body.bendahara_id, "Bendahara", true);
      const ppk_id = uuidOrNull(body.ppk_id, "PPK", true);
      const default_kec_asal_id = uuidOrNull(body.default_kec_asal_id, "Kecamatan asal default", true);
      const default_pejabat_ttd_st_id = uuidOrNull(body.default_pejabat_ttd_st_id, "Pejabat TTD ST", false);

      const db = getSupabaseAdmin();

      // Pastikan rujukan benar-benar ada & aktif.
      const userIds = [...new Set([bendahara_id, ppk_id, default_pejabat_ttd_st_id].filter((x): x is string => !!x))];
      const { data: users, error: uErr } = await db
        .from("users")
        .select("user_id")
        .in("user_id", userIds)
        .eq("is_aktif", true);
      if (uErr) throw uErr;
      if ((users?.length ?? 0) !== userIds.length)
        throw new ValidationError("Pegawai yang dipilih tidak ditemukan atau sudah nonaktif.");

      const { data: kec, error: kErr } = await db
        .from("master_kecamatan")
        .select("kec_id")
        .eq("kec_id", default_kec_asal_id as string)
        .eq("is_aktif", true)
        .maybeSingle();
      if (kErr) throw kErr;
      if (!kec) throw new ValidationError("Kecamatan asal default tidak ditemukan atau nonaktif.");

      const { data, error } = await db
        .from("pengaturan_instansi")
        .upsert(
          {
            id: 1,
            nama_instansi,
            kode_prov,
            kode_kab,
            nama_kabupaten,
            tahun_aktif,
            bendahara_id,
            ppk_id,
            default_kec_asal_id,
            default_pejabat_ttd_st_id,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "id" }
        )
        .select(
          "id, nama_instansi, kode_prov, kode_kab, nama_kabupaten, tahun_aktif, bendahara_id, ppk_id, default_kec_asal_id, default_pejabat_ttd_st_id, updated_at"
        )
        .single();
      if (error) throw error;

      catatAudit(req, { userId: admin.userId, aksi: "INSTANSI_UBAH", entitas: "pengaturan_instansi", entitasId: "1", ringkasan: "Ubah pengaturan instansi", metadata: data });
      return NextResponse.json({ instansi: data });
    } catch (e) {
      if (e instanceof ValidationError) return NextResponse.json({ error: e.message }, { status: 400 });
      throw e;
    }
  } catch (e) {
    return errorResponse(e);
  }
}
