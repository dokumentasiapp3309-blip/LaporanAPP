"use client";
// FD.6B — preview PDF bergantian ("1 dari n") dengan tombol Cetak. Pindah dokumen hanya lewat tombol.
import { useEffect, useRef, useState } from "react";
import { NAMA_SPJ } from "@/lib/spj";
import type { SuratTugas } from "./DokumenLainModal";

const tombol = "rounded-lg border border-slate-300 px-3 py-2 disabled:opacity-50";

export default function PreviewCetakModal({
  url, kode, dokumen, terkunci, surat_tugas, desktop, sibuk, hasil, onBuat, onTutup,
}: {
  url: string;
  kode: string[];
  dokumen: { kode_template: string; pdf_url: string | null; generated_at: string | null; usang?: boolean }[];
  terkunci: Record<string, string>;
  surat_tugas: SuratTugas | null;
  desktop: boolean;
  sibuk: boolean;
  hasil?: { gagal: { kode: string; error: string }[]; peringatan: string[]; galat?: string };
  onBuat: (kode: string[]) => Promise<void>;
  onTutup: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const bingkai = useRef<HTMLIFrameElement>(null);
  const sudahMulai = useRef(false);
  const [i, setI] = useState(0);
  const [pdf, setPdf] = useState<{ kunci: string; src?: string; galat?: string } | null>(null);
  const k = kode[i];
  const d = dokumen.find((x) => x.kode_template === k);
  const st = k === "SURAT_TUGAS";
  const ada = st ? !!surat_tugas?.pdf_url : !!d?.pdf_url;
  const kunci = `${k}|${d?.generated_at ?? ""}`;
  const kini = pdf?.kunci === kunci ? pdf : null;
  const nama = st ? "Surat Tugas" : ((NAMA_SPJ as Record<string, string>)[k] ?? k);
  const galat = hasil?.galat ?? hasil?.gagal.find((g) => g.kode === k)?.error ?? kini?.galat;

  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal();
    if (sudahMulai.current) return;
    sudahMulai.current = true;
    const belum = kode.filter((x) => x !== "SURAT_TUGAS" && !dokumen.some((y) => y.kode_template === x && y.pdf_url));
    if (belum.length) void onBuat(belum);
  }, [kode, dokumen, onBuat]);

  useEffect(() => {
    if (!ada || sibuk) return;
    let batal = false;
    let src = "";
    (async () => {
      try {
        const r = await fetch(url + k, { cache: "no-store" });
        if (!r.ok) throw new Error((await r.json().catch(() => null))?.error ?? "Gagal memuat PDF.");
        const blob = await r.blob();
        if (batal) return;
        src = URL.createObjectURL(blob);
        setPdf({ kunci, src });
      } catch (e) {
        if (!batal) setPdf({ kunci, galat: e instanceof Error ? e.message : "Gagal memuat PDF." });
      }
    })();
    return () => {
      batal = true;
      // Ditunda agar tab baru atau dialog cetak sempat membaca file.
      if (src) setTimeout(() => URL.revokeObjectURL(src), 60_000);
    };
  }, [url, k, kunci, ada, sibuk]);

  function cetakPdf() {
    try {
      bingkai.current?.contentWindow?.focus();
      bingkai.current?.contentWindow?.print();
    } catch {
      window.open(kini?.src, "_blank");
    }
  }

  return (
    <dialog ref={ref} onClose={onTutup} aria-label={`Preview ${nama}`} className="m-auto w-[min(56rem,calc(100%-1rem))] rounded-2xl bg-white p-4 text-sm text-slate-800 shadow-xl backdrop:bg-black/40">
      <h2 className="text-base font-semibold text-slate-900">{nama}{kode.length > 1 ? `, ${i + 1} dari ${kode.length}` : ""}</h2>
      {d?.usang && <p className="text-xs text-amber-800">File lama: laporan atau nomor SPD diubah setelah file dibuat. Tekan Buat ulang.</p>}
      {galat && <p role="alert" className="text-xs text-red-700">{galat}</p>}
      {hasil?.peringatan.map((p) => <p key={p} className="text-xs text-amber-800">{p}</p>)}
      <div className="my-2 flex h-[65vh] items-center justify-center rounded-lg bg-slate-100">
        {!sibuk && kini?.src ? (
          desktop ? <iframe ref={bingkai} src={kini.src} title={nama} className="h-full w-full" /> : <p>Tekan Buka di tab baru untuk melihat PDF.</p>
        ) : (
          <p role="status">{sibuk ? "Membuat dokumen…" : ada ? (kini?.galat ? "PDF tidak dapat ditampilkan." : "Memuat PDF…") : "File belum ada."}</p>
        )}
      </div>
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" onClick={() => ref.current?.close()} className={tombol}>{kode.length > 1 ? "Tutup semua" : "Tutup"}</button>
        {!st && <button type="button" disabled={sibuk || !!terkunci[k]} title={terkunci[k]} onClick={() => void onBuat([k])} className={tombol}>Buat ulang</button>}
        {kini?.src && <a href={kini.src} target="_blank" rel="noreferrer" className={tombol}>Buka di tab baru</a>}
        {desktop && <button type="button" disabled={sibuk || !kini?.src} onClick={cetakPdf} className="rounded-lg bg-blue-600 px-4 py-2 font-medium text-white disabled:opacity-50">Cetak</button>}
        {kode.length > 1 && (
          <button type="button" disabled={sibuk} onClick={() => (i + 1 < kode.length ? setI(i + 1) : ref.current?.close())} className={tombol}>
            {i + 1 < kode.length ? "Berikutnya" : "Selesai"}
          </button>
        )}
      </div>
    </dialog>
  );
}
