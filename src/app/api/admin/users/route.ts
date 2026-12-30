import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { requireAdmin, DEFAULT_PASSWORD } from "@/lib/auth";
import { getSupabaseAdmin } from "@/lib/supabase";
import { validateUserInput, cleanSearchTerm, RE_UUID } from "@/lib/validators";
import { catatAudit } from "@/lib/audit";
import { tugasAktif } from "@/lib/tugas-aktif";

const USER_COLUMNS =
  "user_id, id_pegawai, nik, nama_lengkap, status_pegawai, pangkat, golongan, jabatan, role_global, is_aktif, must_change_password, created_at";

function errorResponse(e: unknown): NextResponse {
  const msg = e instanceof Error ? e.message : "";
  if (msg === "UNAUTHORIZED") return NextResponse.json({ error: "Sesi berakhir. Silakan login ulang." }, { status: 401 });
  if (msg === "MUST_CHANGE_PASSWORD") return NextResponse.json({ error: "Ganti password terlebih dahulu." }, { status: 403 });
  if (msg === "FORBIDDEN") return NextResponse.json({ error: "Hanya Admin yang dapat mengakses." }, { status: 403 });
  console.error("[admin/users]", e);
  return NextResponse.json({ error: "Terjadi kesalahan server." }, { status: 500 });
}

/** GET ?q=&status=ASN|MITRA&aktif=true|false&role=ADMIN|KETUA_TIM|USER|VIEWER&ganti=belum&page=1&pageSize=25
 *  atau ?tugas=<user_id>: tugas aktif satu orang (untuk konfirmasi Nonaktifkan). */
export async function GET(req: Request) {
  try {
    await requireAdmin();
    const sp = new URL(req.url).searchParams;
    const tugas = sp.get("tugas");
    if (tugas !== null) {
      if (!RE_UUID.test(tugas)) return NextResponse.json({ error: "user_id tidak valid." }, { status: 400 });
      return NextResponse.json({ tugas: await tugasAktif(tugas) });
    }
    const page = Math.max(1, parseInt(sp.get("page") ?? "1", 10) || 1);
    const pageSize = Math.min(100, Math.max(1, parseInt(sp.get("pageSize") ?? "25", 10) || 25));
    const from = (page - 1) * pageSize;

    let query = getSupabaseAdmin()
      .from("users")
      .select(USER_COLUMNS, { count: "exact" })
      .order("nama_lengkap", { ascending: true })
      .order("user_id", { ascending: true })
      .range(from, from + pageSize - 1);

    const q = cleanSearchTerm(sp.get("q") ?? "");
    if (q) query = query.or(`id_pegawai.ilike.%${q}%,nama_lengkap.ilike.%${q}%`);
    const status = sp.get("status");
    if (status === "ASN" || status === "MITRA") query = query.eq("status_pegawai", status);
    const role = sp.get("role");
    if (role === "ADMIN" || role === "KETUA_TIM" || role === "USER" || role === "VIEWER") query = query.eq("role_global", role);
    const aktif = sp.get("aktif");
    if (aktif === "true") query = query.eq("is_aktif", true);
    if (aktif === "false") query = query.eq("is_aktif", false);

    if (sp.get("ganti") === "belum") query = query.eq("must_change_password", true);

    const { data, error, count } = await query;
    if (error) throw error;
    return NextResponse.json({ users: data ?? [], total: count ?? 0, page, pageSize });
  } catch (e) {
    return errorResponse(e);
  }
}

/** POST: tambah petugas baru (password awal 123456, wajib ganti saat login pertama). */
export async function POST(req: Request) {
  try {
    const admin = await requireAdmin();
    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: "Body bukan JSON yang valid." }, { status: 400 });
    }
    const v = validateUserInput(body);
    if (!v.ok) return NextResponse.json({ error: v.errors.join(" "), errors: v.errors }, { status: 400 });

    const db = getSupabaseAdmin();
    const { data: ada, error: cekErr } = await db
      .from("users")
      .select("user_id")
      .eq("id_pegawai", v.data.id_pegawai)
      .maybeSingle();
    if (cekErr) throw cekErr;
    if (ada) return NextResponse.json({ error: `ID pegawai ${v.data.id_pegawai} sudah terdaftar.` }, { status: 409 });

    const password_hash = await bcrypt.hash(DEFAULT_PASSWORD, 10);
    const { data, error } = await db
      .from("users")
      .insert({ ...v.data, password_hash, must_change_password: true, is_aktif: true })
      .select(USER_COLUMNS)
      .single();
    if (error) {
      if (error.code === "23505") {
        return NextResponse.json({ error: `ID pegawai ${v.data.id_pegawai} sudah terdaftar.` }, { status: 409 });
      }
      throw error;
    }
    catatAudit(req, { userId: admin.userId, aksi: "USER_TAMBAH", entitas: "users", entitasId: data.user_id, ringkasan: `Tambah pengguna ${data.nama_lengkap}`, metadata: { role: data.role_global, status: data.status_pegawai } });
    return NextResponse.json({ user: data }, { status: 201 });
  } catch (e) {
    return errorResponse(e);
  }
}

/**
 * PUT: ubah data petugas. Body: { user_id, ...field yang diubah (sebagian boleh), is_aktif? }.
 * Nonaktifkan = soft delete (is_aktif=false). Admin tidak boleh menonaktifkan / menurunkan dirinya sendiri.
 */
export async function PUT(req: Request) {
  try {
    const admin = await requireAdmin();
    let body: Record<string, unknown>;
    try {
      body = (await req.json()) as Record<string, unknown>;
    } catch {
      return NextResponse.json({ error: "Body bukan JSON yang valid." }, { status: 400 });
    }
    const userId = typeof body?.user_id === "string" ? body.user_id : "";
    if (!RE_UUID.test(userId)) return NextResponse.json({ error: "user_id wajib diisi dan harus valid." }, { status: 400 });

    const db = getSupabaseAdmin();
    const { data: lama, error: lamaErr } = await db
      .from("users")
      .select(USER_COLUMNS)
      .eq("user_id", userId)
      .maybeSingle();
    if (lamaErr) throw lamaErr;
    if (!lama) return NextResponse.json({ error: "Petugas tidak ditemukan." }, { status: 404 });

    let isAktif: boolean | undefined;
    if (body.is_aktif !== undefined) {
      if (typeof body.is_aktif !== "boolean") {
        return NextResponse.json({ error: "is_aktif harus true/false." }, { status: 400 });
      }
      isAktif = body.is_aktif;
    }

    // Hanya aktif/nonaktif: jangan memvalidasi atau menulis ulang profil.
    if (isAktif !== undefined && Object.keys(body).every((k) => k === "user_id" || k === "is_aktif")) {
      if (userId === admin.userId && !isAktif) {
        return NextResponse.json({ error: "Anda tidak dapat menonaktifkan akun Anda sendiri." }, { status: 400 });
      }
      const { data, error } = await db.from("users").update({ is_aktif: isAktif }).eq("user_id", userId).select(USER_COLUMNS).single();
      if (error) throw error;
      catatAudit(req, { userId: admin.userId, aksi: "USER_UBAH", entitas: "users", entitasId: userId, ringkasan: `${isAktif ? "Aktifkan" : "Nonaktifkan"} pengguna ${data.nama_lengkap}`, metadata: { aktif: [lama.is_aktif, data.is_aktif] } });
      return NextResponse.json({ user: data });
    }

    const merged = {
      id_pegawai: lama.id_pegawai,
      nik: lama.nik,
      nama_lengkap: lama.nama_lengkap,
      status_pegawai: lama.status_pegawai,
      pangkat: lama.pangkat,
      golongan: lama.golongan,
      jabatan: lama.jabatan,
      role_global: lama.role_global,
      ...body,
    };
    const v = validateUserInput(merged);
    if (!v.ok) return NextResponse.json({ error: v.errors.join(" "), errors: v.errors }, { status: 400 });

    if (userId === admin.userId) {
      if (isAktif === false) {
        return NextResponse.json({ error: "Anda tidak dapat menonaktifkan akun Anda sendiri." }, { status: 400 });
      }
      if (v.data.role_global !== "ADMIN") {
        return NextResponse.json({ error: "Anda tidak dapat menurunkan role akun Anda sendiri." }, { status: 400 });
      }
    }

    // Viewer hanya-lihat: tolak bila masih bertugas di kegiatan yang belum diarsipkan.
    if (v.data.role_global === "VIEWER" && lama.role_global !== "VIEWER") {
      const t = await tugasAktif(userId);
      if (t.total > 0) {
        const rincian = ([["Ketua Tim", t.ketuaTim], ["Operator", t.operator], ["Petugas", t.petugas], ["Pengawas", t.pengawas]] as const)
          .filter(([, n]) => n > 0)
          .map(([peran, n]) => `${peran} di ${n} kegiatan`)
          .join(", ");
        return NextResponse.json(
          { error: `Belum bisa dijadikan Viewer: masih ${rincian}. Lepaskan tugasnya dulu.` },
          { status: 409 }
        );
      }
    }

    if (v.data.id_pegawai !== lama.id_pegawai) {
      const { data: bentrok, error: bErr } = await db
        .from("users")
        .select("user_id")
        .eq("id_pegawai", v.data.id_pegawai)
        .neq("user_id", userId)
        .maybeSingle();
      if (bErr) throw bErr;
      if (bentrok) {
        return NextResponse.json({ error: `ID pegawai ${v.data.id_pegawai} sudah dipakai petugas lain.` }, { status: 409 });
      }
    }

    const patch: Record<string, unknown> = { ...v.data };
    if (isAktif !== undefined) patch.is_aktif = isAktif;

    const { data, error } = await db
      .from("users")
      .update(patch)
      .eq("user_id", userId)
      .select(USER_COLUMNS)
      .single();
    if (error) {
      if (error.code === "23505") {
        return NextResponse.json({ error: `ID pegawai ${v.data.id_pegawai} sudah dipakai petugas lain.` }, { status: 409 });
      }
      throw error;
    }
    catatAudit(req, { userId: admin.userId, aksi: "USER_UBAH", entitas: "users", entitasId: userId, ringkasan: `Ubah pengguna ${data.nama_lengkap}`, metadata: { role: [lama.role_global, data.role_global], aktif: [lama.is_aktif, data.is_aktif], ...(data.id_pegawai !== lama.id_pegawai ? { loginLama: lama.id_pegawai, loginBaru: data.id_pegawai } : {}) } });
    return NextResponse.json({ user: data });
  } catch (e) {
    return errorResponse(e);
  }
}
