import { useEffect, useRef } from "react";
import { INTERVAL_REFRESH_MS } from "@/lib/monitoring";

/**
 * P5.3h — Hook penyegaran otomatis (HANYA client; tanpa fetch sendiri, pemanggil memberi `muat`).
 * Satu timer per pemakaian, dijadwalkan `intervalMs` sesudah `diperbarui` (penyegaran manual/filter ikut menggeser jadwal).
 * Tidak memuat bila: `aktif = false`, `galat = true` (berhenti saat galat, lanjut sendiri setelah muat manual sukses),
 * tab browser tersembunyi, `elemenRef` tersembunyi (mis. tab Monitoring ditutup lewat `hidden`), atau muat sebelumnya belum selesai.
 * Saat tab browser kembali terlihat: memuat sekali HANYA bila data sudah lewat `intervalMs` (bukan tiap pindah tab, hemat egress).
 */
export function useRefreshOtomatis(o: {
  muat: () => void | Promise<unknown>;
  memuat: boolean;
  galat: boolean;
  diperbarui: Date | null;
  aktif?: boolean;
  intervalMs?: number;
  elemenRef?: { current: HTMLElement | null };
}): void {
  const { diperbarui, galat, aktif = true, intervalMs = INTERVAL_REFRESH_MS, elemenRef } = o;
  const muatRef = useRef(o.muat);
  const memuatRef = useRef(o.memuat);
  useEffect(() => {
    muatRef.current = o.muat;
    memuatRef.current = o.memuat;
  });

  const waktu = diperbarui ? diperbarui.getTime() : null;

  useEffect(() => {
    if (!aktif || galat || waktu === null) return;
    const jatuhTempo = waktu + intervalMs;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const tampak = () => !elemenRef?.current || elemenRef.current.getClientRects().length > 0;
    const coba = () => {
      if (document.visibilityState !== "visible") return; // menunggu visibilitychange
      if (!tampak()) {
        timer = setTimeout(coba, 3000); // hanya cek lokal (tanpa jaringan) sampai elemen terlihat lagi
        return;
      }
      if (!memuatRef.current) void muatRef.current();
    };
    const naikLagi = () => {
      if (document.visibilityState === "visible" && Date.now() >= jatuhTempo) {
        if (timer) clearTimeout(timer);
        coba();
      }
    };

    timer = setTimeout(coba, Math.max(0, jatuhTempo - Date.now()));
    document.addEventListener("visibilitychange", naikLagi);
    return () => {
      if (timer) clearTimeout(timer);
      document.removeEventListener("visibilitychange", naikLagi);
    };
  }, [aktif, galat, waktu, intervalMs, elemenRef]);
}
