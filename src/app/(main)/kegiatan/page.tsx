import { JudulHalaman } from "@/components/ui";
import { Suspense } from "react";
import KegiatanProgresClient from "./KegiatanProgresClient";

/**
 * P3.3 — /kegiatan: daftar kegiatan + progres tiap tahap (1–5).
 * Tidak ada data dinamis di sisi server (login sudah dijaga (main)/layout.tsx), data dimuat di Client Component.
 * Tanpa `export const dynamic` (lihat Bagian 10, cacheComponents).
 * UI.6: Monitoring punya halaman sendiri (/monitoring).
 */
export default function KegiatanIndexPage() {
  return (
    <main className="mx-auto max-w-[90rem] space-y-4 p-4 sm:p-6">
      <JudulHalaman judul="Kegiatan" keterangan="Pantau kelengkapan tiap tahap. Klik sebuah tahap untuk melihat apa yang belum diisi." />
      <Suspense fallback={<div className="h-40 animate-pulse rounded-xl border border-slate-200 bg-white shadow-sm" />}>
        <KegiatanProgresClient />
      </Suspense>
    </main>
  );
}
