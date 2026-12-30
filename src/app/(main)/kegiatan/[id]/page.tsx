import { LencanaKegiatan } from "@/components/ui";
import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { bolehKegiatanDesktop, getKegiatanHak, verifySession } from "@/lib/auth";
import { getSupabaseAdmin } from "@/lib/supabase";
import { RE_UUID } from "@/lib/validators";
import CatatanPenutupan from "./CatatanPenutupan";
import KegiatanDetailClient from "./KegiatanDetailClient";
import { TautanKembali, TombolBatalArsip } from "./AksiDetail";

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

export default function KegiatanDetailPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<Kerangka />}>
      <Isi params={params} />
    </Suspense>
  );
}

function Kerangka() {
  return (
    <main className="mx-auto max-w-[90rem] p-4 sm:p-6">
      <div className="h-5 w-40 animate-pulse rounded bg-slate-200" />
      <div className="mt-4 h-28 animate-pulse rounded-xl border border-slate-200 bg-white shadow-sm" />
      <div className="mt-4 h-64 animate-pulse rounded-xl border border-slate-200 bg-white shadow-sm" />
    </main>
  );
}

async function Isi({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  const sesi = await verifySession();
  if (!sesi) redirect("/api/auth/sesi-habis");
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
    <main className="mx-auto max-w-[90rem] p-4 sm:p-6">
      <TautanKembali />

      <section className="mt-2 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <h1 className="min-w-0 break-words text-xl font-semibold text-slate-900">{String(kegiatan.nama_kegiatan ?? "")}</h1>
          <LencanaKegiatan status={status || "-"} />
        </div>
        <p className="mt-1 text-sm text-slate-600">
          {periode} · Ketua Tim: {ketuaNama}
        </p>
        <details className="text-sm">
          <summary className="flex min-h-11 cursor-pointer items-center text-blue-700 sm:min-h-8">Info kegiatan</summary>
          <p className="text-slate-600">
            {String(kegiatan.kode_kegiatan ?? "-")} · {tipe === "LAPANGAN" ? "Kegiatan Lapangan" : "Rapat Rutin"}
          </p>
          <dl className="mt-2 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2 lg:grid-cols-4">
            {(tipe === "RAPAT_RUTIN" || kegiatan.ada_pelatihan !== false) && (
              <div>
                <dt className="text-xs text-slate-500">Lokasi Pelatihan</dt>
                <dd className="text-slate-900">{String(kegiatan.lokasi_pelatihan || "-")}</dd>
              </div>
            )}
            <div>
              <dt className="text-xs text-slate-500">Peran Anda</dt>
              <dd className="text-slate-900">{hak.peranSaya.length ? hak.peranSaya.join(", ") : "-"}</dd>
            </div>
          </dl>
        </details>
        {tipe === "LAPANGAN" && kegiatan.ada_translok === false && hak.bisaUbah && !arsip && (
          <p className="mt-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700">
            Translok nonaktif. Aktifkan lewat Ubah Kegiatan.
          </p>
        )}
        {arsip && (
          <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
            Kegiatan ini sudah diarsipkan: hanya bisa dilihat, dokumen tidak dapat diunggah atau dihapus.
          </p>
        )}
        {arsip && hasil.isAdmin && <TombolBatalArsip kegiatanId={id} />}
      </section>

      <CatatanPenutupan kegiatanId={id} />

      <KegiatanDetailClient kegiatanId={id} tipeKegiatan={tipe} bisaUbah={hak.bisaUbah}
        pengelola={hasil.isAdmin || hak.peranSaya.some((p) => ["Ketua Tim", "Pembuat", "Operator"].includes(p))}
        adaPelatihan={kegiatan.ada_pelatihan !== false}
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
