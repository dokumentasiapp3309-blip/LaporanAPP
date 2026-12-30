import { namaProper } from "@/lib/nama";
import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { requireAdmin, DEFAULT_PASSWORD } from "@/lib/auth";
import { getSupabaseAdmin } from "@/lib/supabase";
import { parseExcelFile, EXCEL_MAX_FILE_BYTES, type ExcelRowError } from "@/lib/excel";
import { RE_ID_PEGAWAI } from "@/lib/validators";
import { catatAudit } from "@/lib/audit";


export const maxDuration = 60;

const MAX_ERRORS_DIKIRIM = 200;
const CHUNK_CEK = 200;
const CHUNK_INSERT = 1000;
const PARALEL_UPDATE = 20;

function errorResponse(e: unknown): NextResponse {
  const msg = e instanceof Error ? e.message : "";
  if (msg === "UNAUTHORIZED") return NextResponse.json({ error: "Sesi berakhir. Silakan login ulang." }, { status: 401 });
  if (msg === "MUST_CHANGE_PASSWORD") return NextResponse.json({ error: "Ganti password terlebih dahulu." }, { status: 403 });
  if (msg === "FORBIDDEN") return NextResponse.json({ error: "Hanya Admin yang dapat mengakses." }, { status: 403 });
  console.error("[admin/users/import]", e);
  return NextResponse.json({ error: "Terjadi kesalahan server." }, { status: 500 });
}

/**
 * POST multipart/form-data: file (.xlsx dari template), perbarui ("true" = timpa data petugas yang sudah ada).
 * All-or-nothing untuk validasi: bila ada kesalahan isi file, TIDAK ada yang disimpan (422).
 * Petugas baru: password 123456 + wajib ganti, role dari kolom role_global (kosong = USER).
 * Petugas lama: data profil diperbarui; role hanya bila kolomnya terisi (USER/KETUA_TIM saja).
 * Password dan status aktif tidak disentuh. Role ADMIN/VIEWER tidak dapat diubah lewat impor.
 */
export async function POST(req: Request) {
  try {
    const admin = await requireAdmin();

    let form: FormData;
    try {
      form = await req.formData();
    } catch {
      return NextResponse.json({ error: "Permintaan harus berupa form upload file." }, { status: 400 });
    }
    const file = form.get("file");
    if (!(file instanceof File)) return NextResponse.json({ error: "File Excel wajib diunggah." }, { status: 400 });
    if (file.size > EXCEL_MAX_FILE_BYTES) {
      return NextResponse.json(
        { error: `Ukuran file melebihi batas ${Math.round(EXCEL_MAX_FILE_BYTES / 1024 / 1024)} MB.` },
        { status: 413 }
      );
    }
    const perbarui = form.get("perbarui") === "true";

    const hasil = parseExcelFile(Buffer.from(await file.arrayBuffer()), "USERS");
    const errors: ExcelRowError[] = [...hasil.errors];

    // Cek tambahan format id_pegawai (parser tidak memeriksa pola ini).
    for (const r of hasil.rows) {
      const id = r.id_pegawai ?? "";
      if (!RE_ID_PEGAWAI.test(id)) {
        errors.push({
          baris: Number(r.baris) || 0,
          kolom: "id_pegawai",
          pesan: `ID "${id}" tidak valid: harus 3-30 karakter tanpa spasi.`,
        });
      }
      // Batas panjang sama dengan form petugas (validateUserInput).
      for (const [kolom, maks] of [["nama_lengkap", 150], ["pangkat", 100], ["golongan", 100], ["jabatan", 100]] as const) {
        if ((r[kolom] ?? "").length > maks) errors.push({ baris: Number(r.baris) || 0, kolom, pesan: `${kolom} maksimal ${maks} karakter.` });
      }
    }

    if (errors.length > 0) {
      return NextResponse.json(
        {
          ok: false,
          error: "File memuat kesalahan. Tidak ada data yang disimpan.",
          totalBaris: hasil.totalBaris,
          jumlahError: errors.length,
          errors: errors.slice(0, MAX_ERRORS_DIKIRIM),
        },
        { status: 422 }
      );
    }

    const db = getSupabaseAdmin();
    const ids = hasil.rows.map((r) => r.id_pegawai as string);

    // Cari id_pegawai yang sudah ada.
    const sudahAda = new Map<string, string>(); // id_pegawai -> role_global
    for (let i = 0; i < ids.length; i += CHUNK_CEK) {
      const { data, error } = await db
        .from("users")
        .select("id_pegawai, role_global")
        .in("id_pegawai", ids.slice(i, i + CHUNK_CEK));
      if (error) throw error;
      for (const u of data ?? []) sudahAda.set(u.id_pegawai as string, u.role_global as string);
    }

    const toProfile = (r: Record<string, string | null>) => ({
      id_pegawai: r.id_pegawai as string,
      nik: r.nik ?? "-",
      nama_lengkap: r.status_pegawai === "MITRA" ? namaProper(r.nama_lengkap as string) : (r.nama_lengkap as string),
      status_pegawai: r.status_pegawai as string,
      pangkat: r.pangkat ?? "-",
      golongan: r.golongan ?? "-",
      jabatan: r.jabatan ?? "-",
    });

    const baru = hasil.rows.filter((r) => !sudahAda.has(r.id_pegawai as string));
    const lama = hasil.rows.filter((r) => sudahAda.has(r.id_pegawai as string));

    // RL.3: diperiksa sebelum menyimpan apa pun (all-or-nothing).
    const terkunci: ExcelRowError[] = !perbarui
      ? []
      : lama
          .filter((r) => r.role_global && ["ADMIN", "VIEWER"].includes(sudahAda.get(r.id_pegawai as string) ?? ""))
          .map((r) => ({
            baris: Number(r.baris) || 0,
            kolom: "role_global",
            pesan: `ID "${r.id_pegawai}" berperan ${sudahAda.get(r.id_pegawai as string)}: kosongkan kolom role_global, ubah lewat tombol Ubah.`,
          }));
    if (terkunci.length) {
      return NextResponse.json(
        {
          ok: false,
          error: "File memuat kesalahan. Tidak ada data yang disimpan.",
          totalBaris: hasil.totalBaris,
          jumlahError: terkunci.length,
          errors: terkunci.slice(0, MAX_ERRORS_DIKIRIM),
        },
        { status: 422 }
      );
    }

    let dibuat = 0;
    let diperbarui = 0;
    const catatTerhenti = (tahap: "tambah" | "perbarui") =>
      catatAudit(req, { userId: admin.userId, aksi: "USER_IMPOR", entitas: "users", entitasId: null, ringkasan: `Impor pengguna terhenti (tahap ${tahap}): ${dibuat} baru, ${diperbarui} diperbarui tersimpan`, metadata: { totalBaris: hasil.totalBaris, dibuat, diperbarui, terhenti: tahap } });
    if (baru.length > 0) {
      const password_hash = await bcrypt.hash(DEFAULT_PASSWORD, 10);
      for (let i = 0; i < baru.length; i += CHUNK_INSERT) {
        const potongan = baru.slice(i, i + CHUNK_INSERT).map((r) => ({
          ...toProfile(r),
          role_global: r.role_global ?? "USER",
          password_hash,
          must_change_password: true,
          is_aktif: true,
        }));
        const { error } = await db.from("users").insert(potongan);
        if (error) {
          console.error("[admin/users/import] insert", error);
          catatTerhenti("tambah");
          return NextResponse.json(
            {
              error: `Import terhenti di tengah proses (${dibuat} petugas sudah tersimpan). Unggah ulang file yang sama: baris yang sudah ada akan dilewati.`,
            },
            { status: 500 }
          );
        }
        dibuat += potongan.length;
      }
    }

    if (perbarui && lama.length > 0) {
      for (let i = 0; i < lama.length; i += PARALEL_UPDATE) {
        const hasilBatch = await Promise.all(
          lama.slice(i, i + PARALEL_UPDATE).map(async (r) => {
            const { id_pegawai, ...semua } = toProfile(r);
            // "-" = sel kosong / kolom tidak ada: jangan timpa data lama.
            const profil = Object.fromEntries(Object.entries(semua).filter(([, v]) => v !== "-"));
            const isi = r.role_global ? { ...profil, role_global: r.role_global } : profil;
            const { error } = await db.from("users").update(isi).eq("id_pegawai", id_pegawai);
            return error;
          })
        );
        const gagal = hasilBatch.find((x) => x);
        // Hitung juga baris yang berhasil di potongan yang gagal.
        diperbarui += hasilBatch.filter((x) => !x).length;
        if (gagal) {
          catatTerhenti("perbarui");
          console.error("[admin/users/import] update", gagal);
          return NextResponse.json(
            {
              error: `Pembaruan data petugas lama gagal di tengah proses (${dibuat} baru sudah tersimpan, ${diperbarui} diperbarui). Unggah ulang file yang sama dengan opsi perbarui.`,
            },
            { status: 500 }
          );
        }
      }
    }

    catatAudit(req, { userId: admin.userId, aksi: "USER_IMPOR", entitas: "users", entitasId: null, ringkasan: `Impor pengguna: ${dibuat} baru, ${diperbarui} diperbarui`, metadata: { totalBaris: hasil.totalBaris, dibuat, diperbarui } });
    return NextResponse.json({
      ok: true,
      totalBaris: hasil.totalBaris,
      dibuat,
      diperbarui,
      dilewati: perbarui ? 0 : lama.length,
    });
  } catch (e) {
    return errorResponse(e);
  }
}
