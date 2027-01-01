import { MemuatPanel } from "./Memuat";

/** Batas Suspense semua halaman persediaan: pindah halaman langsung tampil, data menyusul. */
export default function Memuat() {
  return (
    <main className="mx-auto max-w-[90rem] p-4">
      <MemuatPanel nama="halaman" baris={4} />
    </main>
  );
}
