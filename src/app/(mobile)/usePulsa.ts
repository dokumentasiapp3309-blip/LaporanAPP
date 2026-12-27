"use client";
/** PL.5 — Ringkasan pulsa milik sendiri; dimuat ulang saat pindah halaman atau sesudah unggah. */
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

export interface ItemPulsa {
  kegiatan_id: string;
  nama_kegiatan: string;
  termin: string;
  sudah: boolean;
}
export const PERISTIWA_PULSA = "pulsa-berubah";

// Pemakai yang berjalan bersamaan berbagi satu permintaan.
let berjalan: Promise<{ items: ItemPulsa[]; perlu: number }> | null = null;
// Didaftarkan lebih dulu daripada pendengar di hook, sehingga data lama tidak dipakai ulang.
if (typeof window !== "undefined") window.addEventListener(PERISTIWA_PULSA, () => (berjalan = null));

function ambil() {
  if (berjalan) return berjalan;
  const p = fetch("/api/petugas/pulsa", { cache: "no-store" })
    .then(async (r) => {
      if (!r.ok) throw new Error();
      return (await r.json()) as { items: ItemPulsa[]; perlu: number };
    })
    .finally(() => {
      if (berjalan === p) berjalan = null;
    });
  berjalan = p;
  return p;
}

export function usePulsa() {
  const pathname = usePathname();
  const [data, setData] = useState<{ items: ItemPulsa[]; perlu: number } | null>(null);
  const [galat, setGalat] = useState(false);

  useEffect(() => {
    const muat = () =>
      ambil()
        .then((x) => {
          setData(x);
          setGalat(false);
        })
        .catch(() => setGalat(true));
    void muat();
    const terlihat = () => {
      if (!document.hidden) void muat();
    };
    window.addEventListener(PERISTIWA_PULSA, muat);
    document.addEventListener("visibilitychange", terlihat);
    return () => {
      window.removeEventListener(PERISTIWA_PULSA, muat);
      document.removeEventListener("visibilitychange", terlihat);
    };
  }, [pathname]);

  return { items: data?.items ?? [], perlu: data?.perlu ?? 0, siap: !!data, galat };
}
