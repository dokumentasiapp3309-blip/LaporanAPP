import { NextRequest, NextResponse } from "next/server";
import { getAkunAktif, requireSession } from "@/lib/auth";
import { getSupabaseAdmin } from "@/lib/supabase";
import { RE_UUID, cleanSearchTerm } from "@/lib/validators";
import { ambilTahunAktif } from "@/lib/kegiatan-baru";
import { ambilSemua, idPengguna, potong } from "@/lib/supabase-util";
import { STATUS_TUGAS_SUPERVISI, kelompokPerKetuaTim, type SampelMon, type TugasMon } from "@/lib/monitoring";

/**
 * P5.3d — GET /api/kegiatan/monitoring?tab=aktif|arsip&q=&tahun=
 * -> { kelompok[{ketua_tim_id, ketua_tim_nama, kegiatan[{kegiatan_id, nama_kegiatan, tipe_kegiatan, mode_cadangan,
 *      utama, ditangani, persen, non_respon, dialihkan, perlu_perhatian, tgl_mulai, tgl_selesai, status_kegiatan}]}],
 *      hanya_lihat, tahun_aktif, tab, total_kegiatan }  (P5.3e: tgl_mulai, tgl_selesai, status_kegiatan ditambahkan)
 * Hanya kegiatan LAPANGAN. Admin & Viewer: semua kelompok (Viewer hanya_lihat). Ketua Tim/Operator: hanya kegiatan
 * miliknya (created_by / ketua_tim_id / kegiatan_role KETUA_TIM|OPERATOR). Pengawas/Petugas (tanpa peran pengelola): 403.
 * Angka memakai `hitungMonitoring` (sama dengan bar progres & `.../sampel?lihat=monitoring`). Read-only.
 * (Tanpa `export const dynamic`: lihat catatan cacheComponents, Bagian 10.)
 */

const MAKS_KEGIATAN = 300;
const UKURAN_CHUNK = 25;
const KOLOM = "kegiatan_id, nama_kegiatan, tipe_kegiatan, mode_cadangan, ketua_tim_id, tgl_mulai, tgl_selesai, status_kegiatan, created_at";

/** Potong ke YYYY-MM-DD (kolom date/timestamp); kosong -> null. */
function tglAtauNull(v: unknown): string | null {
  const t = String(v ?? "").slice(0, 10);
  return t ? t : null;
}

function galatAuth(e: unknown): NextResponse | null {
  const m = e instanceof Error ? e.message : "";
  if (m === "UNAUTHORIZED") return NextResponse.json({ error: "Sesi berakhir. Silakan login ulang." }, { status: 401 });
  if (m === "MUST_CHANGE_PASSWORD") return NextResponse.json({ error: "Anda wajib mengganti password dulu." }, { status: 403 });
  if (m === "FORBIDDEN") return NextResponse.json({ error: "Akses ditolak." }, { status: 403 });
  return null;
}

type Baris = Record<string, unknown>;
type SampelBaris = SampelMon & { kegiatan_id: string };

export async function GET(req: NextRequest) {
  try {
    const s = await requireSession();
    const userId = idPengguna(s);
    if (!userId || !RE_UUID.test(userId)) return NextResponse.json({ error: "Sesi tidak valid." }, { status: 401 });
    const akun = await getAkunAktif(userId);
    if (!akun) return NextResponse.json({ error: "Akun tidak aktif." }, { status: 401 });

    const db = getSupabaseAdmin();
    const sp = req.nextUrl.searchParams;
    const tab = sp.get("tab") === "arsip" ? "arsip" : "aktif";
    const q = cleanSearchTerm(sp.get("q") ?? "");
    const tahunQ = Number(sp.get("tahun"));
    const tahunAktif = await ambilTahunAktif();
    const semua = akun.isAdmin || akun.isViewer;

    // Cakupan pengelola (Ketua Tim/Operator): milik sendiri + terdaftar KETUA_TIM/OPERATOR di kegiatan_role.
    let scope: string | null = null;
    if (!semua) {
      const { data: roles } = await db
        .from("kegiatan_role")
        .select("kegiatan_id")
        .eq("user_id", userId)
        .in("peran", ["KETUA_TIM", "OPERATOR"]);
      const ids = Array.from(new Set((roles ?? []).map((r) => String(r.kegiatan_id)))).filter((id) => RE_UUID.test(id));
      scope = `created_by.eq.${userId},ketua_tim_id.eq.${userId}` + (ids.length ? `,kegiatan_id.in.(${ids.join(",")})` : "");

      // 403 hanya bila sama sekali tidak punya peran pengelola di kegiatan Lapangan mana pun (bukan sekadar tab kosong).
      const { count: punya, error: errPunya } = await db
        .from("kegiatan")
        .select("kegiatan_id", { count: "exact", head: true })
        .eq("tipe_kegiatan", "LAPANGAN")
        .or(scope);
      if (errPunya) {
        console.error("[GET /api/kegiatan/monitoring] cakupan", errPunya);
        return NextResponse.json({ error: "Gagal memuat monitoring." }, { status: 500 });
      }
      if (!punya) return NextResponse.json({ error: "Akses ditolak." }, { status: 403 });
    }

    // Kegiatan Lapangan sesuai tab (aturan tab/tahun sama dengan GET /api/kegiatan).
    const kegiatan = await ambilSemua<Baris>((dari, sampai) => {
      let qy = db.from("kegiatan").select(KOLOM).eq("tipe_kegiatan", "LAPANGAN");
      if (scope) qy = qy.or(scope);
      if (tab === "aktif") qy = qy.eq("tahun_anggaran", tahunAktif).neq("status_kegiatan", "ARSIP");
      else {
        qy = qy.eq("status_kegiatan", "ARSIP");
        if (Number.isInteger(tahunQ) && tahunQ >= 2000 && tahunQ <= 2100) qy = qy.eq("tahun_anggaran", tahunQ);
      }
      if (q) qy = qy.or(`nama_kegiatan.ilike.%${q}%,kode_kegiatan.ilike.%${q}%`);
      return qy
        .order("tgl_mulai", { ascending: false })
        .order("created_at", { ascending: false })
        .order("kegiatan_id", { ascending: true })
        .range(dari, sampai);
    });

    const dipakai = kegiatan.slice(0, MAKS_KEGIATAN);
    const kegIds = dipakai.map((r) => String(r.kegiatan_id));

    const sampelPer = new Map<string, SampelBaris[]>();
    const tugasPer = new Map<string, TugasMon[]>();
    const namaKetua = new Map<string, string>();

    if (kegIds.length) {
      const chunks = potong(kegIds, UKURAN_CHUNK);
      const hasilSampel = await Promise.all(
        chunks.map((ids) =>
          ambilSemua<Baris>((dari, sampai) =>
            db
              .from("sampel_lapangan")
              .select("sampel_id, kegiatan_id, tugas_id, jenis_sampel, status_sampel, menggantikan_sampel_id, dialihkan_dari_tugas_id")
              .in("kegiatan_id", ids)
              .order("sampel_id", { ascending: true })
              .range(dari, sampai),
          ),
        ),
      );
      for (const r of hasilSampel.flat()) {
        const kid = String(r.kegiatan_id);
        const arr = sampelPer.get(kid) ?? [];
        arr.push({
          kegiatan_id: kid,
          sampel_id: String(r.sampel_id),
          jenis_sampel: String(r.jenis_sampel),
          status_sampel: String(r.status_sampel),
          tugas_id: r.tugas_id ? String(r.tugas_id) : null,
          menggantikan_sampel_id: r.menggantikan_sampel_id ? String(r.menggantikan_sampel_id) : null,
          dialihkan_dari_tugas_id: r.dialihkan_dari_tugas_id ? String(r.dialihkan_dari_tugas_id) : null,
        });
        sampelPer.set(kid, arr);
      }

      const hasilTugas = await Promise.all(
        chunks.map((ids) =>
          ambilSemua<Baris>((dari, sampai) =>
            db
              .from("penugasan_petugas")
              .select("tugas_id, kegiatan_id, user_id, status_tugas")
              .in("kegiatan_id", ids)
              .order("tugas_id", { ascending: true })
              .range(dari, sampai),
          ),
        ),
      );
      for (const r of hasilTugas.flat()) {
        if (String(r.status_tugas ?? "").toUpperCase() === STATUS_TUGAS_SUPERVISI) continue; // Supervisi bukan petugas
        const kid = String(r.kegiatan_id);
        const arr = tugasPer.get(kid) ?? [];
        // Nama petugas tidak ditampilkan di ringkasan lintas kegiatan: user_id dipakai sebagai pengurut saja.
        arr.push({ tugas_id: String(r.tugas_id), user_id: String(r.user_id), nama: String(r.user_id) });
        tugasPer.set(kid, arr);
      }

      const ketuaIds = Array.from(new Set(dipakai.map((r) => String(r.ketua_tim_id ?? "")).filter(Boolean)));
      if (ketuaIds.length) {
        const { data } = await db.from("users").select("user_id, nama_lengkap").in("user_id", ketuaIds);
        for (const u of data ?? []) namaKetua.set(String(u.user_id), String(u.nama_lengkap));
      }
    }

    // P5.3e: tanggal & status ditempel SETELAH pengelompokan agar `kelompokPerKetuaTim` tetap tidak berubah.
    const meta = new Map(
      dipakai.map((r) => [
        String(r.kegiatan_id),
        { tgl_mulai: tglAtauNull(r.tgl_mulai), tgl_selesai: tglAtauNull(r.tgl_selesai), status_kegiatan: r.status_kegiatan ? String(r.status_kegiatan) : null },
      ]),
    );
    const kelompokDasar = kelompokPerKetuaTim(
      dipakai.map((r) => ({
        kegiatan_id: String(r.kegiatan_id),
        nama_kegiatan: String(r.nama_kegiatan),
        tipe_kegiatan: String(r.tipe_kegiatan),
        mode_cadangan: (r.mode_cadangan as string | null) ?? null,
        ketua_tim_id: r.ketua_tim_id ? String(r.ketua_tim_id) : null,
      })),
      sampelPer,
      tugasPer,
      namaKetua,
    );
    const kelompok = kelompokDasar.map((k) => ({
      ...k,
      kegiatan: k.kegiatan.map((x) => ({ ...x, ...(meta.get(x.kegiatan_id) ?? { tgl_mulai: null, tgl_selesai: null, status_kegiatan: null }) })),
    }));

    return NextResponse.json({
      kelompok,
      hanya_lihat: akun.isViewer && !akun.isAdmin,
      tahun_aktif: tahunAktif,
      tab,
      total_kegiatan: dipakai.length,
    });
  } catch (e) {
    const r = galatAuth(e);
    if (r) return r;
    console.error("[GET /api/kegiatan/monitoring]", e);
    return NextResponse.json({ error: "Terjadi kesalahan server." }, { status: 500 });
  }
}
