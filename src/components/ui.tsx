"use client";

// Komponen tampilan bersama (PANDUAN_DESAIN bagian 5). Hanya tampilan: tanpa fetch dan tanpa hak akses.
import Link from "next/link";
import { useEffect, useId, useRef, type ReactNode } from "react";

/** Judul halaman: kembali, judul, keterangan, dan paling banyak satu aksi utama di kanan. */
export function JudulHalaman({ judul, keterangan, kembali, aksi }: { judul: ReactNode; keterangan?: ReactNode; kembali?: { href: string; label?: string }; aksi?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0 flex-1">
        {kembali && (
          <Link href={kembali.href} className="inline-flex min-h-11 items-center text-sm text-blue-700 hover:underline sm:min-h-8">
            ← {kembali.label ?? "Kembali"}
          </Link>
        )}
        <h1 className="break-words text-xl font-semibold text-slate-900">{judul}</h1>
        {keterangan && <p className="mt-0.5 text-sm text-slate-600">{keterangan}</p>}
      </div>
      {aksi}
    </div>
  );
}

/** Tab halaman (L3): garis bawah tebal. `kurang` = jumlah yang belum, 0 = lengkap, kosong = tanpa penanda. */
export function TabHalaman({ tab, aktif, onPilih }: { tab: { id: string; nama: string; kurang?: number; tambahan?: ReactNode }[]; aktif: string; onPilih: (id: string) => void }) {
  return (
    <div className="flex gap-6 overflow-x-auto border-b border-slate-300 px-1">
      {tab.map((t) => (
        <button
          key={t.id}
          type="button"
          aria-pressed={aktif === t.id}
          onClick={() => onPilih(t.id)}
          className={`flex min-h-11 shrink-0 items-center gap-2 whitespace-nowrap border-b-[3px] px-1 text-base ${aktif === t.id ? "border-blue-600 font-semibold text-slate-900" : "border-transparent text-slate-500 hover:text-slate-800"}`}
        >
          {t.nama}
          {!!t.kurang && <span className="rounded-full bg-amber-100 px-2 text-xs font-semibold text-amber-900">{t.kurang} kurang</span>}
          {t.kurang === 0 && (
            <>
              <span aria-hidden="true" className="text-green-700">✓</span>
              <span className="sr-only">, lengkap</span>
            </>
          )}
          {t.tambahan}
        </button>
      ))}
    </div>
  );
}

/** Ganti tampilan (L4). */
export function Segmen<T extends string>({ pilihan, aktif, onPilih, label, mati }: { pilihan: { id: T; nama: ReactNode }[]; aktif: T; onPilih: (id: T) => void; label: string; mati?: boolean }) {
  return (
    <div role="group" aria-label={label} className="inline-flex max-w-full gap-1 overflow-x-auto rounded-lg bg-slate-100 p-1">
      {pilihan.map((p) => (
        <button
          key={p.id}
          type="button"
          aria-pressed={aktif === p.id}
          disabled={mati}
          onClick={() => onPilih(p.id)}
          className={`min-h-11 whitespace-nowrap rounded-md px-3 text-sm font-medium sm:min-h-8 ${aktif === p.id ? "bg-white text-blue-700 shadow-sm" : "text-slate-600 hover:text-slate-900"}`}
        >
          {p.nama}
        </button>
      ))}
    </div>
  );
}

const STATUS = {
  belum: { teks: "Belum", warna: "text-amber-700", latar: "bg-amber-100 text-amber-900", d: "M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18z", putus: true },
  revisi: { teks: "Perlu diperbaiki", warna: "text-red-700", latar: "bg-red-100 text-red-800", d: "M12 3 2 20h20zM12 10v4m0 3h.01", putus: false },
  menunggu: { teks: "Menunggu", warna: "text-blue-700", latar: "bg-blue-100 text-blue-800", d: "M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18zM12 7v5l3 2", putus: false },
  selesai: { teks: "Selesai", warna: "text-green-700", latar: "bg-green-100 text-green-800", d: "M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18zM8 12l3 3 5-6", putus: false },
};
export type JenisStatus = keyof typeof STATUS;

export function IkonStatus({ jenis }: { jenis: JenisStatus }) {
  const s = STATUS[jenis];
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={s.putus ? "3 4" : undefined} className={`h-5 w-5 shrink-0 ${s.warna}`} aria-hidden="true">
      <path d={s.d} />
    </svg>
  );
}

/** Lencana status: ikon, teks, dan warna sekaligus. */
export function Status({ jenis, children }: { jenis: JenisStatus; children?: ReactNode }) {
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold ${STATUS[jenis].latar}`}>
      <IkonStatus jenis={jenis} />
      {children ?? STATUS[jenis].teks}
    </span>
  );
}

/** Satu baris pekerjaan: ikon status, nama, keterangan, satu aksi. Tanpa `status` = netral. */
export function BarisTugas({ status, nama, keterangan, aksi, children }: { status?: JenisStatus; nama: ReactNode; keterangan?: ReactNode; aksi?: ReactNode; children?: ReactNode }) {
  return (
    <li className={`p-3 ${status === "selesai" ? "bg-green-50" : "bg-white"}`}>
      <div className="flex items-center gap-3">
        {status ? <IkonStatus jenis={status} /> : <span className="h-5 w-5 shrink-0" />}
        <div className="min-w-0 flex-1">
          <h3 className="break-words text-sm font-semibold text-slate-900">{nama}</h3>
          {keterangan && <p className="text-xs text-slate-600">{keterangan}</p>}
        </div>
        {aksi}
      </div>
      {children && <div className="pl-8">{children}</div>}
    </li>
  );
}

/** Kerangka dialog: fokus terkunci dan Esc ditangani browser. Tombol ditaruh di `aksi`. */
export function Dialog({ judul, onTutup, aksi, children }: { judul: string; onTutup: () => void; aksi?: ReactNode; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    if (ref.current && !ref.current.open) ref.current.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby={id}
      onCancel={(e) => {
        e.preventDefault();
        onTutup();
      }}
      className="ui-dialog m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded-2xl bg-white p-5 text-slate-900 shadow-xl backdrop:bg-black/40"
    >
      <h2 id={id} className="text-base font-semibold">{judul}</h2>
      <div className="mt-3">{children}</div>
      {aksi && <div className="mt-5 flex justify-end gap-2">{aksi}</div>}
    </dialog>
  );
}

export function KeadaanKosong({ children, aksi }: { children: ReactNode; aksi?: ReactNode }) {
  return (
    <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-sm text-slate-600">
      <p>{children}</p>
      {aksi && <div className="mt-3">{aksi}</div>}
    </div>
  );
}

export function KeadaanGagal({ pesan, onCobaLagi }: { pesan: string; onCobaLagi: () => void }) {
  return (
    <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
      <span>{pesan}</span>
      <button type="button" onClick={onCobaLagi} className="ui-btn ui-btn-sekunder">Coba lagi</button>
    </div>
  );
}

/** Fase kegiatan (bukan status tugas): tenang, tanpa ikon. */
export function LencanaKegiatan({ status }: { status: string }) {
  const warna: Record<string, string> = { AKTIF: "bg-blue-50 text-blue-800", SELESAI: "bg-green-50 text-green-800" };
  return (
    <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${warna[status] ?? "bg-slate-100 text-slate-700"}`}>
      {status.charAt(0) + status.slice(1).toLowerCase()}
    </span>
  );
}
