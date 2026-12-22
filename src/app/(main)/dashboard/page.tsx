import { Suspense } from "react";
import Link from "next/link";
import { bolehBuatKegiatan, verifySession } from "@/lib/auth";
import { getSupabaseAdmin } from "@/lib/supabase";
import DashboardClient from "./DashboardClient";

const TAHAP = [
  { no: 1, judul: "Pelatihan / Rapat", ket: "Dokumen & daftar hadir" },
  { no: 2, judul: "Persiapan", ket: "Penugasan, surat tugas, sampel" },
  { no: 3, judul: "Lapangan", ket: "Status sampel & monitoring" },
  { no: 4, judul: "Perjadin & SPJ", ket: "Laporan, kwitansi, rekap translok" },
  { no: 5, judul: "Penilaian", ket: "Supervisi & skor 1–10" },
];

/** Data dinamis (cookie + DB) dibaca di sini, di dalam <Suspense> (cacheComponents, Bagian 10). */
async function Isi() {
  const s = await verifySession();
  const isAdmin = s?.role === "ADMIN";
  const bolehBuat = s ? await bolehBuatKegiatan(s.userId) : false; // RL.2: dari DB, bukan cookie

  let tahunAktif: number | null = null;
  let namaInstansi: string | null = null;
  try {
    const { data } = await getSupabaseAdmin()
      .from("pengaturan_instansi")
      .select("nama_instansi, tahun_aktif")
      .eq("id", 1)
      .maybeSingle();
    tahunAktif = (data?.tahun_aktif as number | undefined) ?? null;
    namaInstansi = (data?.nama_instansi as string | undefined) ?? null;
  } catch {
    /* dashboard tetap tampil tanpa pengaturan instansi */
  }

  return (
    <main className="mx-auto w-full max-w-[1440px] space-y-6 px-4 py-4 sm:px-6 sm:py-6 lg:px-8">
      <header>
        <h1 className="text-xl font-semibold">Halo, {s?.nama ?? "Pengguna"}</h1>
        <p className="text-sm text-gray-600">
          {namaInstansi ? `${namaInstansi} · ` : ""}
          Tahun aktif {tahunAktif ?? "—"}
        </p>
      </header>

      <DashboardClient tahunAktif={tahunAktif} bolehBuat={bolehBuat} />

      <section>
        <h2 className="mb-3 text-sm font-semibold text-gray-700">Alur setiap kegiatan</h2>
        <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {TAHAP.map((t) => (
            <li key={t.no} className="rounded-lg border border-gray-200 bg-white p-4 shadow-sm">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-blue-600 text-xs font-semibold text-white">{t.no}</span>
              <p className="mt-2 text-sm font-medium">{t.judul}</p>
              <p className="mt-0.5 text-xs text-gray-500">{t.ket}</p>
            </li>
          ))}
        </ol>
      </section>

      {isAdmin && (
        <section>
          <h2 className="mb-3 text-sm font-semibold text-gray-700">Pintasan Admin</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <Link href="/admin/instansi" className="rounded-lg border border-gray-200 bg-white p-4 shadow-sm hover:border-blue-300">
              <p className="text-sm font-medium">Pengaturan Instansi</p>
              <p className="mt-0.5 text-xs text-gray-500">Tahun aktif, Bendahara, PPK, arsip tahun lama</p>
            </Link>
            <Link href="/admin/users" className="rounded-lg border border-gray-200 bg-white p-4 shadow-sm hover:border-blue-300">
              <p className="text-sm font-medium">Master Petugas</p>
              <p className="mt-0.5 text-xs text-gray-500">Tambah, import Excel, reset password</p>
            </Link>
          </div>
        </section>
      )}
    </main>
  );
}

export default function DashboardPage() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto w-full max-w-[1440px] space-y-6 px-4 py-4 sm:px-6 sm:py-6 lg:px-8">
          <div className="h-12 w-1/3 animate-pulse rounded bg-gray-100" />
          <div className="h-64 animate-pulse rounded-lg bg-gray-100" />
        </main>
      }
    >
      <Isi />
    </Suspense>
  );
}
