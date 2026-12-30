"use client";
/** Daftar bertingkat Pengawas: daftar kegiatan berprogres, lalu rincian satu kegiatan (?kegiatan=…). */
import { useSearchParams } from "next/navigation";
import { useRef, type ReactNode } from "react";
import { Status } from "@/components/ui";
import { Skeleton } from "@/components/umpan-balik";
import type { Hitung } from "@/lib/ringkasan-pengawas";

/** Pilihan disimpan di alamat halaman agar tombol Kembali di HP berfungsi. Wajib di dalam <Suspense>. */
export function useKegiatanTerpilih() {
  const id = useSearchParams().get("kegiatan");
  const didorong = useRef(false);
  return {
    id,
    buka(baru: string) {
      didorong.current = true;
      window.history.pushState(null, "", `?kegiatan=${encodeURIComponent(baru)}`);
      window.scrollTo(0, 0);
    },
    kembali() {
      if (didorong.current) window.history.back();
      else window.history.replaceState(null, "", window.location.pathname);
      didorong.current = false;
    },
  };
}

export function TombolKembali({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="-ml-1 flex min-h-11 items-center gap-1 px-1 text-sm font-semibold text-blue-700">
      ← Daftar kegiatan
    </button>
  );
}

export interface BarisProgres {
  id: string;
  nama: string;
  hitung: Hitung;
  /** Contoh: "petugas dinilai". */
  satuan: string;
  keterangan?: string;
  revisi?: number;
}

const lengkap = (h: Hitung) => h.total > 0 && h.selesai >= h.total;

export function DaftarProgres({ baris, kosong, onBuka }: { baris: BarisProgres[] | null; kosong: string; onBuka: (id: string) => void }) {
  if (!baris) return <Skeleton baris={4} />;
  if (!baris.length) return <p className="rounded-xl border border-dashed border-slate-300 bg-white p-4 text-sm text-slate-600">{kosong}</p>;
  const belum = baris.filter((b) => !lengkap(b.hitung) || b.revisi);
  const beres = baris.filter((b) => lengkap(b.hitung) && !b.revisi);
  const kartu = (b: BarisProgres): ReactNode => (
    <li key={b.id}>
      <button
        type="button"
        onClick={() => onBuka(b.id)}
        className="block w-full rounded-2xl border border-slate-200 bg-white p-4 text-left shadow-sm hover:bg-blue-50 hover:shadow-[inset_4px_0_0_var(--color-blue-600)] active:bg-blue-50"
      >
        <span className="block text-sm font-semibold leading-snug text-slate-900">{b.nama}</span>
        {b.keterangan && <span className="mt-0.5 block text-xs text-slate-500">{b.keterangan}</span>}
        {!!b.revisi && (
          <span className="mt-1.5 block">
            <Status jenis="revisi">{b.revisi} perlu direvisi</Status>
          </span>
        )}
        <span className="mt-3 block h-2.5 w-full overflow-hidden rounded-full bg-slate-200">
          <span
            className={`block h-full rounded-full ${lengkap(b.hitung) ? "bg-emerald-500" : "bg-blue-500"}`}
            style={{ width: `${b.hitung.total ? Math.min(100, Math.round((b.hitung.selesai / b.hitung.total) * 100)) : 0}%` }}
          />
        </span>
        <span className="mt-1 block text-xs font-medium text-slate-700">
          {b.hitung.total ? `${b.hitung.selesai} dari ${b.hitung.total} ${b.satuan}` : `Belum ada yang harus ${b.satuan.includes("dinilai") ? "dinilai" : "dilaporkan"}`}
        </span>
      </button>
    </li>
  );
  return (
    <div className="space-y-3">
      {belum.length ? <ul className="space-y-3">{belum.map(kartu)}</ul> : <p className="rounded-xl bg-green-50 p-3 text-sm font-medium text-green-800">Semua sudah lengkap.</p>}
      {beres.length > 0 && (
        <details>
          <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold text-blue-700">Sudah lengkap ({beres.length})</summary>
          <ul className="mt-1 space-y-3">{beres.map(kartu)}</ul>
        </details>
      )}
    </div>
  );
}
