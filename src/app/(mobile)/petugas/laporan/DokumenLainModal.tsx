"use client";
// FD.6 — modal "Dokumen lain": centang dokumen yang akan dibuat / dibuat ulang. Yang terkunci tidak pernah dikirim.
import { useState } from "react";
import { useLapis } from "@/components/tombolKembali";
import { KODE_SPJ_AKTIF, NAMA_SPJ } from "@/lib/spj";
import { Dialog } from "@/components/ui";

export interface SuratTugas {
  pdf_url: string | null;
  docx_url: string | null;
}

const tautan = "inline-flex min-h-11 items-center font-medium text-blue-700 underline";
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
  const [pilih, setPilih] = useState<string[]>([]);
  const tutup = useLapis(true, () => tutup(onTutup));
  // Urutan cetak mengikuti urutan daftar. Bisa dicentang bila file sudah ada atau masih bisa dibuat.
  const bisa = (k: string) => (k === "SURAT_TUGAS" ? !!surat_tugas?.pdf_url : !terkunci[k] || dokumen.some((d) => d.kode_template === k && d.pdf_url));
  const kirim = [...KODE_SPJ_AKTIF, "SURAT_TUGAS"].filter((k) => pilih.includes(k) && bisa(k));
  const ganti = (k: string, ya: boolean) => setPilih((p) => (ya ? [...p, k] : p.filter((x) => x !== k)));

  return (
    <Dialog judul={judul} maks="max-w-xl" onTutup={() => tutup(onTutup)}>
      <p className="text-xs text-slate-500">Centang dokumen yang akan dicetak. Yang belum ada dibuat dulu.</p>
      <ul className="mt-2 divide-y divide-slate-100">
        {KODE_SPJ_AKTIF.map((k) => {
          const d = dokumen.find((x) => x.kode_template === k);
          const alasan = terkunci[k];
          return (
            <li key={k} className="py-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="flex min-h-11 flex-1 cursor-pointer items-center gap-3">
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
              {d?.usang && <p className="mt-1 pl-6 text-xs text-amber-800">File lama: laporan, nomor SPD, atau surat tugas diubah setelah file dibuat.</p>}
              {alasan && <p className="mt-1 pl-6 text-xs text-amber-800">{alasan}</p>}
            </li>
          );
        })}
        <li className="flex flex-wrap items-center justify-between gap-2 py-2">
          <label className="flex min-h-11 flex-1 cursor-pointer items-center gap-3">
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
      <div className="sticky -bottom-5 -mx-5 -mb-5 mt-3 flex justify-end gap-2 border-t border-slate-200 bg-white p-4">
        <button type="button" onClick={() => tutup(onTutup)} className="ui-btn ui-btn-sekunder min-h-11">Tutup</button>
        <button type="button" disabled={kirim.length === 0} onClick={() => tutup(() => onCetak(kirim))} className="ui-btn ui-btn-utama min-h-11">
          Cetak terpilih ({kirim.length})
        </button>
      </div>
    </Dialog>
  );
}
