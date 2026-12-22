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
    <main className="mx-auto max-w-6xl space-y-4 p-4 sm:p-6">
      <header>
        <h1 className="text-xl font-semibold text-gray-900">Kegiatan</h1>
        <p className="mt-1 text-sm text-gray-600">
          Pantau kelengkapan tiap tahap. Klik sebuah tahap untuk melihat apa yang belum diisi.
        </p>
      </header>
      <Suspense fallback={<div className="h-40 animate-pulse rounded-lg border border-gray-200 bg-white shadow-sm" />}>
        <KegiatanProgresClient />
      </Suspense>
    </main>
  );
}
