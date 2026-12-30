"use client";
/** Laporan milik petugas yang diminta revisi (angka merah). Dimuat saat pindah halaman, aplikasi dibuka lagi, atau laporan berubah. */
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { PERISTIWA_RINGKASAN } from "./usePerluAlih";

export interface ItemRevisi {
  kegiatan_id: string;
  nama_kegiatan: string;
  revisi: number;
}

// Menu dan beranda memakai satu permintaan yang sama bila berjalan bersamaan.
let berjalan: Promise<ItemRevisi[]> | null = null;

// Sekali di tingkat modul: bila tiap pemakai mereset sendiri, permintaannya jadi ganda.
if (typeof window !== "undefined") window.addEventListener(PERISTIWA_RINGKASAN, () => (berjalan = null));

function ambil(): Promise<ItemRevisi[]> {
  if (berjalan) return berjalan;
  const p = fetch("/api/petugas/ringkasan", { cache: "no-store" })
    .then(async (r) => {
      if (!r.ok) throw new Error();
      return ((await r.json()) as { items: ItemRevisi[] }).items;
    })
    .finally(() => {
      if (berjalan === p) berjalan = null;
    });
  berjalan = p;
  return p;
}

export function useRevisiSaya(aktif = true) {
  const pathname = usePathname();
  const [items, setItems] = useState<ItemRevisi[]>([]);
  const [galat, setGalat] = useState(false);
  const [siap, setSiap] = useState(false);

  useEffect(() => {
    if (!aktif) return;
    let batal = false;
    const muat = () =>
      ambil()
        .then((x) => {
          if (batal) return;
          setItems(x);
          setSiap(true);
          setGalat(false);
        })
        .catch(() => {
          if (!batal) setGalat(true);
        });
    const terlihat = () => {
      if (!document.hidden) void muat();
    };
    void muat();
    window.addEventListener(PERISTIWA_RINGKASAN, muat);
    document.addEventListener("visibilitychange", terlihat);
    return () => {
      batal = true;
      window.removeEventListener(PERISTIWA_RINGKASAN, muat);
      document.removeEventListener("visibilitychange", terlihat);
    };
  }, [aktif, pathname]);

  return { items, total: items.reduce((a, k) => a + k.revisi, 0), siap, galat };
}
