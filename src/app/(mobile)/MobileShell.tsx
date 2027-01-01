"use client";

import Logo, { NAMA_APLIKASI } from "@/components/Logo";
import Link from "next/link";
import { hapusSemuaDraf } from "@/lib/draf";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { usePulsa } from "./usePulsa";
import { useRevisiSaya } from "./useRevisiSaya";
import { bersihkanRingkasan, useRingkasanPengawas } from "./usePerluAlih";
import { toast, UmpanBalikHost } from "@/components/umpan-balik";
import { useKunciFokus } from "@/components/kunciFokus";
import { useTautan } from "@/components/useTautan";

/**
 * P5.1b/P5.3c — Kerangka tampilan mobile.
 * UI.7: di layar besar (lg) menu bawah menjadi navigasi samping, isi melebar, dan lembar Akun jadi panel; HP tidak berubah.
 * Mode ditentukan dari alamat: /pengawas -> menu Monitoring · Laporan · Penilaian (Laporan = /pengawas/laporan, P6.5b; Penilaian = /pengawas/penilaian, P7.1) · Akun;
 * /petugas -> Kegiatan · Laporan (/petugas/laporan, P6.1) · Akun. /tampilan (pemilih) tanpa menu bawah.
 * Akun = lembar bawah: identitas, pindah tampilan (hanya bila `pilihan` > 1, Aturan 19c) dan Logout.
 */
export type TampilanMobile = "petugas" | "pengawas" | "lengkap";

const ICON = {
  grid: "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z",
  luar: "M14 5h5v5M19 5l-8 8M19 14v5H5V5h5",
  list: "M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01",
  file: "M7 3h7l5 5v12a1 1 0 01-1 1H7a1 1 0 01-1-1V4a1 1 0 011-1zM14 3v5h5M9 13h6M9 17h6",
  user: "M20 21v-1a5 5 0 00-5-5H9a5 5 0 00-5 5v1M12 11a4 4 0 100-8 4 4 0 000 8z",
  logout: "M15 17l5-5-5-5M20 12H9M12 21H5a1 1 0 01-1-1V4a1 1 0 011-1h7",
  desktop: "M4 5h16a1 1 0 011 1v10a1 1 0 01-1 1H4a1 1 0 01-1-1V6a1 1 0 011-1zM8 21h8M12 17v4",
  chart: "M4 20V10M10 20V4M16 20v-8M22 20H2",
  star: "M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9L12 3z",
  swap: "M7 7h13M16 3l4 4-4 4M17 17H4M8 13l-4 4 4 4",
  close: "M6 6l12 12M18 6L6 18",
  idCard: "M4 5h16a1 1 0 011 1v12a1 1 0 01-1 1H4a1 1 0 01-1-1V6a1 1 0 011-1zM8.5 12a2 2 0 100-4 2 2 0 000 4zM5.5 16c.4-1.5 1.6-2.3 3-2.3s2.6.8 3 2.3M14 10h4M14 14h4",
  pulsa: "M8 2h8a1 1 0 011 1v18a1 1 0 01-1 1H8a1 1 0 01-1-1V3a1 1 0 011-1zM11 18h2",
};

const NAMA_TAMPILAN: Record<TampilanMobile, string> = {
  petugas: "Pencacah",
  pengawas: "Pengawasan",
  lengkap: "Dashboard lengkap",
};
const ALAMAT_TAMPILAN: Record<TampilanMobile, string> = {
  petugas: "/petugas",
  pengawas: "/pengawas",
  lengkap: "/dashboard",
};

function Icon({ d, className = "h-5 w-5" }: { d: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

/** Tombol "Aplikasi" di header, hanya untuk halaman pemilih tampilan (tanpa menu bawah). */
function MenuAplikasi() {
  const [buka, setBuka] = useState(false);
  const tautan = useTautan(true);
  const baris = "flex min-h-11 flex-col justify-center rounded-lg px-3 py-2 text-sm font-medium text-slate-800 active:bg-slate-100";
  useEffect(() => {
    if (!buka) return;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setBuka(false);
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [buka]);

  return (
    <div className="relative">
      <button type="button" aria-expanded={buka} onClick={() => setBuka(!buka)} className="-my-2 inline-flex min-h-11 items-center rounded-lg border border-slate-300 px-3 text-sm font-medium text-slate-800 active:bg-slate-100">
        Aplikasi
      </button>
      {buka && (
        <>
          <div aria-hidden="true" className="fixed inset-0 z-30" onClick={() => setBuka(false)} />
          <div className="absolute right-0 top-full z-40 mt-3 max-h-[70vh] w-64 overflow-y-auto rounded-xl border border-slate-200 bg-white p-2 shadow-lg">
            <Link href="/persediaan" onClick={() => setBuka(false)} className={baris}>Persediaan</Link>
            {tautan.map((t) => (
              <a key={t.tautan_id} href={t.url} target="_blank" rel="noopener noreferrer" onClick={() => setBuka(false)} className={baris}>
                <span>{t.nama} ↗</span>
                {t.keterangan && <span className="text-xs font-normal text-slate-500">{t.keterangan}</span>}
              </a>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function Spinner({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={`animate-spin ${className}`} aria-hidden="true">
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="2.5" className="opacity-25" />
      <path d="M21 12a9 9 0 00-9-9" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" className="opacity-90" />
    </svg>
  );
}

export default function MobileShell({
  nama,
  idPegawai,
  pilihan,
  mitra,
  children,
}: {
  nama: string;
  idPegawai: string;
  pilihan: TampilanMobile[];
  mitra: boolean;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const [akun, setAkun] = useState(false);
  const [aplikasi, setAplikasi] = useState(false);
  const lembarAplikasi = useKunciFokus(aplikasi);
  const tautan = useTautan(!mitra);
  const daftarAplikasi = [{ tautan_id: "persediaan", nama: "Persediaan", url: "/persediaan", keterangan: null }, ...tautan];
  const lembar = useKunciFokus(akun);
  const pulsa = usePulsa();
  const adaPulsa = pulsa.items.length > 0;
  const aktifPulsa = pathname === "/petugas/pulsa";
  const [proses, setProses] = useState<null | "keluar" | TampilanMobile>(null);
  const inisial = (nama || "?").trim().charAt(0).toUpperCase();

  // Halaman Pulsa dan Profil dipakai bersama; yang bukan pencacah tetap mendapat menu Pengawasan.
  const halamanBersama = pathname === "/petugas/pulsa" || pathname === "/profil";
  const bersamaPengawas = halamanBersama && !pilihan.includes("petugas") && pilihan.includes("pengawas");
  const modePengawas = bersamaPengawas || pathname === "/pengawas" || pathname.startsWith("/pengawas/");
  const modePemilih = pathname === "/tampilan";
  const { items: ringkasan } = useRingkasanPengawas(modePengawas);
  const jumlah = (f: "perlu_alih" | "perlu_nilai") => (ringkasan ?? []).reduce((a, k) => a + k[f], 0);
  const perluAlih = jumlah("perlu_alih");
  const perluNilai = jumlah("perlu_nilai");
  const perluRevisi = (ringkasan ?? []).reduce((a, k) => a + (k.laporan_saya?.revisi ?? 0), 0);
  const modeProfil = pathname === "/profil";
  const revisiSaya = useRevisiSaya(!modePengawas && !modePemilih).total;
  const saatIni: TampilanMobile = modePengawas ? "pengawas" : "petugas";
  const aktifUtama = modePengawas ? modePengawas : pathname === "/petugas" || pathname.startsWith("/petugas/");
  const aktifLaporan = !modePengawas && pathname.startsWith("/petugas/laporan");
  const aktifKegiatan = aktifUtama && !aktifLaporan && !aktifPulsa;
  const aktifVerifikasi = pathname.startsWith("/pengawas/laporan");
  const aktifPenilaian = pathname.startsWith("/pengawas/penilaian");
  const aktifMonitoring = modePengawas && !aktifVerifikasi && !aktifPenilaian && !aktifPulsa && !modeProfil;
  // Di /profil semua tampilan ditawarkan, supaya pengguna bisa kembali ke mana pun.
  const lainnya = modeProfil ? pilihan : pilihan.filter((p) => p !== saatIni);
  // Termasuk saat cookie lama membuka tampilan yang sudah bukan haknya: tombol pindah tetap ada.
  const bolehGanti = lainnya.length > 0;

  // Lembar Akun tidak boleh tersisa terbuka/terkunci: saat halaman disembunyikan (cacheComponents menyimpan state)
  // atau dipulihkan lewat tombol Kembali (bfcache), lapisan itu menutupi layar dan memblokir klik.
  useEffect(() => {
    const reset = () => {
      setAkun(false);
      setAplikasi(false);
      setProses(null);
    };
    window.addEventListener("pageshow", reset);
    return () => {
      window.removeEventListener("pageshow", reset);
      reset();
    };
  }, []);

  useEffect(() => {
    if (!akun) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && proses === null) setAkun(false);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [akun, proses]);

  useEffect(() => {
    if (!aplikasi) return;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setAplikasi(false);
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [aplikasi]);

  async function logout() {
    setProses("keluar");
    try {
      const res = await fetch("/api/auth/logout", { method: "POST" });
      if (!res.ok) throw new Error();
    } catch {
      setProses(null);
      toast("Gagal keluar, Anda masih login. Periksa koneksi lalu coba lagi.", { gagal: true });
      return;
    }
    bersihkanRingkasan();
    hapusSemuaDraf();
    // Muat penuh agar data akun ini tidak tersisa di memori.
    window.location.replace("/login");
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

  const tab =
    "group flex min-w-0 flex-1 flex-col items-center justify-center min-h-14 gap-0.5 py-1.5 text-xs font-medium transition-colors active:opacity-80 lg:min-h-11 lg:flex-none lg:flex-row lg:justify-start lg:gap-2 lg:rounded-xl lg:px-2 lg:text-sm";
  const tabAktif = "text-blue-700 lg:bg-blue-100 lg:font-semibold lg:text-blue-800";
  const tabBiasa = "text-slate-500 hover:text-slate-700 lg:hover:bg-slate-100";
  const pillAktif = "flex items-center justify-center rounded-full bg-blue-100 px-3 py-1 transition-colors sm:px-4 lg:bg-transparent lg:px-1.5";
  const pillBiasa = "flex items-center justify-center rounded-full px-3 py-1 transition-colors group-hover:bg-slate-100 sm:px-4 lg:group-hover:bg-transparent lg:px-1.5";
  const badgeSamping = "ml-auto hidden rounded-full bg-red-600 px-2 py-0.5 text-xs font-bold text-white lg:inline";
  const badgeNav = "absolute -top-1 right-0 min-w-[1.25rem] rounded-full bg-red-600 px-1 text-center text-xs font-bold leading-4 text-white";

  return (
    <div className="ui-mobile min-h-screen bg-slate-50 text-slate-900">
      <header className={`sticky top-0 z-20 flex items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-2.5 ${modePemilih ? "" : "lg:pl-64"}`}>
        <span className="flex min-w-0 items-center gap-2">
          <Logo className="h-7 w-7" />
          <span className="truncate text-sm font-semibold text-slate-900">
            {modePemilih ? "Pilih Tampilan" : modeProfil ? "Profil Saya" : modePengawas ? "Pengawasan Lapangan" : NAMA_APLIKASI}
          </span>
        </span>
        <div className="flex shrink-0 items-center gap-2">
          {!mitra && modePemilih && <MenuAplikasi />}
          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-blue-600 text-xs font-semibold text-white">
            {inisial}
          </span>
        </div>
      </header>

      <div className={modePemilih ? "" : "lg:pl-56"}>
        <main className={`mx-auto w-full max-w-xl px-4 pt-3 ${modePemilih ? "pb-8" : "pb-[calc(6rem+env(safe-area-inset-bottom))] lg:max-w-[100rem] lg:px-8 lg:pb-10 lg:pt-5"}`}>{children}</main>
      </div>

      {!modePemilih && (
        <nav className="fixed inset-x-0 bottom-0 z-30 overflow-x-hidden border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] lg:right-auto lg:top-[49px] lg:w-56 lg:overflow-y-auto lg:border-r lg:border-t-0" aria-label="Menu utama">
          <div className="mx-auto flex max-w-xl lg:flex-col lg:gap-1 lg:p-3">
            {modePengawas ? (
              <>
                <Link href="/pengawas" aria-current={aktifMonitoring ? "page" : undefined} className={`${tab} ${aktifMonitoring ? tabAktif : tabBiasa}`}>
                  <span className={`relative ${aktifMonitoring ? pillAktif : pillBiasa}`}>
                    <Icon d={ICON.chart} className="h-5 w-5" />
                    {perluAlih > 0 && <span className={`${badgeNav} lg:hidden`}>{perluAlih}</span>}
                  </span>
                  <span className="truncate">Monitoring{perluAlih > 0 && <span className="sr-only">, {perluAlih} sampel perlu dialihkan</span>}</span>
                {perluAlih > 0 && <span aria-hidden="true" className={badgeSamping}>{perluAlih}</span>}
                </Link>
                <Link href="/pengawas/laporan" aria-current={aktifVerifikasi ? "page" : undefined} className={`${tab} ${aktifVerifikasi ? tabAktif : tabBiasa}`}>
                  <span className={`relative ${aktifVerifikasi ? pillAktif : pillBiasa}`}>
                    <Icon d={ICON.file} className="h-5 w-5" />
                    {perluRevisi > 0 && <span className={`${badgeNav} lg:hidden`}>{perluRevisi}</span>}
                  </span>
                  <span className="truncate">Laporan{perluRevisi > 0 && <span className="sr-only">, {perluRevisi} perlu direvisi</span>}</span>
                {perluRevisi > 0 && <span aria-hidden="true" className={badgeSamping}>{perluRevisi}</span>}
                </Link>
                <Link href="/pengawas/penilaian" aria-current={aktifPenilaian ? "page" : undefined} className={`${tab} ${aktifPenilaian ? tabAktif : tabBiasa}`}>
                  <span className={`relative ${aktifPenilaian ? pillAktif : pillBiasa}`}>
                    <Icon d={ICON.star} className="h-5 w-5" />
                    {perluNilai > 0 && <span className={`${badgeNav} lg:hidden`}>{perluNilai}</span>}
                  </span>
                  <span className="truncate">Penilaian{perluNilai > 0 && <span className="sr-only">, {perluNilai} belum dinilai</span>}</span>
                {perluNilai > 0 && <span aria-hidden="true" className={badgeSamping}>{perluNilai}</span>}
                </Link>
              </>
            ) : (
              <>
                <Link href="/petugas" aria-current={aktifKegiatan ? "page" : undefined} className={`${tab} ${aktifKegiatan ? tabAktif : tabBiasa}`}>
                  <span className={aktifKegiatan ? pillAktif : pillBiasa}>
                    <Icon d={ICON.list} className="h-5 w-5" />
                  </span>
                  <span className="truncate">Kegiatan</span>
                </Link>
                <Link href="/petugas/laporan" aria-current={aktifLaporan ? "page" : undefined} className={`${tab} ${aktifLaporan ? tabAktif : tabBiasa}`}>
                  <span className={`relative ${aktifLaporan ? pillAktif : pillBiasa}`}>
                    <Icon d={ICON.file} className="h-5 w-5" />
                    {revisiSaya > 0 && <span className={`${badgeNav} lg:hidden`}>{revisiSaya}</span>}
                  </span>
                  <span className="truncate">Laporan{revisiSaya > 0 && <span className="sr-only">, {revisiSaya} perlu direvisi</span>}</span>
                {revisiSaya > 0 && <span aria-hidden="true" className={badgeSamping}>{revisiSaya}</span>}
                </Link>
              </>
            )}
            {adaPulsa && (
              <Link href="/petugas/pulsa" aria-current={aktifPulsa ? "page" : undefined} className={`${tab} ${aktifPulsa ? tabAktif : tabBiasa}`}>
                <span className={`relative ${aktifPulsa ? pillAktif : pillBiasa}`}>
                  <Icon d={ICON.pulsa} />
                  {pulsa.perlu > 0 && <span className={`${badgeNav} lg:hidden`}>{pulsa.perlu}</span>}
                </span>
                <span className="truncate">Pulsa</span>
                {pulsa.perlu > 0 && <span className={badgeSamping}>{pulsa.perlu}</span>}
              </Link>
            )}
            {!mitra && (
              <button type="button" aria-expanded={aplikasi} onClick={() => setAplikasi(true)} className={`${tab} ${aplikasi ? tabAktif : tabBiasa} lg:hidden`}>
                <span className={aplikasi ? pillAktif : pillBiasa}>
                  <Icon d={ICON.grid} />
                </span>
                <span className="truncate">Aplikasi</span>
              </button>
            )}
            <button type="button" onClick={() => setAkun(true)} className={`${tab} ${akun ? tabAktif : tabBiasa}`}>
              <span className={akun ? pillAktif : pillBiasa}>
                <Icon d={ICON.user} className="h-5 w-5" />
              </span>
              <span className="truncate">Akun</span>
            </button>
          </div>
          {!mitra && (
            <div className="hidden border-t border-slate-200 p-3 lg:block">
              <p className="px-2 pb-2 text-xs font-semibold text-slate-500">Aplikasi lain</p>
              {daftarAplikasi.map((a) => {
                const luar = a.url.startsWith("https://");
                return (
                  <a key={a.tautan_id} href={a.url} title={a.keterangan ?? undefined} {...(luar && { target: "_blank", rel: "noopener noreferrer" })} className="flex min-h-11 items-center gap-2 rounded-xl px-2 text-sm font-medium text-slate-600 hover:bg-slate-100">
                    <Icon d={luar ? ICON.luar : ICON.grid} />
                    <span className="truncate">{a.nama}</span>
                  </a>
                );
              })}
            </div>
          )}
        </nav>
      )}

      {aplikasi && (
        <div ref={lembarAplikasi} className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-black/40" onClick={() => setAplikasi(false)} aria-hidden="true" />
          <div role="dialog" aria-modal="true" aria-label="Aplikasi lain" className="absolute inset-x-0 bottom-0 mx-auto max-h-[75vh] max-w-xl overflow-y-auto rounded-t-2xl bg-white px-4 pt-2 pb-[calc(1rem+env(safe-area-inset-bottom))] shadow-xl">
            <div className="flex items-center justify-between pb-2">
              <p className="text-sm font-semibold text-slate-900">Aplikasi lain</p>
              <button type="button" onClick={() => setAplikasi(false)} aria-label="Tutup" className="flex h-11 w-11 items-center justify-center rounded-full text-slate-600 hover:bg-slate-100">
                <Icon d={ICON.close} className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {daftarAplikasi.map((a) => {
                const luar = a.url.startsWith("https://");
                return (
                  <a key={a.tautan_id} href={a.url} onClick={() => setAplikasi(false)} {...(luar && { target: "_blank", rel: "noopener noreferrer" })} className="flex min-w-0 flex-col items-center gap-1.5 rounded-xl p-2 text-center text-xs font-medium text-slate-800 active:bg-slate-100">
                    <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-100 text-lg font-semibold text-blue-800" aria-hidden="true">{a.nama.charAt(0).toUpperCase()}</span>
                    <span className="line-clamp-2 break-words">{a.nama}</span>
                  </a>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {akun && (
        <div ref={lembar} className="fixed inset-0 z-40">
          <div
            className="absolute inset-0 bg-black/40 transition-opacity"
            onClick={() => proses === null && setAkun(false)}
            aria-hidden="true"
          />
          <div
            className="absolute inset-x-0 bottom-0 mx-auto max-w-xl rounded-t-2xl bg-white px-4 pt-2 pb-[calc(0.75rem+env(safe-area-inset-bottom))] shadow-xl lg:bottom-4 lg:left-4 lg:right-auto lg:mx-0 lg:w-80 lg:rounded-2xl"
            role="dialog"
            aria-modal="true"
            aria-label="Akun"
          >
            <div className="mx-auto mb-2 h-1 w-10 rounded-full bg-slate-200 lg:invisible" aria-hidden="true" />
            <div className="flex items-center justify-between gap-3 pb-3">
              <div className="flex min-w-0 items-center gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-blue-600 text-sm font-semibold text-white">
                  {inisial}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-slate-900">{nama}</p>
                  <p className="truncate text-xs text-slate-500">{idPegawai}</p>
                </div>
              </div>
              <button
                type="button"
                disabled={proses !== null}
                onClick={() => setAkun(false)}
                aria-label="Tutup"
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-800 disabled:opacity-40"
              >
                <Icon d={ICON.close} className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-1.5 border-t border-slate-100 pt-2.5">
              {bolehGanti && (
                <div className="space-y-1.5 pb-1">
                  <p className="flex items-center gap-1.5 px-1 text-xs font-medium uppercase tracking-wide text-slate-500">
                    <Icon d={ICON.swap} className="h-3.5 w-3.5" />
                    Ganti Tampilan
                  </p>
                  {lainnya.map((t) => (
                    <button
                      key={t}
                      type="button"
                      disabled={proses !== null}
                      aria-busy={proses === t}
                      onClick={() => void pindah(t)}
                      className="flex min-h-11 w-full items-center gap-3 rounded-xl border border-slate-200 px-3.5 text-sm font-medium text-slate-800 transition-colors hover:bg-slate-50 active:bg-slate-100 disabled:opacity-60"
                    >
                      {proses === t ? (
                        <Spinner className="h-5 w-5 text-blue-600" />
                      ) : (
                        <Icon d={t === "lengkap" ? ICON.desktop : t === "pengawas" ? ICON.chart : ICON.list} className="h-5 w-5 text-slate-600" />
                      )}
                      <span>{proses === t ? "Membuka…" : NAMA_TAMPILAN[t]}</span>
                    </button>
                  ))}
                </div>
              )}
              {mitra && (
                <Link
                  href="/profil"
                  onClick={() => setAkun(false)}
                  aria-current={modeProfil ? "page" : undefined}
                  className={`flex min-h-11 w-full items-center gap-3 rounded-xl border border-slate-200 px-3.5 text-sm font-medium text-slate-800 transition-colors hover:bg-slate-50 active:bg-slate-100 ${proses !== null ? "pointer-events-none opacity-60" : ""}`}
                >
                  <Icon d={ICON.idCard} className="h-5 w-5 text-slate-600" />
                  <span>Lihat Profil</span>
                </Link>
              )}
              <button
                type="button"
                disabled={proses !== null}
                aria-busy={proses === "keluar"}
                onClick={() => void logout()}
                className="flex min-h-11 w-full items-center gap-3 rounded-xl border border-red-200 px-3.5 text-sm font-medium text-red-700 transition-colors hover:bg-red-50 active:bg-red-100 disabled:opacity-60"
              >
                {proses === "keluar" ? (
                  <Spinner className="h-5 w-5 text-red-600" />
                ) : (
                  <Icon d={ICON.logout} className="h-5 w-5" />
                )}
                <span>{proses === "keluar" ? "Keluar…" : "Keluar"}</span>
              </button>
            </div>
          </div>
        </div>
      )}
      <UmpanBalikHost />
    </div>
  );
}
