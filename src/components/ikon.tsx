/* Ikon SVG kecil bersama. Selalu hiasan: beri aria-label pada tombol yang hanya berisi ikon. */
function Ikon({ d, className = "h-4 w-4" }: { d: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={d.includes("h.01M12") ? 3.5 : 2} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d={d} />
    </svg>
  );
}
type P = { className?: string };
export const IkonLainnya = (p: P) => <Ikon {...p} d="M12 5h.01M12 12h.01M12 19h.01" />;
export const IkonFilter = (p: P) => <Ikon {...p} d="M3 5h18l-7 8v6l-4-2v-4z" />;
export const IkonCari = (p: P) => <Ikon {...p} d="M11 19a8 8 0 1 1 0-16 8 8 0 0 1 0 16zm10 2-4.3-4.3" />;
export const IkonTambah = (p: P) => <Ikon {...p} d="M12 5v14M5 12h14" />;
export const IkonKunci = (p: P) => <Ikon {...p} d="M6 11h12v9H6zM9 11V7a3 3 0 0 1 6 0v4" />;
export const IkonDaya = (p: P) => <Ikon {...p} d="M12 3v9M6.3 7a8 8 0 1 0 11.4 0" />;
export const IkonBerkas = (p: P) => <Ikon {...p} d="M12 15V3m-4 4 4-4 4 4M4 15v5h16v-5" />;
export const IkonPeringatan = (p: P) => <Ikon {...p} d="M12 3 2 20h20zM12 10v4m0 3h.01" />;
export const IkonSegarkan = (p: P) => <Ikon {...p} d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7" />;
export const IkonLayarPenuh = (p: P) => <Ikon {...p} d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" />;
export const IkonKeluarPenuh = (p: P) => <Ikon {...p} d="M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5" />;
export const IkonUbah = (p: P) => <Ikon {...p} d="M4 20h4L20 8l-4-4L4 16zM14 6l4 4" />;
export const IkonCetak = (p: P) => <Ikon {...p} d="M7 9V3h10v6M7 18H4v-7a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v7h-3M7 14h10v7H7z" />;
/** Halaman berhuruf B: SPD Halaman Belakang. */
export const IkonSpdBelakang = (p: P) => <Ikon {...p} d="M5 3h14v18H5zM9.5 8v8h3a2 2 0 0 0 0-4h-3m0 0h2.5a2 2 0 0 0 0-4H9.5" />;
