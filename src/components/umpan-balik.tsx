"use client";

// Dialog, toast, dan indikator proses bersama. Pasang <UmpanBalikHost /> satu kali di shell.
import { useEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from "react";

type Dialog = { judul: string; pesan?: string; labelYa?: string; labelBatal?: string; bahaya?: boolean; info?: boolean; isian?: { label: string; wajib?: boolean; maks?: number }; selesai: (ok: boolean, teks?: string) => void };
type Toast = { id: number; teks: string; gagal?: boolean; cobaLagi?: () => void; daftar?: string[]; keluar?: boolean };
const TAMPIL = 5;

let antre: Dialog[] = [];
let toasts: Toast[] = [];
let nomor = 0;
const pendengar = new Set<() => void>();
const kabari = () => pendengar.forEach((f) => f());

/** const ya = await konfirmasi({ judul: "Hapus data?", bahaya: true }); if (!ya) return; */
export function konfirmasi(o: Omit<Dialog, "selesai" | "info" | "isian">): Promise<boolean> {
  return new Promise((selesai) => {
    antre = [...antre, { ...o, selesai }];
    kabari();
  });
}

/** Konfirmasi dengan isian teks. Hasil: teks yang diketik (boleh "" bila tidak wajib), atau null bila batal. */
export function tanyaAlasan(o: Omit<Dialog, "selesai" | "info" | "isian"> & { isian: NonNullable<Dialog["isian"]> }): Promise<string | null> {
  return new Promise((selesai) => {
    antre = [...antre, { ...o, selesai: (ok, teks) => selesai(ok ? (teks ?? "").trim() : null) }];
    kabari();
  });
}

export function peringatan(judul: string, pesan?: string): Promise<void> {
  return new Promise((beres) => {
    antre = [...antre, { judul, pesan, info: true, selesai: () => beres() }];
    kabari();
  });
}

function buang(id: number) {
  if (!toasts.some((t) => t.id === id && !t.keluar)) return;
  toasts = toasts.map((t) => (t.id === id ? { ...t, keluar: true } : t));
  kabari();
  // Beri waktu animasi keluar.
  setTimeout(() => {
    toasts = toasts.filter((t) => t.id !== id);
    kabari();
  }, 200);
}

/**
 * Melayang di kanan atas; `daftar` = rincian per nama. Lama tampil diatur garis waktu (sukses 4 dtk, berdaftar 7, gagal 8)
 * dan berhenti saat disentuh/diarahkan. Yang punya cobaLagi tetap sampai ditutup (isi hanya bila aman diulang).
 */
export function toast(teks: string, o: { gagal?: boolean; cobaLagi?: () => void; daftar?: string[] } = {}) {
  toasts = [...toasts, { id: ++nomor, teks, ...o }];
  kabari();
}

export function UmpanBalikHost() {
  const [, setVersi] = useState(0);
  const ref = useRef<HTMLDialogElement>(null);
  const d = antre[0];
  const [teks, setTeks] = useState("");

  useEffect(() => {
    const f = () => setVersi((v) => v + 1);
    pendengar.add(f);
    return () => void pendengar.delete(f);
  }, []);

  // Popover = lapisan teratas, agar pesan tidak tertutup dialog modal. Dibuka ulang tiap ada pesan baru.
  const wadahToast = useRef<HTMLDivElement>(null);
  const toastTerbaru = nomor; // hanya naik saat ada pesan baru
  useEffect(() => {
    const el = wadahToast.current;
    if (!el?.showPopover || toastTerbaru === 0) return;
    if (el.matches(":popover-open")) el.hidePopover();
    el.showPopover();
  }, [toastTerbaru]);

  // showModal: fokus terkunci, Escape, dan fokus kembali ke pemicu ditangani browser.
  useEffect(() => {
    if (d && ref.current && !ref.current.open) ref.current.showModal();
  }, [d]);

  function tutup(ok: boolean) {
    ref.current?.close();
    antre = antre.slice(1);
    d?.selesai(ok, teks);
    setTeks("");
    kabari();
  }

  return (
    <>
      {d && (
        <dialog
          ref={ref}
          aria-labelledby="ub-judul"
          onCancel={(e) => {
            e.preventDefault();
            tutup(false);
          }}
          className="ui-dialog m-auto w-[calc(100%-2rem)] max-w-sm rounded-2xl bg-white p-5 text-slate-900 shadow-xl backdrop:bg-black/40"
        >
          <h2 id="ub-judul" className="text-base font-semibold">{d.judul}</h2>
          {d.pesan && <p className="mt-2 whitespace-pre-line text-sm text-slate-600">{d.pesan}</p>}
          {d.isian && (
            <label className="mt-3 block text-sm text-slate-700">{d.isian.label}
              <textarea rows={3} required={d.isian.wajib} maxLength={d.isian.maks} value={teks} onChange={(e) => setTeks(e.target.value)} className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-base focus-visible:ring-2 focus-visible:ring-blue-600 sm:text-sm" />
            </label>
          )}
          <div className="mt-5 flex justify-end gap-2">
            {!d.info && (
              <button type="button" autoFocus={!d.isian} onClick={() => tutup(false)} className="ui-btn ui-btn-sekunder">
                {d.labelBatal ?? "Batal"}
              </button>
            )}
            <button type="button" autoFocus={d.info} disabled={d.isian?.wajib && !teks.trim()} onClick={() => tutup(true)} className={`ui-btn ${d.bahaya ? "ui-btn-bahaya" : "ui-btn-utama"}`}>
              {d.info ? "Mengerti" : (d.labelYa ?? "Ya, lanjutkan")}
            </button>
          </div>
        </dialog>
      )}

      <div ref={wadahToast} popover="manual" aria-live="polite" className="pointer-events-none fixed inset-x-4 bottom-auto top-16 z-[60] m-0 flex h-auto w-auto flex-col items-end gap-3 overflow-visible border-0 bg-transparent p-0 sm:left-auto lg:top-4">
        {toasts.map((t) => (
          <div key={t.id} role={t.gagal ? "alert" : "status"} className={`ui-toast pointer-events-auto w-full overflow-hidden rounded-xl text-white shadow-2xl sm:w-96 ${t.gagal ? "bg-red-700" : "bg-green-700"} ${t.keluar ? "ui-toast-keluar" : ""}`}>
            <div className="flex items-start gap-3 py-2 pl-3 pr-1">
              <span aria-hidden="true" className={`mt-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white text-base font-bold ${t.gagal ? "text-red-700" : "text-green-700"}`}>{t.gagal ? "!" : "✓"}</span>
              <div className="min-w-0 flex-1 break-words py-2">
                <p className="text-sm font-semibold">{t.teks}</p>
                {!!t.daftar?.length && (
                  <ul className="mt-1 list-disc space-y-0.5 pl-4 text-sm">
                    {t.daftar.slice(0, TAMPIL).map((x, n) => <li key={n}>{x}</li>)}
                    {t.daftar.length > TAMPIL && <li className="list-none">dan {t.daftar.length - TAMPIL} lainnya</li>}
                  </ul>
                )}
                {t.cobaLagi && (
                  <button type="button" onClick={() => { buang(t.id); t.cobaLagi?.(); }} className="ui-btn ui-btn-sekunder mt-2">Coba lagi</button>
                )}
              </div>
              <button type="button" onClick={() => buang(t.id)} aria-label="Tutup pesan" className="flex min-h-11 min-w-11 items-center justify-center rounded-lg text-lg hover:bg-white/20">✕</button>
            </div>
            {!t.cobaLagi && <div aria-hidden="true" onAnimationEnd={() => buang(t.id)} className="ui-toast-waktu h-1 bg-white/60" style={{ animationDuration: `${t.gagal ? 8 : t.daftar?.length ? 7 : 4}s` }} />}
          </div>
        ))}
      </div>
    </>
  );
}

export function Spinner() {
  return <span aria-hidden="true" className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-current border-r-transparent" />;
}

export function TombolProses({ sibuk, teksSibuk = "Memproses…", children, className = "ui-btn ui-btn-utama", disabled, ...sisa }: ButtonHTMLAttributes<HTMLButtonElement> & { sibuk: boolean; teksSibuk?: string }) {
  return (
    <button type="button" {...sisa} className={className} disabled={sibuk || disabled} aria-busy={sibuk}>
      {sibuk ? <><Spinner /> {teksSibuk}</> : children}
    </button>
  );
}

/** Spinner + teks, untuk isi tombol yang sedang berproses. */
export function Sibuk({ children }: { children: ReactNode }) {
  return <span className="inline-flex items-center justify-center gap-2"><Spinner /> {children}</span>;
}

/** Animasi muat untuk panel besar: lingkaran yang mengalir menjadi centang logo. */
function MuatBesar({ teks }: { teks: string }) {
  return (
    <div role="status" className="ui-muat flex w-full flex-col items-center justify-center gap-3 py-8 text-sm text-slate-700">
      <svg viewBox="0 0 64 64" fill="none" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="h-16 w-16">
        <circle cx="32" cy="32" r="26" stroke="#3b82f6" strokeOpacity=".18" />
        <path className="ui-cincin" stroke="#2563eb" pathLength={580.9} d="M6 32C6 40 12 25 17.6 30.8L28.4 41.6L46.4 22.4C53.9 14.4 46 6 32 6A26 26 0 0 0 6 32A26 26 0 0 0 58 32A26 26 0 0 0 6 32C6 40 12 25 17.6 30.8L28.4 41.6L46.4 22.4C53.9 14.4 46 6 32 6A26 26 0 0 0 6 32A26 26 0 0 0 58 32A26 26 0 0 0 6 32" />
      </svg>
      <p>{teks}</p>
    </div>
  );
}

/** Isi panel yang dibuka lewat klik. Panel besar: animasi; panel kecil (baris < 3): spinner dan skeleton. */
export function MemuatPanel({ nama, baris = 3 }: { nama: string; baris?: number }) {
  if (baris >= 3) return <MuatBesar teks={`Memuat ${nama}…`} />;
  return (
    <div className="w-full">
      <p role="status" className="flex items-center gap-2 px-4 pt-2 text-sm text-slate-700">
        <Spinner /> Memuat {nama}…
      </p>
      <Skeleton baris={baris} />
    </div>
  );
}

export function Skeleton({ baris = 3 }: { baris?: number }) {
  if (baris >= 3) return <MuatBesar teks="Memuat…" />;
  return (
    <div role="status" aria-label="Memuat" className="w-full animate-pulse space-y-2 p-4">
      {Array.from({ length: baris }, (_, i) => <div key={i} className="h-8 rounded-lg bg-slate-200" />)}
    </div>
  );
}

export function ProgressUpload({ nama, persen }: { nama: string; persen: number }) {
  return (
    <div role="status" className="fixed inset-x-4 bottom-24 z-50 mx-auto max-w-sm rounded-xl border border-slate-300 bg-white p-3 text-sm shadow-lg lg:bottom-4">
      <p className="truncate">{persen < 100 ? `Mengunggah ${nama} · ${persen}%` : `Memproses di server: ${nama}`}</p>
      <progress className="mt-2 h-2 w-full" max={100} value={persen} />
    </div>
  );
}
