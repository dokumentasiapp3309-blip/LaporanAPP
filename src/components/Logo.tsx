/** Logo PANDU: huruf P (penunjuk) dengan tanda centang (tercatat). Sama dengan src/app/icon.svg. */
export default function Logo({ className = "h-8 w-8" }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" fill="none" strokeLinecap="round" strokeLinejoin="round" className={`shrink-0 ${className}`} aria-hidden="true">
      <rect width="64" height="64" rx="14" fill="#1d4ed8" />
      <path d="M20 52V14h15a13 13 0 0 1 0 26H20" stroke="#fff" strokeWidth="7" />
      <path d="M28 27l4.5 4.5 7.5-8" stroke="#7dd3fc" strokeWidth="5" />
    </svg>
  );
}

export const NAMA_APLIKASI = "PANDU";
export const KEPANJANGAN = "Pencatatan Administrasi, Monitoring, & Dokumentasi";
