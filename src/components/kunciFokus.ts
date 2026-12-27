import { useEffect, useRef } from "react";

const BISA_FOKUS = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** Selama `aktif`, Tab berputar di dalam lapisan; saat ditutup fokus kembali ke pemicunya. */
export function useKunciFokus(aktif: boolean) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!aktif) return;
    const semula = document.activeElement as HTMLElement | null;
    const daftar = () => Array.from(ref.current?.querySelectorAll<HTMLElement>(BISA_FOKUS) ?? []);
    if (!ref.current?.contains(semula)) daftar()[0]?.focus();
    const tekan = (e: KeyboardEvent) => {
      if (e.key !== "Tab") return;
      const d = daftar();
      if (!d.length) return;
      const kini = d.indexOf(document.activeElement as HTMLElement);
      if (e.shiftKey ? kini <= 0 : kini === -1 || kini === d.length - 1) {
        e.preventDefault();
        d[e.shiftKey ? d.length - 1 : 0].focus();
      }
    };
    document.addEventListener("keydown", tekan);
    return () => {
      document.removeEventListener("keydown", tekan);
      semula?.focus();
    };
  }, [aktif]);
  return ref;
}
