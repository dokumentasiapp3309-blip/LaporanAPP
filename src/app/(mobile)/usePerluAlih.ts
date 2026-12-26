"use client";
/**
 * Ringkasan Pengawas (angka merah menu + daftar bertingkat). Disimpan sebentar di memori agar hemat egress:
 * diambil ulang bila sudah lewat 1 menit atau sesudah ada perubahan (nilai, laporan, pengalihan).
 */
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import type { RingkasanKegiatan } from "@/lib/ringkasan-pengawas";

export const PERISTIWA_ALIH = "pengalihan-berubah";
export const PERISTIWA_RINGKASAN = "ringkasan-berubah";
const UMUR_MS = 60_000;

let simpanan: { items: RingkasanKegiatan[]; waktu: number } | null = null;
let berjalan: Promise<RingkasanKegiatan[]> | null = null;
let versi = 0;
const pendengar = new Set<() => void>();

/** Dipanggil juga saat keluar, agar akun berikutnya tidak melihat angka akun sebelumnya. */
export function bersihkanRingkasan() {
  versi++;
  simpanan = null;
  berjalan = null;
}

if (typeof window !== "undefined") {
  const basi = () => {
    bersihkanRingkasan();
    pendengar.forEach((f) => f());
  };
  window.addEventListener(PERISTIWA_ALIH, basi);
  window.addEventListener(PERISTIWA_RINGKASAN, basi);
}

function ambil(): Promise<RingkasanKegiatan[]> {
  if (simpanan && Date.now() - simpanan.waktu < UMUR_MS) return Promise.resolve(simpanan.items);
  if (berjalan) return berjalan;
  const saatIni = versi;
  const p = fetch("/api/pengawas/ringkasan", { cache: "no-store" })
    .then(async (r) => {
      const j = (await r.json().catch(() => null)) as { items?: RingkasanKegiatan[]; error?: string } | null;
      if (!r.ok || !j?.items) throw new Error(j?.error ?? "Gagal memuat ringkasan.");
      if (saatIni === versi) simpanan = { items: j.items, waktu: Date.now() };
      return j.items;
    })
    .finally(() => {
      if (berjalan === p) berjalan = null;
    });
  berjalan = p;
  return p;
}

export function useRingkasanPengawas(aktif: boolean) {
  const pathname = usePathname();
  const [items, setItems] = useState<RingkasanKegiatan[] | null>(null);
  const [galat, setGalat] = useState("");

  const muat = useCallback(() => {
    ambil()
      .then((x) => {
        setItems(x);
        setGalat("");
      })
      .catch((e: Error) => setGalat(e instanceof TypeError ? "Gagal terhubung ke server." : e.message));
  }, []);

  useEffect(() => {
    if (!aktif) return;
    const terlihat = () => {
      if (!document.hidden) muat();
    };
    muat();
    pendengar.add(muat);
    document.addEventListener("visibilitychange", terlihat);
    return () => {
      pendengar.delete(muat);
      document.removeEventListener("visibilitychange", terlihat);
    };
  }, [aktif, pathname, muat]);

  return { items, galat, muat };
}
