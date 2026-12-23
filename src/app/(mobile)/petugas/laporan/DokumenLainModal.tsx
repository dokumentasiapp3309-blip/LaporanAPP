"use client";
// FD.6 — modal "Dokumen lain": centang dokumen yang akan dibuat / dibuat ulang. Yang terkunci tidak pernah dikirim.
import { useEffect, useRef, useState } from "react";
import { KODE_SPJ_AKTIF, NAMA_SPJ } from "@/lib/spj";

export interface SuratTugas {
  pdf_url: string | null;
  docx_url: string | null;
}

const tautan = "font-medium text-blue-700 underline";
const Buka = ({ pdf, docx }: { pdf: string | null; docx: string | null }) => (
  <span className="flex gap-3">
    {pdf && <a href={pdf} target="_blank" rel="noreferrer" className={tautan}>Buka PDF</a>}
    {docx && <a href={docx} target="_blank" rel="noreferrer" className={tautan}>DOCX</a>}
  </span>
);

export default function DokumenLainModal({
  judul, dokumen, terkunci, surat_tugas, onCetak, onTutup,
}: {
  judul: string;
  dokumen: { kode_template: string; pdf_url: string | null; docx_url: string | null; usang?: boolean }[];
  terkunci: Record<string, string>;
  surat_tugas: SuratTugas | null;
  onCetak: (kode: string[]) => void;
  onTutup: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [pilih, setPilih] = useState<string[]>([]);
  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal();
  }, []);
  // Urutan cetak mengikuti urutan daftar. Bisa dicentang bila file sudah ada atau masih bisa dibuat.
  const bisa = (k: string) => (k === "SURAT_TUGAS" ? !!surat_tugas?.pdf_url : !terkunci[k] || dokumen.some((d) => d.kode_template === k && d.pdf_url));
  const kirim = [...KODE_SPJ_AKTIF, "SURAT_TUGAS"].filter((k) => pilih.includes(k) && bisa(k));
  const ganti = (k: string, ya: boolean) => setPilih((p) => (ya ? [...p, k] : p.filter((x) => x !== k)));

  return (
    <dialog ref={ref} onClose={onTutup} aria-label={judul} className="m-auto w-[min(34rem,calc(100%-2rem))] rounded-2xl bg-white p-4 text-sm text-slate-800 shadow-xl backdrop:bg-black/40">
      <h2 className="text-base font-semibold text-slate-900">{judul}</h2>
      <p className="text-xs text-slate-500">Centang dokumen yang akan dicetak. Yang belum ada dibuat dulu.</p>
      <ul className="mt-2 divide-y divide-slate-100">
        {KODE_SPJ_AKTIF.map((k) => {
          const d = dokumen.find((x) => x.kode_template === k);
          const alasan = terkunci[k];
          return (
            <li key={k} className="py-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    disabled={!bisa(k)}
                    checked={bisa(k) && pilih.includes(k)}
                    onChange={(e) => ganti(k, e.target.checked)}
                  />
                  <span>
                    {NAMA_SPJ[k]}
                    <span className="block text-xs text-slate-500">{d ? "Sudah ada" : alasan ? "Terkunci" : "Belum ada"}</span>
                  </span>
                </label>
                {d && <Buka pdf={d.pdf_url} docx={d.docx_url} />}
              </div>
              {d?.usang && <p className="mt-1 pl-6 text-xs text-amber-800">File lama: laporan atau nomor SPD diubah setelah file dibuat.</p>}
              {alasan && <p className="mt-1 pl-6 text-xs text-amber-800">{alasan}</p>}
            </li>
          );
        })}
        <li className="flex flex-wrap items-center justify-between gap-2 py-2">
          <label className="flex items-center gap-2">
            <input type="checkbox" disabled={!bisa("SURAT_TUGAS")} checked={bisa("SURAT_TUGAS") && pilih.includes("SURAT_TUGAS")} onChange={(e) => ganti("SURAT_TUGAS", e.target.checked)} />
            Surat Tugas
          </label>
          {surat_tugas && (surat_tugas.pdf_url || surat_tugas.docx_url) ? (
            <Buka pdf={surat_tugas.pdf_url} docx={surat_tugas.docx_url} />
          ) : (
            <span className="text-xs text-amber-800">Surat tugas belum dibuat.</span>
          )}
        </li>
      </ul>
      <div className="mt-3 flex justify-end gap-2">
        <button type="button" onClick={() => ref.current?.close()} className="rounded-lg border border-slate-300 px-3 py-2">Tutup</button>
        <button type="button" disabled={kirim.length === 0} onClick={() => onCetak(kirim)} className="rounded-lg bg-blue-600 px-3 py-2 font-medium text-white disabled:opacity-50">
          Cetak terpilih ({kirim.length})
        </button>
      </div>
    </dialog>
  );
}
