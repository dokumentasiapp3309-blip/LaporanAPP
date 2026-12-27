"use client";
// FD.4 — daftar Surat Tugas milik sendiri (buka PDF/DOCX yang sudah dibuat pengelola). Tidak tampil bila belum ada.
import { useEffect, useState } from "react";
import { formatTanggalKegiatan } from "@/lib/format-tanggal";

interface Item {
  st_id: string;
  nama_kegiatan: string;
  no_surat: string;
  tgl_surat: string;
  lampiran: boolean;
  pdf_url: string | null;
  docx_url: string | null;
}

export default function SuratTugasSaya() {
  const [items, setItems] = useState<Item[]>([]);
  const [galat, setGalat] = useState("");
  const [ulang, setUlang] = useState(0);

  useEffect(() => {
    let batal = false;
    (async () => {
      try {
        const r = await fetch("/api/petugas/surat-tugas", { cache: "no-store" });
        const j = await r.json().catch(() => null);
        if (batal) return;
        if (!r.ok) setGalat(j?.error ?? "Gagal memuat Surat Tugas.");
        else {
          setGalat("");
          setItems((j?.items as Item[]) ?? []);
        }
      } catch {
        if (!batal) setGalat("Gagal memuat Surat Tugas. Periksa koneksi Anda.");
      }
    })();
    return () => {
      batal = true;
    };
  }, [ulang]);

  if (galat)
    return (
      <div role="alert" className="flex flex-wrap items-center gap-2 rounded-xl bg-red-50 p-3 text-sm text-red-700">
        <span>{galat}</span>
        <button type="button" onClick={() => setUlang((n) => n + 1)} className="ui-btn ui-btn-sekunder min-h-11">Coba lagi</button>
      </div>
    );
  if (items.length === 0) return null;

  return (
    <details className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm lg:col-span-2">
      <summary className="cursor-pointer text-sm font-semibold text-slate-900">Surat Tugas Saya, 3 bulan terakhir ({items.length})</summary>
      <ul className="mt-2 divide-y divide-slate-100">
        {items.map((s) => (
          <li key={s.st_id} className="flex flex-wrap items-center justify-between gap-2 py-3">
            <div className="min-w-0">
              <p className="text-sm font-medium text-slate-900">{s.nama_kegiatan}</p>
              <p className="break-words text-xs text-slate-500">
                {s.no_surat} · {formatTanggalKegiatan(s.tgl_surat, s.tgl_surat)}
                {s.lampiran ? " · Lampiran" : ""}
              </p>
            </div>
            <div className="flex gap-2 text-sm font-medium">
              {s.pdf_url && <a href={s.pdf_url} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center rounded-lg bg-blue-600 px-4 text-white">PDF</a>}
              {s.docx_url && <a href={s.docx_url} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center rounded-lg border border-slate-300 px-4 text-slate-700">DOCX</a>}
            </div>
          </li>
        ))}
      </ul>
    </details>
  );
}
