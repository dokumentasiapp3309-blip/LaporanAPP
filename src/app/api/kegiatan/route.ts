import { NextResponse } from "next/server";
import {
  bolehBuatKegiatan,
  filterCakupanDesktop,
  getAkunAktif,
  hitungHakKegiatan,
  periksaRujukanKegiatan,
  requireBuatKegiatan,
  requireSession,
} from "@/lib/auth";
import { getSupabaseAdmin } from "@/lib/supabase";
import { RE_UUID, cleanSearchTerm, validateKegiatanInput } from "@/lib/validators";
import { ambilTahunAktif, buatKodeOtomatis } from "@/lib/kegiatan-baru";
import { bolehDuplikasi } from "@/lib/kegiatan-duplikasi";
import { ambilSemua } from "@/lib/supabase-util";
import { catatAudit } from "@/lib/audit";

/**
 * P3.1 — Daftar & tambah kegiatan. (P3.4: pembuat kode & tahun aktif dipindah ke lib/kegiatan-baru.ts; item.hak + bisaDuplikasi)
 * GET  ?tab=aktif|arsip&q=&tahun=&page=&pageSize=  -> {items[], total, page, pageSize, tahun_aktif, kegiatan_aktif}
 * POST body form kegiatan                          -> 201 {item: {kegiatan_id, kode_kegiatan}}
 * RL.2: cakupan = filterCakupanDesktop. POST hanya ADMIN / KETUA_TIM.
 * (Tanpa `export const dynamic`: lihat catatan cacheComponents, Bagian 10.)
 */

function galatAuth(e: unknown): NextResponse | null {
  const m = e instanceof Error ? e.message : "";
  if (m === "UNAUTHORIZED") return NextResponse.json({ error: "Sesi berakhir. Silakan login ulang." }, { status: 401 });
  if (m === "MUST_CHANGE_PASSWORD") return NextResponse.json({ error: "Anda wajib mengganti password dulu." }, { status: 403 });
  if (m === "FORBIDDEN") return NextResponse.json({ error: "Akses ditolak." }, { status: 403 });
  return null;
}

const KOLOM =
  "kegiatan_id, kode_kegiatan, nama_kegiatan, tahun_anggaran, tipe_kegiatan, ketua_tim_id, created_by, anggaran_id, tgl_mulai, tgl_selesai, lokasi_pelatihan, wajib_foto_sampel, status_kegiatan, archived_at, created_at, dasar_surat_pengirim, dasar_surat_nomor, dasar_surat_tanggal, dasar_surat_perihal, sebutan_tugas, mode_cadangan, pulsa_pelatihan, pulsa_pelatihan_tugas, pulsa_pelatihan_pegawai, pulsa_lapangan, pulsa_lapangan_tugas, pulsa_lapangan_pegawai, ada_pelatihan, ada_translok, ada_updating";

export async function GET(req: Request) {
  try {
    const s = await requireSession();
    const akun = await getAkunAktif(s.userId);
    if (!akun) return NextResponse.json({ error: "Akun tidak aktif." }, { status: 401 });
    if (!RE_UUID.test(s.userId)) return NextResponse.json({ error: "Sesi tidak valid." }, { status: 401 });

    const db = getSupabaseAdmin();
    const sp = new URL(req.url).searchParams;
    const tab = sp.get("tab") === "arsip" ? "arsip" : "aktif";
    const q = cleanSearchTerm(sp.get("q") ?? "");
    const tahunQ = Number(sp.get("tahun"));
    const ketuaQ = sp.get("ketua") ?? "";
    const page = Math.max(1, parseInt(sp.get("page") ?? "1", 10) || 1);
    const pageSize = Math.min(50, Math.max(1, parseInt(sp.get("pageSize") ?? "20", 10) || 20));
    const [tahunAktif, scope, bolehBuat] = await Promise.all([ambilTahunAktif(), filterCakupanDesktop(s.userId), bolehBuatKegiatan(s.userId)]);

    const dasar = (select: string, opts?: { count: "exact"; head?: boolean }) => {
      let qy = db.from("kegiatan").select(select, opts);
      if (scope) qy = qy.or(scope);
      if (tab === "aktif") qy = qy.eq("tahun_anggaran", tahunAktif).neq("status_kegiatan", "ARSIP");
      else {
        qy = qy.eq("status_kegiatan", "ARSIP");
        if (Number.isInteger(tahunQ) && tahunQ >= 2000 && tahunQ <= 2100) qy = qy.eq("tahun_anggaran", tahunQ);
      }
      return qy;
    };

    let qy = dasar(KOLOM, { count: "exact" });
    if (RE_UUID.test(ketuaQ)) qy = qy.eq("ketua_tim_id", ketuaQ); // hanya menyaring; cakupan tetap berlaku
    if (q) qy = qy.or(`nama_kegiatan.ilike.%${q}%,kode_kegiatan.ilike.%${q}%`);
    const from = (page - 1) * pageSize;
    // A3: kartu "Kegiatan Aktif" dihitung bersamaan dengan daftar.
    const [{ data: rows, count, error }, hitungAktif] = await Promise.all([
      qy
        .order("tgl_mulai", { ascending: false })
        .order("created_at", { ascending: false })
        .range(from, from + pageSize - 1),
      tab === "aktif" ? dasar("kegiatan_id", { count: "exact", head: true }).eq("status_kegiatan", "AKTIF") : null,
    ]);
    // PGRST103 = halaman di luar jangkauan (item terakhirnya baru dihapus): kirim daftar kosong.
    if (error && error.code !== "PGRST103") {
      console.error("[GET /api/kegiatan]", error);
      return NextResponse.json({ error: "Gagal memuat daftar kegiatan." }, { status: 500 });
    }

    const list = (rows ?? []) as unknown as Record<string, unknown>[];
    const kegIds = list.map((r) => String(r.kegiatan_id));

    // Data pelengkap halaman ini (tanpa embed relasi).
    type Peran = { kegiatan_id: string; user_id: string; peran: string };
    const tugasSaya = (kolom: "user_id" | "pengawas_id") =>
      ambilSemua<{ kegiatan_id: string }>((a, b) =>
        db.from("penugasan_petugas").select("kegiatan_id").in("kegiatan_id", kegIds).eq(kolom, s.userId).order("tugas_id").range(a, b),
      );
    const [roles, tPetugas, tPengawas] = kegIds.length
      ? await Promise.all([
          ambilSemua<Peran>((a, b) =>
            db.from("kegiatan_role").select("kegiatan_id, user_id, peran").in("kegiatan_id", kegIds).order("kegiatan_id").order("user_id").order("peran").range(a, b),
          ),
          tugasSaya("user_id"),
          tugasSaya("pengawas_id"),
        ])
      : [[] as Peran[], [], []];

    const userIds = Array.from(
      new Set([
        ...list.map((r) => String(r.ketua_tim_id ?? "")).filter(Boolean),
        ...roles.filter((r) => r.peran === "OPERATOR").map((r) => String(r.user_id)),
      ])
    );
    const anggIds = Array.from(new Set(list.map((r) => String(r.anggaran_id ?? "")).filter(Boolean)));
    const namaUser = new Map<string, string>();
    const labelAng = new Map<string, string>();
    await Promise.all([
      (async () => {
        if (!userIds.length) return;
        const { data } = await db.from("users").select("user_id, nama_lengkap").in("user_id", userIds);
        for (const u of data ?? []) namaUser.set(String(u.user_id), String(u.nama_lengkap));
      })(),
      (async () => {
        if (!anggIds.length) return;
        const { data } = await db.from("master_anggaran").select("anggaran_id, label_ringkas").in("anggaran_id", anggIds);
        for (const a of data ?? []) labelAng.set(String(a.anggaran_id), String(a.label_ringkas));
      })(),
    ]);
    const setPetugas = new Set(tPetugas.map((t) => String(t.kegiatan_id)));
    const setPengawas = new Set(tPengawas.map((t) => String(t.kegiatan_id)));

    const items = list.map((r) => {
      const id = String(r.kegiatan_id);
      const roleItem = roles.filter((x) => String(x.kegiatan_id) === id);
      const hak = hitungHakKegiatan({
        isAdmin: akun.isAdmin,
        isViewer: akun.isViewer,
        userId: s.userId,
        kegiatan: {
          created_by: (r.created_by as string | null) ?? null,
          ketua_tim_id: (r.ketua_tim_id as string | null) ?? null,
          status_kegiatan: String(r.status_kegiatan),
        },
        peranRole: roleItem.filter((x) => String(x.user_id) === s.userId).map((x) => String(x.peran)),
        adaTugasSebagaiPetugas: setPetugas.has(id),
        adaTugasSebagaiPengawas: setPengawas.has(id),
      });
      const operators = roleItem
        .filter((x) => x.peran === "OPERATOR")
        .map((x) => ({ user_id: String(x.user_id), nama: namaUser.get(String(x.user_id)) ?? "-" }));
      return {
        ...r,
        ketua_tim_nama: r.ketua_tim_id ? namaUser.get(String(r.ketua_tim_id)) ?? "-" : null,
        anggaran_label: r.anggaran_id ? labelAng.get(String(r.anggaran_id)) ?? null : null,
        operators,
        operator_ids: operators.map((o) => o.user_id),
        peran_saya: hak.peranSaya,
        hak: {
          bisaUbah: hak.bisaUbah,
          bisaKelolaTim: hak.bisaKelolaTim,
          bisaArsip: hak.bisaArsip,
          bisaHapus: hak.bisaHapus,
          bisaDuplikasi: bolehBuat && bolehDuplikasi(hak.peranSaya),
        },
      };
    });

    // Kartu statistik "Kegiatan Aktif" (status AKTIF pada Tahun Aktif, sesuai cakupan user).
    let kegiatanAktif: number | null = null;
    if (tab === "aktif") {
      kegiatanAktif = hitungAktif?.count ?? 0;
    }

    return NextResponse.json({
      items,
      total: count ?? 0,
      page,
      pageSize,
      tahun_aktif: tahunAktif,
      kegiatan_aktif: kegiatanAktif,
    });
  } catch (e) {
    const r = galatAuth(e);
    if (r) return r;
    console.error("[GET /api/kegiatan]", e);
    return NextResponse.json({ error: "Terjadi kesalahan server." }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const s = await requireBuatKegiatan();
    const akun = await getAkunAktif(s.userId);
    if (!akun) return NextResponse.json({ error: "Akun tidak aktif." }, { status: 401 });

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: "Body harus JSON." }, { status: 400 });
    }
    const v = validateKegiatanInput(body);
    if (!v.ok) return NextResponse.json({ error: v.errors[0], errors: v.errors }, { status: 422 });
    const d = v.data;
    if (d.status_kegiatan === "SELESAI") return NextResponse.json({ error: "Kegiatan baru tidak dapat langsung berstatus Selesai." }, { status: 422 });

    // Non-Admin selalu menjadi Ketua Tim kegiatan yang dibuatnya; Admin wajib memilih.
    const ketuaId = akun.isAdmin ? d.ketua_tim_id : s.userId;
    if (!ketuaId) return NextResponse.json({ error: "Ketua Tim wajib dipilih." }, { status: 422 });
    if (d.operator_ids.includes(ketuaId)) {
      return NextResponse.json({ error: "Ketua Tim tidak perlu dipilih lagi sebagai Operator." }, { status: 422 });
    }

    const galatRujukan = await periksaRujukanKegiatan({ ketuaId, operatorIds: d.operator_ids, anggaranId: d.anggaran_id });
    if (galatRujukan.length) return NextResponse.json({ error: galatRujukan[0], errors: galatRujukan }, { status: 422 });

    const db = getSupabaseAdmin();
    const tahun = await ambilTahunAktif();

    if (d.kode_kegiatan) {
      const { data: ada } = await db.from("kegiatan").select("kegiatan_id").eq("kode_kegiatan", d.kode_kegiatan).limit(1);
      if (ada && ada.length) return NextResponse.json({ error: "Kode kegiatan sudah dipakai." }, { status: 409 });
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
        .select("kegiatan_id, kode_kegiatan")
        .single();
      if (!error && data) {
        baru = { kegiatan_id: String(data.kegiatan_id), kode_kegiatan: String(data.kode_kegiatan) };
        break;
      }
      if (error?.code === "23505") {
        if (d.kode_kegiatan) return NextResponse.json({ error: "Kode kegiatan sudah dipakai." }, { status: 409 });
        continue; // kode otomatis bentrok: hitung ulang
      }
      console.error("[POST /api/kegiatan] insert", error);
      return NextResponse.json({ error: "Gagal menyimpan kegiatan." }, { status: 500 });
    }
    if (!baru) return NextResponse.json({ error: "Gagal membuat kode kegiatan otomatis. Coba lagi." }, { status: 409 });

    if (d.operator_ids.length) {
      const { error: errRole } = await db
        .from("kegiatan_role")
        .insert(d.operator_ids.map((uid) => ({ kegiatan_id: baru!.kegiatan_id, user_id: uid, peran: "OPERATOR" })));
      if (errRole) {
        console.error("[POST /api/kegiatan] role", errRole);
        await db.from("kegiatan").delete().eq("kegiatan_id", baru.kegiatan_id); // batalkan agar tidak setengah jadi
        return NextResponse.json({ error: "Gagal menyimpan Operator kegiatan. Coba lagi." }, { status: 500 });
      }
    }

    catatAudit(req, { userId: s.userId, aksi: "KEGIATAN_BUAT", entitas: "kegiatan", entitasId: baru!.kegiatan_id, kegiatanId: baru!.kegiatan_id, ringkasan: `Buat kegiatan ${d.nama_kegiatan}`, metadata: null });
    return NextResponse.json({ item: baru }, { status: 201 });
  } catch (e) {
    const r = galatAuth(e);
    if (r) return r;
    console.error("[POST /api/kegiatan]", e);
    return NextResponse.json({ error: "Terjadi kesalahan server." }, { status: 500 });
  }
}
