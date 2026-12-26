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

export function usePulsa() {
  const pathname = usePathname();
  const [data, setData] = useState<{ items: ItemPulsa[]; perlu: number } | null>(null);
  const [galat, setGalat] = useState(false);

  useEffect(() => {
    const muat = () =>
      fetch("/api/petugas/pulsa", { cache: "no-store" })
        .then(async (r) => {
          if (!r.ok) throw new Error();
          setData(await r.json());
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
