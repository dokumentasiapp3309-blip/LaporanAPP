import Link from "next/link";
import { verifySession } from "@/lib/auth";
import { getSupabaseAdmin } from "@/lib/supabase";

const TAHAP = [
  { no: 1, judul: "Pelatihan / Rapat", ket: "Dokumen & daftar hadir" },
  { no: 2, judul: "Persiapan", ket: "Penugasan, surat tugas, sampel" },
  { no: 3, judul: "Lapangan", ket: "Status sampel & monitoring" },
  { no: 4, judul: "Perjadin & SPJ", ket: "Laporan, kwitansi, rekap translok" },
  { no: 5, judul: "Penilaian", ket: "Supervisi & skor 1–10" },
];

const STAT = [
  { label: "Kegiatan Aktif", ket: "Tahun berjalan" },
  { label: "Sampel Selesai", ket: "Persentase sudah / belum" },
  { label: "Perjadin Menunggu", ket: "Perlu verifikasi" },
  { label: "Rata-rata Nilai", ket: "Skala 1–10" },
];

export default async function DashboardPage() {
  const s = await verifySession();
  const isAdmin = s?.role === "ADMIN";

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
    /* tampilan kerangka tetap jalan tanpa pengaturan */
  }

  return (
    <main className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6">
      <header>
        <h1 className="text-xl font-semibold">Halo, {s?.nama ?? "Pengguna"}</h1>
        <p className="text-sm text-gray-600">
          {namaInstansi ? `${namaInstansi} · ` : ""}
          Tahun aktif {tahunAktif ?? "—"}
        </p>
      </header>

      <div className="rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-800">
        Ini tampilan kerangka. Angka dan daftar kegiatan terisi setelah modul Kegiatan selesai.
      </div>

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {STAT.map((x) => (
          <div key={x.label} className="rounded-lg border border-gray-200 bg-white p-4 shadow-sm">
            <p className="text-xs text-gray-500">{x.label}</p>
            <p className="mt-1 text-2xl font-semibold text-gray-300">—</p>
            <p className="mt-1 text-xs text-gray-400">{x.ket}</p>
          </div>
        ))}
      </section>

      <section className="rounded-lg border border-gray-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-200 px-4 py-3">
          <div className="flex gap-1 text-sm">
            <span className="rounded-md bg-blue-50 px-3 py-1.5 font-medium text-blue-700">Kegiatan {tahunAktif ?? ""}</span>
            <span className="rounded-md px-3 py-1.5 text-gray-500">Arsip</span>
          </div>
          <button disabled className="cursor-not-allowed rounded-lg bg-blue-600 px-3 py-1.5 text-sm font-medium text-white opacity-50">
            + Kegiatan Baru
          </button>
        </div>
        <div className="divide-y divide-gray-100">
          {[0, 1, 2].map((i) => (
            <div key={i} className="flex items-center gap-4 px-4 py-4">
              <div className="h-10 w-10 shrink-0 rounded-lg bg-gray-100" />
              <div className="flex-1 space-y-2">
                <div className="h-3 w-2/3 rounded bg-gray-100" />
                <div className="h-3 w-1/3 rounded bg-gray-100" />
              </div>
              <div className="hidden h-6 w-20 rounded-full bg-gray-100 sm:block" />
            </div>
          ))}
        </div>
        <p className="border-t border-gray-100 px-4 py-3 text-center text-sm text-gray-500">Belum ada kegiatan ditampilkan.</p>
      </section>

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
