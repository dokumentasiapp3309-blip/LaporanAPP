"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";

/**
 * P5.1b/P5.3c — Kerangka tampilan mobile.
 * Mode ditentukan dari alamat: /pengawas -> menu Monitoring · Laporan · Penilaian (dua terakhir "Segera": P6.x/P7.1) · Akun;
 * /petugas -> Kegiatan · Laporan (/petugas/laporan, P6.1) · Akun. /tampilan (pemilih) tanpa menu bawah.
 * Akun = lembar bawah: identitas, pindah tampilan (hanya bila `pilihan` > 1, Aturan 19c) dan Logout.
 */
export type TampilanMobile = "petugas" | "pengawas" | "lengkap";

const ICON = {
  list: "M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01",
  file: "M7 3h7l5 5v12a1 1 0 01-1 1H7a1 1 0 01-1-1V4a1 1 0 011-1zM14 3v5h5M9 13h6M9 17h6",
  user: "M20 21v-1a5 5 0 00-5-5H9a5 5 0 00-5 5v1M12 11a4 4 0 100-8 4 4 0 000 8z",
  logout: "M15 17l5-5-5-5M20 12H9M12 21H5a1 1 0 01-1-1V4a1 1 0 011-1h7",
  desktop: "M4 5h16a1 1 0 011 1v10a1 1 0 01-1 1H4a1 1 0 01-1-1V6a1 1 0 011-1zM8 21h8M12 17v4",
  chart: "M4 20V10M10 20V4M16 20v-8M22 20H2",
  star: "M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9L12 3z",
  swap: "M7 7h13M16 3l4 4-4 4M17 17H4M8 13l-4 4 4 4",
};

const NAMA_TAMPILAN: Record<TampilanMobile, string> = {
  petugas: "Pendataan",
  pengawas: "Pengawasan",
  lengkap: "Dashboard lengkap",
};
const ALAMAT_TAMPILAN: Record<TampilanMobile, string> = {
  petugas: "/petugas",
  pengawas: "/pengawas",
  lengkap: "/dashboard",
};

function Icon({ d, className = "h-6 w-6" }: { d: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

export default function MobileShell({
  nama,
  idPegawai,
  pilihan,
  children,
}: {
  nama: string;
  idPegawai: string;
  pilihan: TampilanMobile[];
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [akun, setAkun] = useState(false);
  const [proses, setProses] = useState<null | "keluar" | TampilanMobile>(null);
  const inisial = (nama || "?").trim().charAt(0).toUpperCase();

  const modePengawas = pathname === "/pengawas" || pathname.startsWith("/pengawas/");
  const modePemilih = pathname === "/tampilan";
  const saatIni: TampilanMobile = modePengawas ? "pengawas" : "petugas";
  const aktifUtama = modePengawas ? modePengawas : pathname === "/petugas" || pathname.startsWith("/petugas/");
  const aktifLaporan = !modePengawas && pathname.startsWith("/petugas/laporan");
  const aktifKegiatan = aktifUtama && !aktifLaporan;
  const lainnya = pilihan.filter((p) => p !== saatIni);
  const bolehGanti = pilihan.length > 1;

  async function logout() {
    setProses("keluar");
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } finally {
      router.replace("/login");
      router.refresh();
    }
  }

  async function pindah(t: TampilanMobile) {
    setProses(t);
    try {
      await fetch("/api/petugas/tampilan", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ tampilan: t }) });
    } catch {
      /* tetap pindah; middleware memakai cookie bila terpasang */
    }
    window.location.assign(ALAMAT_TAMPILAN[t]);
  }

  const tab = "flex flex-1 flex-col items-center gap-0.5 py-2 text-[11px] font-medium";
  const tabMati = `${tab} cursor-not-allowed text-slate-300`;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="sticky top-0 z-20 flex items-center justify-between border-b border-slate-200 bg-white px-4 py-3">
        <span className="text-base font-semibold">{modePemilih ? "Pilih Tampilan" : modePengawas ? "Pengawasan Lapangan" : "Kegiatan Lapangan"}</span>
        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-blue-600 text-xs font-semibold text-white">{inisial}</span>
      </header>

      <main className={`mx-auto w-full max-w-xl px-4 pt-4 ${modePemilih ? "pb-8" : "pb-28"}`}>{children}</main>

      {!modePemilih && (
        <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)]" aria-label="Menu utama">
          <div className="mx-auto flex max-w-xl">
            {modePengawas ? (
              <>
                <Link href="/pengawas" aria-current={aktifUtama ? "page" : undefined} className={`${tab} ${aktifUtama ? "text-blue-700" : "text-slate-500"}`}>
                  <Icon d={ICON.chart} />
                  Monitoring
                </Link>
                <span className={tabMati} title="Segera hadir (P6.x)">
                  <Icon d={ICON.file} />
                  Laporan
                  <span className="-mt-0.5 text-[9px] font-normal">Segera</span>
                </span>
                <span className={tabMati} title="Segera hadir (P7.1)">
                  <Icon d={ICON.star} />
                  Penilaian
                  <span className="-mt-0.5 text-[9px] font-normal">Segera</span>
                </span>
              </>
            ) : (
              <>
                <Link href="/petugas" aria-current={aktifKegiatan ? "page" : undefined} className={`${tab} ${aktifKegiatan ? "text-blue-700" : "text-slate-500"}`}>
                  <Icon d={ICON.list} />
                  Kegiatan
                </Link>
                <Link href="/petugas/laporan" aria-current={aktifLaporan ? "page" : undefined} className={`${tab} ${aktifLaporan ? "text-blue-700" : "text-slate-500"}`}>
                  <Icon d={ICON.file} />
                  Laporan
                </Link>
              </>
            )}
            <button type="button" onClick={() => setAkun(true)} className={`${tab} ${akun ? "text-blue-700" : "text-slate-500"}`}>
              <Icon d={ICON.user} />
              Akun
            </button>
          </div>
        </nav>
      )}

      {akun && (
        <div className="fixed inset-0 z-40">
          <div className="absolute inset-0 bg-black/40" onClick={() => setAkun(false)} aria-hidden="true" />
          <div className="absolute inset-x-0 bottom-0 mx-auto max-w-xl rounded-t-2xl bg-white p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] shadow-xl" role="dialog" aria-label="Akun">
            <div className="flex items-center gap-3 pb-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-blue-600 text-base font-semibold text-white">{inisial}</span>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-slate-900">{nama}</p>
                <p className="truncate text-xs text-slate-500">{idPegawai}</p>
              </div>
            </div>
            <div className="space-y-2">
              {bolehGanti && (
                <>
                  <p className="flex items-center gap-1.5 pt-1 text-xs font-medium uppercase tracking-wide text-slate-500">
                    <Icon d={ICON.swap} className="h-4 w-4" />
                    Ganti tampilan
                  </p>
                  {lainnya.map((t) => (
                    <button
                      key={t}
                      type="button"
                      disabled={proses !== null}
                      onClick={() => void pindah(t)}
                      className="flex min-h-12 w-full items-center gap-3 rounded-xl border border-slate-300 px-4 text-sm font-medium text-slate-800 disabled:opacity-50"
                    >
                      <Icon d={t === "lengkap" ? ICON.desktop : t === "pengawas" ? ICON.chart : ICON.list} className="h-5 w-5" />
                      {proses === t ? "Membuka…" : NAMA_TAMPILAN[t]}
                    </button>
                  ))}
                </>
              )}
              <button type="button" disabled={proses !== null} onClick={() => void logout()} className="flex min-h-12 w-full items-center gap-3 rounded-xl border border-red-200 px-4 text-sm font-medium text-red-700 disabled:opacity-50">
                <Icon d={ICON.logout} className="h-5 w-5" />
                {proses === "keluar" ? "Keluar…" : "Logout"}
              </button>
              <button type="button" onClick={() => setAkun(false)} className="min-h-11 w-full rounded-xl text-sm text-slate-500">
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
