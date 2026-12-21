"use client";

import { useEffect, useRef, useState } from "react";
import { daftarSumberThumb } from "@/lib/sampel-foto";

/**
 * g1 — Thumbnail foto Drive yang tahan galat 429 (Google membatasi permintaan thumbnail beruntun).
 *  - Lazy: baru dimuat saat mendekati layar (IntersectionObserver).
 *  - Antrean global: maksimal 3 pemuatan bersamaan, jeda kecil antar pemuatan.
 *  - Retry otomatis (backoff + acak) berganti sumber: drive.google.com/thumbnail <-> lh3.googleusercontent.com.
 *  - Gagal total: kotak pengganti + "Buka foto" (tautan ke file penuh) + tombol "Coba lagi".
 * Dipakai `SampelFotoPanel` (foto sampel) dan akan dipakai `PerjadinFotoPanel` (g2).
 */

const MAKS_BERSAMA = 3;
const JEDA_ANTAR_MS = 120;
/** Jeda sebelum percobaan ke-n (percobaan pertama langsung). */
const JEDA_COBA_MS = [0, 800, 2000, 4000, 8000];

let aktif = 0;
const antrean: Array<() => void> = [];

function berikut() {
  const s = antrean.shift();
  if (s) s();
}
function antre<T>(fn: () => Promise<T>): Promise<T> {
  return new Promise<T>((res, rej) => {
    const jalan = () => {
      aktif++;
      fn()
        .then(res, rej)
        .finally(() => {
          aktif--;
          setTimeout(berikut, JEDA_ANTAR_MS);
        });
    };
    if (aktif < MAKS_BERSAMA) jalan();
    else antrean.push(jalan);
  });
}

function muatGambar(src: string): Promise<boolean> {
  return new Promise((r) => {
    const im = new Image();
    im.referrerPolicy = "no-referrer";
    im.onload = () => r(true);
    im.onerror = () => r(false);
    im.src = src;
  });
}

const tunggu = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const tambahR = (url: string, n: number) => (n === 0 ? url : `${url}${url.includes("?") ? "&" : "?"}r=${n}`);

interface Props {
  thumbUrl: string | null;
  /** Tautan file penuh (drive_url); dibuka di tab baru saat thumbnail diklik. */
  fileUrl: string | null;
  alt: string;
  /** Teks pengganti saat tidak ada pratinjau, mis. "Foto 1". */
  label: string;
}

export default function FotoThumb({ thumbUrl, fileUrl, alt, label }: Props) {
  const sumber = daftarSumberThumb(thumbUrl, fileUrl);
  const kunciSumber = sumber.join("|");
  const wadah = useRef<HTMLDivElement>(null);
  const [terlihat, setTerlihat] = useState(false);
  const [ulang, setUlang] = useState(0);
  const [status, setStatus] = useState<"antri" | "muat" | "ok" | "gagal">("antri");
  const [src, setSrc] = useState<string | null>(null);

  useEffect(() => {
    const el = wadah.current;
    if (!el || typeof IntersectionObserver === "undefined") {
      setTerlihat(true);
      return;
    }
    const io = new IntersectionObserver(
      (es) => {
        if (es.some((e) => e.isIntersecting)) {
          setTerlihat(true);
          io.disconnect();
        }
      },
      { rootMargin: "120px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (!terlihat) return;
    const daftar = kunciSumber ? kunciSumber.split("|") : [];
    if (daftar.length === 0) {
      setStatus("gagal");
      return;
    }
    let batal = false;
    (async () => {
      setStatus("muat");
      for (let n = 0; n < JEDA_COBA_MS.length; n++) {
        if (n > 0) await tunggu(JEDA_COBA_MS[n] + Math.random() * 500);
        if (batal) return;
        const coba = tambahR(daftar[n % daftar.length], n);
        const ok = await antre(() => muatGambar(coba));
        if (batal) return;
        if (ok) {
          setSrc(coba);
          setStatus("ok");
          return;
        }
      }
      if (!batal) setStatus("gagal");
    })();
    return () => {
      batal = true;
    };
  }, [terlihat, ulang, kunciSumber]);

  return (
    <div ref={wadah} className="relative aspect-square bg-slate-100">
      <a href={fileUrl ?? undefined} target="_blank" rel="noopener noreferrer" className="block h-full w-full" aria-label={`Buka ${alt}`}>
        {status === "ok" && src ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={src} alt={alt} referrerPolicy="no-referrer" className="h-full w-full object-cover" />
        ) : status === "gagal" ? (
          <span className="flex h-full flex-col items-center justify-center gap-0.5 px-1 text-center text-[11px] leading-tight text-slate-500">
            <span>{label}</span>
            <span className="font-medium text-blue-700 underline">Buka foto</span>
          </span>
        ) : (
          <span className="flex h-full items-center justify-center text-[11px] text-slate-400">Memuat…</span>
        )}
      </a>
      {status === "gagal" && sumber.length > 0 && (
        <button
          type="button"
          onClick={() => setUlang((u) => u + 1)}
          className="absolute bottom-1 left-1 rounded bg-white/90 px-1.5 py-0.5 text-[10px] font-medium text-slate-700 shadow-sm"
        >
          Coba lagi
        </button>
      )}
    </div>
  );
}