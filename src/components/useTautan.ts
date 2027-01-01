"use client";

import { useEffect, useState } from "react";

export type Tautan = { tautan_id: string; nama: string; url: string; keterangan: string | null };
export const TAUTAN_BERUBAH = "tautan-berubah";

/** Daftar tautan aplikasi lain. Gagal dimuat = kosong, menu lain tidak terganggu. */
export function useTautan(aktif: boolean) {
  const [items, setItems] = useState<Tautan[]>([]);
  useEffect(() => {
    if (!aktif) return;
    const muat = () =>
      fetch("/api/tautan-aplikasi")
        .then((r) => (r.ok ? r.json() : null))
        .then((j) => j && setItems(j.items))
        .catch(() => {});
    muat();
    window.addEventListener(TAUTAN_BERUBAH, muat);
    return () => window.removeEventListener(TAUTAN_BERUBAH, muat);
  }, [aktif]);
  return items;
}
