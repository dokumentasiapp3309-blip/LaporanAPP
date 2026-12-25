import { Suspense } from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { bolehKegiatanDesktop, getKegiatanHak, verifySession } from "@/lib/auth";
import { getSupabaseAdmin } from "@/lib/supabase";
import { RE_UUID } from "@/lib/validators";
import KegiatanDetailClient from "./KegiatanDetailClient";

/**
 * P3.2 — Detail kegiatan. Server Component dibungkus <Suspense> (cacheComponents:
 * params + cookies + query DB bersifat dinamis; TANPA `export const dynamic`).
 */

const BULAN = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];

/** "2026-11-25" -> "25 Nov 2026" (tanpa konversi zona waktu). */
function formatTanggal(v: unknown): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v ?? ""));
  if (!m) return "-";
  return `${Number(m[3])} ${BULAN[Number(m[2]) - 1] ?? m[2]} ${m[1]}`;
}

const BADGE_STATUS: Record<string, string> = {
  DRAFT: "bg-gray-100 text-gray-700",
  AKTIF: "bg-green-100 text-green-700",
  SELESAI: "bg-blue-100 text-blue-700",
  ARSIP: "bg-amber-100 text-amber-800",
};

export default function KegiatanDetailPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<Kerangka />}>
      <Isi params={params} />
    </Suspense>
  );
}

function Kerangka() {
  return (
    <main className="mx-auto max-w-6xl p-4 sm:p-6">
      <div className="h-5 w-40 animate-pulse rounded bg-gray-200" />
      <div className="mt-4 h-28 animate-pulse rounded-lg border border-gray-200 bg-white shadow-sm" />
      <div className="mt-4 h-64 animate-pulse rounded-lg border border-gray-200 bg-white shadow-sm" />
    </main>
  );
}

async function Isi({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  const sesi = await verifySession();
  if (!sesi) redirect("/login");
  if (sesi.mustChange) redirect("/ganti-password");

  if (!RE_UUID.test(id)) notFound();
  const hasil = await getKegiatanHak(sesi.userId, id);
  if (!hasil) notFound(); // tidak ada / tidak berhak: 404 agar keberadaan tidak bocor
  if (!(await bolehKegiatanDesktop(sesi.userId, id))) notFound(); // RL.2
  const { kegiatan, hak } = hasil;

  const tipe = kegiatan.tipe_kegiatan === "LAPANGAN" ? "LAPANGAN" : "RAPAT_RUTIN";
  const status = String(kegiatan.status_kegiatan ?? "");
  const arsip = status === "ARSIP";

  let ketuaNama = "-";
  const ketuaId = (kegiatan.ketua_tim_id as string | null) ?? null;
  if (ketuaId) {
    const { data } = await getSupabaseAdmin()
      .from("users")
      .select("nama_lengkap")
      .eq("user_id", ketuaId)
      .maybeSingle();
    if (data?.nama_lengkap) ketuaNama = String(data.nama_lengkap);
  }

  const periode =
    kegiatan.tgl_mulai && kegiatan.tgl_selesai && kegiatan.tgl_mulai !== kegiatan.tgl_selesai
      ? `${formatTanggal(kegiatan.tgl_mulai)} – ${formatTanggal(kegiatan.tgl_selesai)}`
      : formatTanggal(kegiatan.tgl_mulai ?? kegiatan.tgl_selesai);

  return (
    <main className="mx-auto max-w-6xl p-4 sm:p-6">
      <Link href="/dashboard" className="text-sm text-blue-700 hover:underline">
        ← Kembali ke Dashboard
      </Link>

      <section className="mt-3 rounded-lg border border-gray-200 bg-white p-4 shadow-sm sm:p-5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded bg-gray-100 px-2 py-0.5 font-mono text-xs text-gray-700">
            {String(kegiatan.kode_kegiatan ?? "-")}
          </span>
          <span className="rounded bg-blue-50 px-2 py-0.5 text-xs font-medium text-blue-700">
            {tipe === "LAPANGAN" ? "Kegiatan Lapangan" : "Rapat Rutin"}
          </span>
          <span className={`rounded px-2 py-0.5 text-xs font-medium ${BADGE_STATUS[status] ?? "bg-gray-100 text-gray-700"}`}>
            {status || "-"}
          </span>
        </div>
        <h1 className="mt-2 text-lg font-semibold text-gray-900 sm:text-xl">{String(kegiatan.nama_kegiatan ?? "")}</h1>
        <dl className="mt-3 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <dt className="text-xs text-gray-500">Periode</dt>
            <dd className="text-gray-900">{periode}</dd>
          </div>
          {(tipe === "RAPAT_RUTIN" || kegiatan.ada_pelatihan !== false) && (
            <div>
              <dt className="text-xs text-gray-500">Lokasi Pelatihan</dt>
              <dd className="text-gray-900">{String(kegiatan.lokasi_pelatihan || "-")}</dd>
            </div>
          )}
          <div>
            <dt className="text-xs text-gray-500">Ketua Tim</dt>
            <dd className="text-gray-900">{ketuaNama}</dd>
          </div>
          <div>
            <dt className="text-xs text-gray-500">Peran Anda</dt>
            <dd className="text-gray-900">{hak.peranSaya.length ? hak.peranSaya.join(", ") : "-"}</dd>
          </div>
        </dl>
        {tipe === "LAPANGAN" && kegiatan.ada_translok === false && hak.bisaUbah && !arsip && (
          <p className="mt-3 rounded border border-gray-200 bg-gray-50 px-3 py-2 text-sm text-gray-700">
            Translok nonaktif. Aktifkan lewat Ubah Kegiatan.
          </p>
        )}
        {arsip && (
          <p className="mt-3 rounded border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
            Kegiatan ini sudah diarsipkan: hanya bisa dilihat, dokumen tidak dapat diunggah atau dihapus.
          </p>
        )}
      </section>

      <KegiatanDetailClient kegiatanId={id} tipeKegiatan={tipe} bisaUbah={hak.bisaUbah}
        adaTranslok={kegiatan.ada_translok !== false}
        adaUpdating={kegiatan.ada_updating === true}
        adaPulsa={
          (kegiatan.pulsa_pelatihan === true || kegiatan.pulsa_lapangan === true) &&
          hak.peranSaya.some((p) => ["Admin", "Viewer", "Ketua Tim", "Pembuat", "Operator"].includes(p))
        }
      />
    </main>
  );
}
