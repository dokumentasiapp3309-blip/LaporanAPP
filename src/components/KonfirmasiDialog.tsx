"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";

export type VarianKonfirmasi = "utama" | "bahaya";

export interface OpsiKonfirmasi {
  judul: string;
  pesan: string;
  labelYa?: string;
  labelBatal?: string;
  varian?: VarianKonfirmasi;
}

export interface OpsiPeringatan {
  judul: string;
  pesan: string;
  labelMengerti?: string;
  varian?: "info" | "peringatan";
}

interface PermintaanKonfirmasi {
  mode: "konfirmasi";
  opsi: OpsiKonfirmasi;
  selesaikan: (hasil: boolean) => void;
  pemicu: HTMLElement | null;
}

interface PermintaanPeringatan {
  mode: "peringatan";
  opsi: OpsiPeringatan;
  selesaikan: () => void;
  pemicu: HTMLElement | null;
}

type PermintaanAktif = PermintaanKonfirmasi | PermintaanPeringatan;

interface DialogApi {
  konfirmasi: (opsi: OpsiKonfirmasi) => Promise<boolean>;
  peringatan: (opsi: OpsiPeringatan) => Promise<void>;
}

const DialogContext = createContext<DialogApi | null>(null);

export function KonfirmasiProvider({ children }: { children: React.ReactNode }) {
  const [aktif, setAktif] = useState<PermintaanAktif | null>(null);
  const tombolBatalRef = useRef<HTMLButtonElement>(null);
  const tombolMengertiRef = useRef<HTMLButtonElement>(null);
  const antreanRef = useRef<PermintaanAktif[]>([]);
  const aktifRef = useRef<PermintaanAktif | null>(null);

  const bukaBerikutnya = useCallback(() => {
    const berikutnya = antreanRef.current.shift() ?? null;
    aktifRef.current = berikutnya;
    setAktif(berikutnya);
  }, []);

  const kembalikanFokus = useCallback((pemicu: HTMLElement | null) => {
    if (pemicu && pemicu.isConnected) {
      requestAnimationFrame(() => {
        pemicu.focus();
      });
    }
  }, []);

  const konfirmasi = useCallback(
    (opsi: OpsiKonfirmasi) => {
      const pemicu =
        typeof document !== "undefined" && document.activeElement instanceof HTMLElement
          ? document.activeElement
          : null;

      return new Promise<boolean>((resolve) => {
        const permintaan: PermintaanKonfirmasi = {
          mode: "konfirmasi",
          opsi,
          pemicu,
          selesaikan: (hasil) => {
            resolve(hasil);
            kembalikanFokus(pemicu);
          },
        };

        if (!aktifRef.current) {
          aktifRef.current = permintaan;
          setAktif(permintaan);
        } else {
          antreanRef.current.push(permintaan);
        }
      });
    },
    [kembalikanFokus]
  );

  const peringatan = useCallback(
    (opsi: OpsiPeringatan) => {
      const pemicu =
        typeof document !== "undefined" && document.activeElement instanceof HTMLElement
          ? document.activeElement
          : null;

      return new Promise<void>((resolve) => {
        const permintaan: PermintaanPeringatan = {
          mode: "peringatan",
          opsi,
          pemicu,
          selesaikan: () => {
            resolve();
            kembalikanFokus(pemicu);
          },
        };

        if (!aktifRef.current) {
          aktifRef.current = permintaan;
          setAktif(permintaan);
        } else {
          antreanRef.current.push(permintaan);
        }
      });
    },
    [kembalikanFokus]
  );

  const tutupKonfirmasi = useCallback(
    (hasil: boolean) => {
      const saatIni = aktifRef.current;
      if (!saatIni || saatIni.mode !== "konfirmasi") return;
      saatIni.selesaikan(hasil);
      bukaBerikutnya();
    },
    [bukaBerikutnya]
  );

  const tutupPeringatan = useCallback(() => {
    const saatIni = aktifRef.current;
    if (!saatIni || saatIni.mode !== "peringatan") return;
    saatIni.selesaikan();
    bukaBerikutnya();
  }, [bukaBerikutnya]);

  useEffect(() => {
    if (!aktif) return;
    const frame = requestAnimationFrame(() => {
      if (aktif.mode === "konfirmasi") {
        tombolBatalRef.current?.focus();
      } else {
        tombolMengertiRef.current?.focus();
      }
    });

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        if (aktif.mode === "konfirmasi") tutupKonfirmasi(false);
        else tutupPeringatan();
      }
    };
    window.addEventListener("keydown", onKeyDown);

    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [aktif, tutupKonfirmasi, tutupPeringatan]);

  useEffect(() => {
    return () => {
      const selesaikanItem = (item: PermintaanAktif) => {
        if (item.mode === "konfirmasi") item.selesaikan(false);
        else item.selesaikan();
      };
      if (aktifRef.current) {
        selesaikanItem(aktifRef.current);
        aktifRef.current = null;
      }
      while (antreanRef.current.length > 0) {
        const next = antreanRef.current.shift();
        if (next) selesaikanItem(next);
      }
    };
  }, []);

  const varianKonfirmasi = aktif?.mode === "konfirmasi" ? (aktif.opsi.varian ?? "utama") : "utama";
  const varianPeringatan = aktif?.mode === "peringatan" ? (aktif.opsi.varian ?? "info") : "info";

  return (
    <DialogContext.Provider value={{ konfirmasi, peringatan }}>
      {children}
      {aktif && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center p-4 sm:items-center"
          role="presentation"
        >
          <div
            className="fixed inset-0 bg-slate-950/45"
            aria-hidden="true"
            onClick={() => {
              if (aktif.mode === "konfirmasi") tutupKonfirmasi(false);
              else tutupPeringatan();
            }}
          />
          <div
            role={aktif.mode === "peringatan" ? "alertdialog" : "dialog"}
            aria-modal="true"
            aria-labelledby="dialog-judul"
            aria-describedby="dialog-pesan"
            className="relative z-10 w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-xl"
          >
            <div className="flex items-start gap-2.5">
              {aktif.mode === "peringatan" && (
                <span
                  className={`mt-0.5 inline-flex shrink-0 rounded-md px-2 py-0.5 text-xs font-semibold ${
                    varianPeringatan === "peringatan"
                      ? "bg-amber-100 text-amber-800"
                      : "bg-blue-100 text-blue-800"
                  }`}
                >
                  {varianPeringatan === "peringatan" ? "Peringatan" : "Info"}
                </span>
              )}
              <h2 id="dialog-judul" className="text-base font-semibold text-slate-900">
                {aktif.opsi.judul}
              </h2>
            </div>

            <p id="dialog-pesan" className="mt-2 whitespace-pre-line text-sm leading-relaxed text-slate-600">
              {aktif.opsi.pesan}
            </p>

            {aktif.mode === "konfirmasi" ? (
              <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <button
                  ref={tombolBatalRef}
                  type="button"
                  onClick={() => tutupKonfirmasi(false)}
                  className="btn-sekunder w-full sm:w-auto"
                >
                  {aktif.opsi.labelBatal ?? "Batal"}
                </button>
                <button
                  type="button"
                  onClick={() => tutupKonfirmasi(true)}
                  className={`${varianKonfirmasi === "bahaya" ? "btn-bahaya" : "btn-utama"} w-full sm:w-auto`}
                >
                  {aktif.opsi.labelYa ?? "Ya, lanjutkan"}
                </button>
              </div>
            ) : (
              <div className="mt-5 flex justify-end">
                <button
                  ref={tombolMengertiRef}
                  type="button"
                  onClick={tutupPeringatan}
                  className="btn-utama w-full sm:w-auto"
                >
                  {aktif.opsi.labelMengerti ?? "Mengerti"}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </DialogContext.Provider>
  );
}

export function useKonfirmasi(): (opsi: OpsiKonfirmasi) => Promise<boolean> {
  const ctx = useContext(DialogContext);
  if (!ctx) {
    throw new Error("useKonfirmasi harus digunakan di dalam KonfirmasiProvider.");
  }
  return ctx.konfirmasi;
}

export function usePeringatan(): (opsi: OpsiPeringatan) => Promise<void> {
  const ctx = useContext(DialogContext);
  if (!ctx) {
    throw new Error("usePeringatan harus digunakan di dalam KonfirmasiProvider.");
  }
  return ctx.peringatan;
}