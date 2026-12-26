"use client";
/** Lapisan layar penuh (form, modal): tombol Kembali HP ditangani lapisan itu dulu, bukan meninggalkan halaman. */
import { useCallback, useEffect, useRef } from "react";

const ada = () => Boolean((window.history.state as { __lapis?: boolean } | null)?.__lapis);
const tandai = () => window.history.pushState({ __lapis: true }, "");

/**
 * `terbuka`: lapisan sedang tampil. `onKembali`: dipanggil saat tombol Kembali ditekan (lapisan tetap terpasang).
 * Mengembalikan `tutup(lanjut)` untuk lapisan yang dibongkar induknya: entri riwayat dibuang dulu, baru `lanjut`.
 */
export function useLapis(terbuka: boolean, onKembali: () => void) {
  const panggil = useRef(onKembali);
  const lepas = useRef<() => void>(() => {});
  const pernah = useRef(false);
  useEffect(() => {
    panggil.current = onKembali;
  });

  useEffect(() => {
    if (!terbuka) {
      if (pernah.current && ada()) window.history.back();
      pernah.current = false;
      return;
    }
    pernah.current = true;
    if (!ada()) tandai();
    const f = () => {
      if (ada()) return;
      tandai();
      panggil.current();
    };
    window.addEventListener("popstate", f);
    lepas.current = () => window.removeEventListener("popstate", f);
    return lepas.current;
  }, [terbuka]);

  return useCallback((lanjut: () => void) => {
    lepas.current();
    if (!ada()) return lanjut();
    window.addEventListener("popstate", () => lanjut(), { once: true });
    window.history.back();
  }, []);
}
