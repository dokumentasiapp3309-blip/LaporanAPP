"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { ambil } from "@/lib/persediaan/klien";
import Logo, { NAMA_APLIKASI } from "@/components/Logo";
import { useTautan } from "@/components/useTautan";

type Menu = { href: string; nama: string };

const ANTREAN = { href: "/persediaan/antrean", nama: "Antrean" };
const KERJA: Menu[] = [
  ANTREAN,
  { href: "/persediaan/stok", nama: "Stok" },
  { href: "/persediaan/opname", nama: "Opname" },
  { href: "/persediaan/laporan", nama: "Laporan" },
];
const SAYA: Menu[] = [{ href: "/persediaan", nama: "Barang" }, { href: "/persediaan/riwayat", nama: "Riwayat" }];
const ATUR = { href: "/persediaan/pengaturan", nama: "Pengaturan" };
const PANDU = "/awal?pandu=1";
const FOKUS = "focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600";

const aktif = (path: string, href: string) => (href === "/persediaan" ? path === href : path === href || path.startsWith(href + "/"));

/** Jumlah pengajuan menunggu. Segar saat pindah halaman, tab difokuskan, atau event "antrean-berubah". */
function useMenunggu(pengelola: boolean, path: string) {
  const [jumlah, setJumlah] = useState(0);
  useEffect(() => {
    if (!pengelola) return;
    let lepas = false;
    const muat = () =>
      ambil<{ jumlah: number }>("/api/persediaan/serah?hitung=1")
        .then((j) => { if (!lepas) setJumlah(j.jumlah); })
        .catch(() => {}); // lencana tidak penting: biarkan angka lama
    void muat();
    window.addEventListener("focus", muat);
    window.addEventListener("antrean-berubah", muat);
    return () => {
      lepas = true;
      window.removeEventListener("focus", muat);
      window.removeEventListener("antrean-berubah", muat);
    };
  }, [pengelola, path]);
  return jumlah;
}

function Lencana({ jumlah }: { jumlah: number }) {
  if (!jumlah) return null;
  return (
    <span className="min-w-5 rounded-full bg-amber-100 px-1.5 text-center text-xs font-semibold text-amber-900">
      {jumlah}<span className="sr-only"> menunggu</span>
    </span>
  );
}

/** Sidebar (1024px ke atas) dan bar bawah. */
export default function Navigasi({ pengelola }: { pengelola: boolean }) {
  const path = usePathname();
  const menunggu = useMenunggu(pengelola, path);
  // Panel "Lainnya" terbuka hanya untuk halaman tempat ia dibuka, jadi tertutup sendiri saat pindah.
  const [bukaDi, setBukaDi] = useState("");
  const buka = bukaDi === path;
  const [aplikasiDi, setAplikasiDi] = useState("");
  const aplikasi = aplikasiDi === path;
  const tautan = useTautan(true); // Persediaan sudah khusus ASN
  const lain = [...SAYA, ATUR];
  const bar = pengelola ? KERJA : SAYA;

  useEffect(() => {
    if (!buka && !aplikasi) return;
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { setBukaDi(""); setAplikasiDi(""); } };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [buka, aplikasi]);

  const baris = (m: Menu) => {
    const a = aktif(path, m.href);
    return (
      <li key={m.href}>
        <Link href={m.href} aria-current={a ? "page" : undefined} onClick={() => setBukaDi("")}
          className={`flex min-h-11 items-center justify-between gap-2 rounded-lg px-3 text-sm ${FOKUS} ${a ? "bg-teal-50 font-semibold text-teal-800" : "text-slate-700 hover:bg-slate-100"}`}>
          {m.nama}
          {m.href === ANTREAN.href && <Lencana jumlah={menunggu} />}
        </Link>
      </li>
    );
  };
  const tombolBar = (a: boolean) =>
    `flex h-14 w-full flex-col items-center justify-center gap-0.5 border-t-[3px] text-xs ${FOKUS} ${a ? "border-teal-700 font-semibold text-teal-800" : "border-transparent text-slate-600"}`;

  return (
    <>
      <nav aria-label="Menu persediaan" className="sticky top-14 hidden h-[calc(100dvh-3.5rem)] w-56 shrink-0 overflow-y-auto border-r border-slate-200 bg-white p-3 lg:block print:hidden">
        {pengelola && (
          <>
            <p className="px-3 pb-1 text-xs font-semibold text-slate-500">Kerja</p>
            <ul>{KERJA.map(baris)}</ul>
            <p className="px-3 pb-1 pt-4 text-xs font-semibold text-slate-500">Permintaan saya</p>
          </>
        )}
        <ul>{SAYA.map(baris)}</ul>
        {pengelola && <ul className="mt-4 border-t border-slate-200 pt-2">{baris(ATUR)}</ul>}
        <p className="mt-4 border-t border-slate-200 px-3 pb-1 pt-4 text-xs font-semibold text-slate-500">Aplikasi lain</p>
        <ul>
          <li><a href={PANDU} className={`flex min-h-11 items-center gap-2 rounded-lg px-3 text-sm text-slate-700 hover:bg-slate-100 ${FOKUS}`}><Logo className="h-5 w-5" />{NAMA_APLIKASI}</a></li>
          {tautan.map((t) => (
            <li key={t.tautan_id}><a href={t.url} target="_blank" rel="noopener noreferrer" title={t.keterangan ?? undefined} className={`flex min-h-11 items-center rounded-lg px-3 text-sm text-slate-700 hover:bg-slate-100 ${FOKUS}`}>{t.nama} ↗</a></li>
          ))}
        </ul>
      </nav>

      <nav aria-label="Menu persediaan" className="fixed inset-x-0 bottom-0 z-20 border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] lg:hidden print:hidden">
        {buka && (
          <>
            <button type="button" aria-label="Tutup menu lainnya" onClick={() => setBukaDi("")} className="fixed inset-x-0 top-0 bottom-[var(--bar-bawah)] bg-slate-900/30" />
            <ul id="menu-lainnya" className="absolute inset-x-0 bottom-full rounded-t-2xl border-t border-slate-200 bg-white p-3">{lain.map(baris)}</ul>
          </>
        )}
        {aplikasi && (
          <>
            <button type="button" aria-label="Tutup daftar aplikasi" onClick={() => setAplikasiDi("")} className="fixed inset-x-0 top-0 bottom-[var(--bar-bawah)] bg-slate-900/30" />
            <div id="menu-aplikasi" className="absolute inset-x-0 bottom-full max-h-[70vh] overflow-y-auto rounded-t-2xl border-t border-slate-200 bg-white p-3">
              <p className="pb-2 text-sm font-semibold text-slate-900">Aplikasi lain</p>
              <ul className="grid grid-cols-3 gap-2">
                <li>
                  <a href={PANDU} className={`flex flex-col items-center gap-1.5 rounded-xl p-2 text-xs font-medium text-slate-800 ${FOKUS}`}>
                    <Logo className="h-12 w-12" />{NAMA_APLIKASI}
                  </a>
                </li>
                {tautan.map((t) => (
                  <li key={t.tautan_id} className="min-w-0">
                    <a href={t.url} target="_blank" rel="noopener noreferrer" onClick={() => setAplikasiDi("")} className={`flex flex-col items-center gap-1.5 rounded-xl p-2 text-center text-xs font-medium text-slate-800 ${FOKUS}`}>
                      <span aria-hidden="true" className="flex h-12 w-12 items-center justify-center rounded-2xl bg-teal-50 text-lg font-semibold text-teal-800">{t.nama.charAt(0).toUpperCase()}</span>
                      <span className="line-clamp-2 break-words">{t.nama}</span>
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          </>
        )}
        <ul className="flex">
          {bar.map((m) => {
            const a = aktif(path, m.href);
            return (
              <li key={m.href} className="min-w-0 flex-1">
                <Link href={m.href} aria-current={a ? "page" : undefined} onClick={() => { setBukaDi(""); setAplikasiDi(""); }} className={tombolBar(a)}>
                  <span className="flex items-center gap-1">{m.nama}{m.href === ANTREAN.href && <Lencana jumlah={menunggu} />}</span>
                </Link>
              </li>
            );
          })}
          {pengelola && (
            <li className="min-w-0 flex-1">
              <button type="button" aria-expanded={buka} aria-controls="menu-lainnya" onClick={() => { setAplikasiDi(""); setBukaDi(buka ? "" : path); }} className={tombolBar(buka || lain.some((m) => aktif(path, m.href)))}>
                Lainnya
              </button>
            </li>
          )}
          <li className="min-w-0 flex-1">
            <button type="button" aria-expanded={aplikasi} aria-controls="menu-aplikasi" onClick={() => { setBukaDi(""); setAplikasiDi(aplikasi ? "" : path); }} className={tombolBar(aplikasi)}>
              Aplikasi
            </button>
          </li>
        </ul>
      </nav>
    </>
  );
}
