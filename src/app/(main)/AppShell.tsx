"use client";

import Logo, { NAMA_APLIKASI } from "@/components/Logo";
import Link from "next/link";
import { hapusSemuaDraf } from "@/lib/draf";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { UmpanBalikHost } from "@/components/umpan-balik";

interface NavItem {
  label: string;
  href: string;
  icon: string; // path SVG 24x24 (stroke)
  soon?: boolean; // belum tersedia (menu kerangka)
  cariMitra?: boolean; // hanya Admin, Viewer, Ketua Tim
}

interface NavGroup {
  title: string;
  adminOnly?: boolean;
  items: NavItem[];
}

const ICON = {
  home: "M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10",
  calendar: "M4 7h16M8 3v4M16 3v4M5 5h14a1 1 0 011 1v13a1 1 0 01-1 1H5a1 1 0 01-1-1V6a1 1 0 011-1z",
  building: "M4 21V5a1 1 0 011-1h9a1 1 0 011 1v16M15 9h4a1 1 0 011 1v11M3 21h18M8 8h3M8 12h3M8 16h3",
  users: "M16 20v-1a4 4 0 00-4-4H7a4 4 0 00-4 4v1M9.5 11a3.5 3.5 0 100-7 3.5 3.5 0 000 7zM21 20v-1a4 4 0 00-3-3.9M16 4.1a3.5 3.5 0 010 6.8",
  map: "M9 4L3 6v14l6-2 6 2 6-2V4l-6 2-6-2zM9 4v14M15 6v14",
  wallet: "M3 7a2 2 0 012-2h13v4M3 7v11a2 2 0 002 2h15a1 1 0 001-1v-9a1 1 0 00-1-1H5a2 2 0 01-2-2zM16 14h2",
  file: "M7 3h7l5 5v12a1 1 0 01-1 1H7a1 1 0 01-1-1V4a1 1 0 011-1zM14 3v5h5M9 13h6M9 17h6",
  star: "M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9L12 3z",
  logout: "M15 17l5-5-5-5M20 12H9M12 21H5a1 1 0 01-1-1V4a1 1 0 011-1h7",
  search: "M11 18a7 7 0 100-14 7 7 0 000 14zM21 21l-5-5",
  menu: "M4 6h16M4 12h16M4 18h16",
  close: "M6 6l12 12M18 6L6 18",
  phone: "M8 3h8a1 1 0 011 1v16a1 1 0 01-1 1H8a1 1 0 01-1-1V4a1 1 0 011-1zM11 18h2",
  chart: "M4 20V10M10 20V4M16 20v-8M22 20H2",
};

const JUDUL_HALAMAN: { prefix: string; title: string }[] = [
  { prefix: "/dashboard", title: "Dashboard" },
  { prefix: "/kegiatan", title: "Kegiatan" },
  { prefix: "/monitoring", title: "Monitoring" },
  { prefix: "/mitra", title: "Cari Mitra" },
  { prefix: "/admin/instansi", title: "Instansi" },
  { prefix: "/admin/users", title: "Petugas" },
  { prefix: "/admin/sub-sls", title: "Sub SLS" },
  { prefix: "/admin/anggaran", title: "Tarif & Anggaran" },
  { prefix: "/admin/template", title: "Template" },
  { prefix: "/admin/indikator", title: "Indikator" },
  { prefix: "/admin/jenis-pertemuan", title: "Jenis Pertemuan" },
  { prefix: "/admin/audit", title: "Log Aktivitas" },
];

function getJudulHalaman(pathname: string): string {
  const found = JUDUL_HALAMAN.find((x) => pathname === x.prefix || pathname.startsWith(x.prefix + "/"));
  return found ? found.title : "Kegiatan Lapangan";
}

const NAV: NavGroup[] = [
  {
    title: "Utama",
    items: [
      { label: "Dashboard", href: "/dashboard", icon: ICON.home },
      { label: "Kegiatan", href: "/kegiatan", icon: ICON.calendar },
      { label: "Monitoring", href: "/monitoring", icon: ICON.chart },
      { label: "Cari Mitra", href: "/mitra", icon: ICON.search, cariMitra: true },
    ],
  },
  {
    title: "Master Data",
    adminOnly: true,
    items: [
      { label: "Instansi", href: "/admin/instansi", icon: ICON.building },
      { label: "Petugas", href: "/admin/users", icon: ICON.users },
      { label: "Sub SLS", href: "/admin/sub-sls", icon: ICON.map },
      { label: "Tarif & Anggaran", href: "/admin/anggaran", icon: ICON.wallet },
      { label: "Template", href: "/admin/template", icon: ICON.file },
      { label: "Indikator", href: "/admin/indikator", icon: ICON.star },
      { label: "Jenis Pertemuan", href: "/admin/jenis-pertemuan", icon: ICON.calendar },
      { label: "Log Aktivitas", href: "/admin/audit", icon: ICON.file },
    ],
  },
];

function Icon({ d, className = "h-5 w-5" }: { d: string; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d={d} />
    </svg>
  );
}

function Menu({ isAdmin, cariMitra, pathname }: { isAdmin: boolean; cariMitra: boolean; pathname: string }) {
  return (
    <nav className="flex-1 space-y-6 overflow-y-auto px-3 py-4">
      {NAV.filter((g) => !g.adminOnly || isAdmin).map((g) => (
        <div key={g.title}>
          <p className="px-3 pb-2 text-[11px] font-semibold uppercase tracking-wider text-gray-400">{g.title}</p>
          <ul className="space-y-0.5">
            {g.items.filter((it) => !it.cariMitra || cariMitra).map((it) => {
              const aktif = pathname === it.href || pathname.startsWith(it.href + "/");
              const base = "flex min-h-11 items-center gap-3 rounded-lg px-3 py-2 text-sm lg:min-h-9";
              if (it.soon) {
                return (
                  <li key={it.href}>
                    <span className={`${base} cursor-not-allowed text-gray-400`} title="Segera hadir">
                      <Icon d={it.icon} />
                      <span className="flex-1">{it.label}</span>
                      <span className="rounded-full bg-gray-100 px-2 py-0.5 text-[10px] font-medium text-gray-500">Segera</span>
                    </span>
                  </li>
                );
              }
              return (
                <li key={it.href}>
                  <Link
                    href={it.href}
                    aria-current={aktif ? "page" : undefined}
                    className={`${base} relative transition-colors ${aktif ? "bg-blue-100 font-semibold text-blue-800" : "text-gray-700 hover:bg-gray-100"}`}
                  >
                    {aktif && <span className="absolute inset-y-1.5 left-0 w-1 rounded-r-full bg-blue-600" aria-hidden="true" />}
                    <Icon d={it.icon} />
                    {it.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

function GantiTampilan({ tujuan, pindah }: { tujuan: ("petugas" | "pengawas")[]; pindah: (t: "petugas" | "pengawas") => void }) {
  const [buka, setBuka] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!buka) return;
    const luar = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setBuka(false);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setBuka(false);
    };
    document.addEventListener("pointerdown", luar);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", luar);
      document.removeEventListener("keydown", esc);
    };
  }, [buka]);

  if (tujuan.length === 0) return null;
  return (
    <div ref={ref} className="relative px-3">
      <button type="button" aria-expanded={buka} onClick={() => setBuka(!buka)} className="ui-btn ui-btn-sekunder w-full">
        <Icon d={ICON.phone} />
        Ganti Tampilan
      </button>
      {buka && (
        <div className="absolute inset-x-3 top-full z-10 mt-1 space-y-1 rounded-xl border border-gray-200 bg-white p-2 shadow-lg">
          {tujuan.map((t) => (
            <button key={t} type="button" onClick={() => pindah(t)} className="ui-btn ui-btn-link w-full">
              {t === "petugas" ? "Tampilan Petugas" : "Tampilan Pengawasan"}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export default function AppShell({
  nama,
  idPegawai,
  isAdmin,
  adaTugasPetugas = false,
  cariMitra = false,
  children,
}: {
  nama: string;
  idPegawai: string;
  isAdmin: boolean;
  cariMitra?: boolean;
  /** P5.1b: tampilkan tombol pindah ke tampilan mobile Petugas (peran ganda). P5.3c: tombol Petugas/Pengawasan juga muncul dari `GET /api/petugas/tampilan`. */
  adaTugasPetugas?: boolean;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [keluar, setKeluar] = useState(false);
  // P5.3c: pilihan tampilan pengguna (petugas / pengawas / lengkap) dari server; menentukan tombol pindah tampilan.
  const [pilihan, setPilihan] = useState<string[]>([]);

  useEffect(() => {
    let batal = false;
    (async () => {
      try {
        const res = await fetch("/api/petugas/tampilan", { cache: "no-store" });
        const j = await res.json().catch(() => null);
        if (!batal && res.ok && Array.isArray(j?.pilihan)) setPilihan(j.pilihan as string[]);
      } catch {
        /* tombol tambahan tidak tampil */
      }
    })();
    return () => {
      batal = true;
    };
  }, []);

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  // Drawer: tutup dengan tombol Escape.
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  async function logout() {
    setKeluar(true);
    hapusSemuaDraf();
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } finally {
      router.replace("/login");
      router.refresh();
    }
  }

  async function keTampilan(t: "petugas" | "pengawas") {
    try {
      await fetch("/api/petugas/tampilan", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ tampilan: t }) });
    } catch {
      /* tetap pindah */
    }
    window.location.assign(t === "pengawas" ? "/pengawas" : "/petugas");
  }

  const tampilPetugas = adaTugasPetugas || pilihan.includes("petugas");
  const tampilPengawas = pilihan.includes("pengawas");
  const tujuan: ("petugas" | "pengawas")[] = [];
  if (tampilPetugas) tujuan.push("petugas");
  if (tampilPengawas) tujuan.push("pengawas");
  const ganti = <GantiTampilan tujuan={tujuan} pindah={(t) => void keTampilan(t)} />;
  const judulHalaman = getJudulHalaman(pathname);

  const inisial = (nama || "?").trim().charAt(0).toUpperCase();

  const profil = (
    <div className="border-t border-gray-200 p-3">
      <div className="flex items-center gap-3 px-2 py-1.5">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-blue-600 text-sm font-semibold text-white">
          {inisial}
        </div>
        <div className="min-w-0">
          <p className="truncate text-sm font-medium text-gray-900">{nama}</p>
          <p className="truncate text-xs text-gray-500">
            {idPegawai} · {isAdmin ? "Admin" : "Pengguna"}
          </p>
        </div>
      </div>
      <div className="mt-2 border-t border-gray-100 pt-2">
        <button
          type="button"
          onClick={logout}
          disabled={keluar}
          className="flex min-h-11 w-full items-center gap-3 rounded-lg lg:min-h-9 px-3 py-2 text-sm text-gray-700 transition-colors hover:bg-gray-100 disabled:opacity-50"
        >
          <Icon d={ICON.logout} />
          {keluar ? "Keluar..." : "Keluar"}
        </button>
      </div>
    </div>
  );

  const brand = (
    <Link href="/dashboard" className="flex items-center gap-2 px-5 py-4">
      <Logo />
      <span className="text-base font-bold tracking-wide text-gray-900">{NAMA_APLIKASI}</span>
    </Link>
  );

  return (
    <div className="ui-main min-h-screen bg-gray-50 text-gray-900">
      <a href="#isi" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-white focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-blue-800 focus:shadow-lg">
        Lewati ke isi
      </a>

      {/* Sidebar desktop */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-gray-200 bg-white lg:flex">
        {brand}
        {ganti}
        <Menu isAdmin={isAdmin} cariMitra={cariMitra} pathname={pathname} />
        {profil}
      </aside>

      {/* Top bar mobile */}
      <header className="sticky top-0 z-20 flex items-center justify-between gap-2 border-b border-gray-200 bg-white px-3 py-1.5 lg:hidden">
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Buka menu"
          aria-expanded={open}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-gray-700 transition-colors hover:bg-gray-100"
        >
          <Icon d={ICON.menu} className="h-5 w-5" />
        </button>
        <span className="min-w-0 flex-1 truncate text-center text-sm font-semibold text-gray-900">{judulHalaman}</span>
        <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-blue-600 text-xs font-semibold text-white">{inisial}</div>
      </header>

      {/* Drawer mobile */}
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <div className="absolute inset-0 bg-black/40" onClick={() => setOpen(false)} aria-hidden="true" />
          <aside className="absolute inset-y-0 left-0 flex w-72 max-w-[85%] flex-col bg-white shadow-xl">
            <div className="flex items-center justify-between pr-3">
              {brand}
              <button
                type="button"
                autoFocus
                onClick={() => setOpen(false)}
                aria-label="Tutup menu"
                className="flex h-11 w-11 items-center justify-center rounded-lg text-gray-600 transition-colors hover:bg-gray-100"
              >
                <Icon d={ICON.close} />
              </button>
            </div>
            {ganti}
            <Menu isAdmin={isAdmin} cariMitra={cariMitra} pathname={pathname} />
            {profil}
          </aside>
        </div>
      )}

      <div id="isi" tabIndex={-1} className="min-w-0 lg:pl-64">{children}</div>
      <UmpanBalikHost />
    </div>
  );
}
