import "server-only";
import { createHmac } from "node:crypto";
import { after } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase";
import { RETENSI_HARI } from "@/lib/audit-aksi";

/** C2 (18.1): catatan aktivitas. Best-effort: tidak pernah menggagalkan atau menunda aksi utama. */
export interface Audit {
  userId?: string | null;
  aksi: string;
  entitas: string;
  entitasId?: string | null;
  kegiatanId?: string | null;
  ringkasan: string;
  metadata?: unknown;
  /** Batas panjang metadata bila perlu lebih dari bawaan (mis. daftar ID SLS). */
  maksMetadata?: number;
  /** Lewati bila aksi yang sama (user + IP) sudah tercatat dalam N menit terakhir. */
  sekaliDalamMenit?: number;
}

const MAKS_METADATA = 2000;
const RAHASIA = /password|hash|token|cookie|secret|nik|id_pegawai/i;

/** IP diisi Vercel; bukan nilai kiriman browser. */
export function ipDari(req: Request): string {
  return req.headers.get("x-real-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "-";
}

function bersihkan(metadata: unknown, maks = MAKS_METADATA): unknown {
  if (metadata === undefined || metadata === null) return null;
  const teks = JSON.stringify(metadata, (k, v) => (RAHASIA.test(k) ? undefined : v));
  if (!teks) return null;
  return teks.length > maks ? { terpotong: true } : JSON.parse(teks);
}

async function simpan(ip: string, a: Audit): Promise<void> {
  const db = getSupabaseAdmin();
  const rahasia = process.env.SESSION_SECRET;
  const ipHash = rahasia && ip !== "-" ? createHmac("sha256", rahasia).update(`audit:${ip}`).digest("hex").slice(0, 16) : null;

  if (a.sekaliDalamMenit && a.userId) {
    let q = db.from("audit_log").select("audit_id").eq("aksi", a.aksi).eq("user_id", a.userId)
      .gte("created_at", new Date(Date.now() - a.sekaliDalamMenit * 60_000).toISOString());
    if (ipHash) q = q.eq("ip_hash", ipHash);
    const { data } = await q.limit(1);
    if (data?.length) return;
  }

  let nama = "";
  if (a.userId) {
    const { data } = await db.from("users").select("nama_lengkap").eq("user_id", a.userId).maybeSingle();
    nama = data?.nama_lengkap ?? "";
  }

  const { error } = await db.from("audit_log").insert({
    user_id: a.userId ?? null,
    nama_user: nama,
    aksi: a.aksi,
    entitas: a.entitas,
    entitas_id: a.entitasId ?? null,
    kegiatan_id: a.kegiatanId ?? null,
    ringkasan: a.ringkasan.slice(0, 300),
    metadata: bersihkan(a.metadata, a.maksMetadata),
    ip_hash: ipHash,
  });
  if (error) throw new Error(error.message);

  // Retensi: sesekali saja, agar tidak menambah query di tiap aksi.
  if (Math.random() < 0.02) {
    await db.from("audit_log").delete().lt("created_at", new Date(Date.now() - RETENSI_HARI * 86_400_000).toISOString());
  }
}

/** `sumber` = Request, atau alamat IP. Ditulis sesudah respons terkirim. */
export function catatAudit(sumber: Request | string, a: Audit): void {
  try {
    const ip = typeof sumber === "string" ? sumber : ipDari(sumber);
    const tulis = () => simpan(ip, a).catch((e) => console.error("[audit]", a.aksi, e));
    try {
      after(tulis);
    } catch {
      void tulis(); // di luar konteks permintaan
    }
  } catch (e) {
    console.error("[audit]", a.aksi, e);
  }
}
