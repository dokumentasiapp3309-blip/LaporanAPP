import { isIP } from "node:net";
import { NextResponse } from "next/server";
import { bukaKunciLogin, requireAdmin } from "@/lib/auth";
import { getSupabaseAdmin } from "@/lib/supabase";
import { catatAudit, ipDari } from "@/lib/audit";
import { RE_UUID } from "@/lib/validators";

/**
 * Keamanan akun (khusus Admin). id_pegawai tidak pernah dikirim ke browser.
 * GET [?q=nama/ID] -> { terkunci, ip, diblokir, ipSaya, dikunci, awal: {jumlah, items}, hasil }
 * POST { aksi: "kunci"|"buka_kunci"|"buka_sementara", user_id, alasan? } | { aksi: "buka_ip"|"blokir_ip"|"buka_blokir_ip", ip, alasan? }
 */
const BATAS_ID = 5; // sama dengan login_coba (p8-11)
const BATAS_IP = 30; // sama dengan login_coba_ip (p8-16)

const galatJson = (pesan: string, status: number) => NextResponse.json({ error: pesan }, { status });

function galat(e: unknown) {
  const m = e instanceof Error ? e.message : "";
  if (m === "UNAUTHORIZED") return galatJson("Sesi berakhir. Silakan login ulang.", 401);
  if (m === "MUST_CHANGE_PASSWORD") return galatJson("Ganti password terlebih dahulu.", 403);
  if (m === "FORBIDDEN") return galatJson("Hanya Admin yang dapat mengakses.", 403);
  console.error("[admin/keamanan]", e);
  return galatJson("Terjadi kesalahan server. Pastikan migrasi p8-17 dan p8-18 sudah dijalankan.", 500);
}

function cek<T>(r: { data: T | null; error: { message: string } | null }): T {
  if (r.error) throw new Error(r.error.message);
  return r.data as T;
}

type Akun = { user_id: string; id_pegawai: string; nama_lengkap: string; is_aktif: boolean; dikunci_at: string | null; dikunci_alasan: string | null };
const KOLOM = "user_id, id_pegawai, nama_lengkap, is_aktif, dikunci_at, dikunci_alasan";
const aman = ({ id_pegawai: _id, ...sisa }: Akun) => sisa;

export async function GET(req: Request) {
  try {
    await requireAdmin();
    const db = getSupabaseAdmin();
    const q = (new URL(req.url).searchParams.get("q") ?? "").replace(/[,()%*_\\]/g, " ").trim().slice(0, 60);

    const [percobaan, dikunci, awal, cari, diblokir] = await Promise.all([
      db.from("login_percobaan").select("kunci, jumlah, sampai").gt("sampai", new Date().toISOString()).gt("jumlah", BATAS_ID).order("sampai", { ascending: false }).limit(200),
      db.from("users").select(KOLOM).not("dikunci_at", "is", null).order("dikunci_at", { ascending: false }),
      db.from("users").select(KOLOM, { count: "exact" }).eq("must_change_password", true).eq("is_aktif", true).is("dikunci_at", null).order("nama_lengkap").limit(50),
      q ? db.from("users").select(KOLOM).or(`nama_lengkap.ilike.%${q}%,id_pegawai.ilike.%${q}%`).order("nama_lengkap").limit(20) : null,
      db.from("ip_diblokir").select("ip, alasan, dibuat_at").order("dibuat_at", { ascending: false }),
    ]);

    const perId = new Map<string, string>(); // id (huruf kecil) -> terkunci sampai
    const ip: { ip: string; sampai: string }[] = [];
    for (const r of cek(percobaan) as { kunci: string; jumlah: number; sampai: string }[]) {
      if (r.kunci.startsWith("ip#") && !r.kunci.includes("|")) {
        if (r.jumlah > BATAS_IP) ip.push({ ip: r.kunci.slice(3), sampai: r.sampai });
        continue;
      }
      const id = r.kunci.slice(0, r.kunci.lastIndexOf("|"));
      if (!perId.has(id)) perId.set(id, r.sampai); // urutan menurun: yang pertama paling lama
    }

    let terkunci: { user_id: string; nama_lengkap: string; sampai: string }[] = [];
    if (perId.size) {
      const ids = [...perId.keys()];
      const akun = cek(await db.from("users").select(KOLOM).in("id_pegawai", [...ids, ...ids.map((i) => i.toUpperCase())])) as Akun[];
      terkunci = akun.map((a) => ({ user_id: a.user_id, nama_lengkap: a.nama_lengkap, sampai: perId.get(a.id_pegawai.toLowerCase()) ?? "" }));
    }

    return NextResponse.json({
      terkunci,
      ip,
      diblokir: cek(diblokir),
      ipSaya: ipDari(req),
      dikunci: (cek(dikunci) as Akun[]).map(aman),
      awal: { jumlah: awal.count ?? 0, items: (cek(awal) as Akun[]).map(aman) },
      hasil: cari ? (cek(cari) as Akun[]).map(aman) : [],
    });
  } catch (e) {
    return galat(e);
  }
}

export async function POST(req: Request) {
  try {
    const admin = await requireAdmin();
    const body = (await req.json().catch(() => null)) as { aksi?: unknown; user_id?: unknown; ip?: unknown; alasan?: unknown } | null;
    const db = getSupabaseAdmin();

    if (body?.aksi === "buka_ip") {
      const ip = typeof body.ip === "string" ? body.ip.slice(0, 64) : "";
      if (!ip) return galatJson("Alamat IP tidak valid.", 422);
      cek(await db.from("login_percobaan").delete().eq("kunci", `ip#${ip}`));
      catatAudit(req, { userId: admin.userId, aksi: "LOGIN_BUKA_KUNCI", entitas: "login_percobaan", entitasId: null, ringkasan: "Buka kunci login satu alamat IP" });
      return NextResponse.json({ ok: true });
    }

    if (body?.aksi === "blokir_ip" || body?.aksi === "buka_blokir_ip") {
      const ip = typeof body.ip === "string" ? body.ip.trim().toLowerCase() : "";
      if (!isIP(ip)) return galatJson("Alamat IP tidak valid.", 422);
      const blokir = body.aksi === "blokir_ip";
      if (blokir) {
        if (ip === ipDari(req).toLowerCase()) return galatJson("Itu alamat IP yang sedang Anda pakai.", 422);
        const alasan = typeof body.alasan === "string" ? body.alasan.trim().slice(0, 200) : "";
        cek(await db.from("ip_diblokir").upsert({ ip, alasan: alasan || null, dibuat_oleh: admin.userId }));
      } else {
        cek(await db.from("ip_diblokir").delete().eq("ip", ip));
      }
      cek(await db.from("login_percobaan").delete().eq("kunci", `ip#${ip}`));
      catatAudit(req, { userId: admin.userId, aksi: blokir ? "IP_BLOKIR" : "IP_BUKA_BLOKIR", entitas: "ip_diblokir", entitasId: null, ringkasan: `${blokir ? "Blokir permanen" : "Buka blokir"} IP ${ip}` });
      return NextResponse.json({ ok: true });
    }

    const id = typeof body?.user_id === "string" ? body.user_id : "";
    if (!RE_UUID.test(id)) return galatJson("Pengguna tidak valid.", 422);
    const akun = cek(await db.from("users").select(KOLOM).eq("user_id", id).maybeSingle()) as Akun | null;
    if (!akun) return galatJson("Pengguna tidak ditemukan.", 404);

    let aksi: string;
    let ringkasan: string;
    if (body?.aksi === "kunci") {
      if (id === admin.userId) return galatJson("Anda tidak dapat mengunci akun sendiri.", 422);
      const alasan = typeof body.alasan === "string" ? body.alasan.trim().slice(0, 200) : "";
      cek(await db.from("users").update({ dikunci_at: new Date().toISOString(), dikunci_alasan: alasan || null }).eq("user_id", id));
      [aksi, ringkasan] = ["AKUN_KUNCI", `Kunci permanen akun ${akun.nama_lengkap}`];
    } else if (body?.aksi === "buka_kunci") {
      cek(await db.from("users").update({ dikunci_at: null, dikunci_alasan: null }).eq("user_id", id));
      await bukaKunciLogin(akun.id_pegawai);
      [aksi, ringkasan] = ["AKUN_BUKA_KUNCI", `Buka kunci permanen akun ${akun.nama_lengkap}`];
    } else if (body?.aksi === "buka_sementara") {
      await bukaKunciLogin(akun.id_pegawai);
      [aksi, ringkasan] = ["LOGIN_BUKA_KUNCI", `Buka kunci login ${akun.nama_lengkap}`];
    } else {
      return galatJson("Aksi tidak dikenal.", 422);
    }
    catatAudit(req, { userId: admin.userId, aksi, entitas: "users", entitasId: id, ringkasan });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return galat(e);
  }
}
