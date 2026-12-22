"use client";

import { useSyncExternalStore } from "react";

const KUERI = "(min-width: 1024px)";

function langganan(cb: () => void) {
  const m = window.matchMedia(KUERI);
  m.addEventListener("change", cb);
  return () => m.removeEventListener("change", cb);
}

/** true di layar besar (batas sama dengan `lg:` Tailwind). null = belum diketahui (render server). */
export function useDesktop(): boolean | null {
  return useSyncExternalStore<boolean | null>(
    langganan,
    () => window.matchMedia(KUERI).matches,
    () => null,
  );
}
