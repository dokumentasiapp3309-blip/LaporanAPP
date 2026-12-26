"use client";

import { useEffect, useRef, useState } from "react";
import FotoThumb from "../FotoThumb";
import PilihCari from "@/components/PilihCari";
import { Skeleton, Spinner, toast } from "@/components/umpan-balik";
import { FOTO_PER_ZIP, bersih, unduhSemua, type FotoUnduh } from "./unduh";

/** 16.5 — 10 foto per halaman (5 x 2; HP 2 kolom), filter pengawas/petugas. 16.6: unduh semua foto (ZIP). */

interface Pilihan {
  id: string;
  nama: string;
}
interface Data {
  /** Foto sampel membawa responden/nks/ruta; dokumentasi umum membawa kategori/keterangan. */
  items: { foto_id: string; drive_url: string | null; thumb_url: string; uploaded_at: string | null; responden?: string; nks?: string | null; ruta?: string | null; kategori?: string; keterangan?: string; petugas: string }[];
  kategori: Pilihan[];
  total: number;
  page: number;
  pageSize: number;
  pengawas: Pilihan[];
  petugas: Pilihan[];
}

const INPUT = "min-h-11 w-full rounded-lg border border-gray-300 bg-white px-3 text-sm text-gray-900 sm:min-h-9";
const TOMBOL = "ui-btn ui-btn-sekunder min-h-11 sm:min-h-9";

const waktu = (v: string | null) =>
  v ? new Date(v).toLocaleString("id-ID", { timeZone: "Asia/Jakarta", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "";

export default function GaleriClient({ kegiatanId, namaKegiatan }: { kegiatanId: string; namaKegiatan: string }) {
  const [data, setData] = useState<Data | null>(null);
  const [jenis, setJenis] = useState("");
  const [kategori, setKategori] = useState("");
  const [pengawas, setPengawas] = useState("");
  const [petugas, setPetugas] = useState("");
  const [page, setPage] = useState(1);
  const [muat, setMuat] = useState(true);
  const [galat, setGalat] = useState<string | null>(null);

  useEffect(() => {
    let batal = false;
    const p = new URLSearchParams({ page: String(page) });
    if (jenis) p.set("jenis", jenis);
    if (kategori) p.set("kategori", kategori);
    if (pengawas) p.set("pengawas", pengawas);
    if (petugas) p.set("petugas", petugas);
    setMuat(true);
    (async () => {
      try {
        const res = await fetch(`/api/kegiatan/${kegiatanId}/galeri?${p.toString()}`, { cache: "no-store" });
        const j = await res.json().catch(() => null);
        if (batal) return;
        if (!res.ok || !j) setGalat(j?.error ?? "Gagal memuat galeri.");
        else {
          setData(j as Data);
          setGalat(null);
        }
      } catch {
        if (!batal) setGalat("Gagal memuat galeri.");
      }
      if (!batal) setMuat(false);
    })();
    return () => {
      batal = true;
    };
  }, [kegiatanId, page, jenis, kategori, pengawas, petugas]);

  const [unduh, setUnduh] = useState<{ selesai: number; total: number } | null>(null);
  const [pesanUnduh, setPesanUnduh] = useState<string | null>(null);
  const pembatal = useRef<AbortController | null>(null);
  // Keluar halaman saat mengunduh: hentikan.
  useEffect(() => () => pembatal.current?.abort(), []);

  async function mulaiUnduh() {
    const ac = new AbortController();
    pembatal.current = ac;
    setPesanUnduh(null);
    setUnduh({ selesai: 0, total: 0 });
    try {
      const res = await fetch(`/api/kegiatan/${kegiatanId}/galeri?semua=1`, { cache: "no-store", signal: ac.signal });
      const j = await res.json().catch(() => null);
      if (!res.ok || !j) throw new Error(j?.error ?? "Gagal memuat daftar foto.");
      const items = j.items as FotoUnduh[];
      if (items.length === 0) setPesanUnduh("Belum ada foto untuk diunduh.");
      else {
        setUnduh({ selesai: 0, total: items.length });
        const gagal = await unduhSemua(items, bersih(`Foto ${namaKegiatan}`), ac.signal, (n) => setUnduh({ selesai: n, total: items.length }));
        setPesanUnduh(
          gagal.length
            ? `${items.length - gagal.length} dari ${items.length} foto terunduh. ${gagal.length} gagal (daftarnya di gagal.txt dalam ZIP); coba unduh lagi.`
            : `${items.length} foto terunduh.`,
        );
        if (!gagal.length) toast(`${items.length} foto terunduh`);
      }
    } catch (e) {
      setPesanUnduh(ac.signal.aborted ? "Unduhan dibatalkan." : e instanceof Error ? e.message : "Unduhan gagal.");
    }
    setUnduh(null);
  }

  const halaman = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return (
    <section className="mt-4 rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-center gap-2">
        <select
          aria-label="Jenis foto"
          value={jenis}
          onChange={(e) => {
            setJenis(e.target.value);
            setKategori("");
            setPengawas("");
            setPetugas("");
            setPage(1);
          }}
          className={`${INPUT} sm:w-40`}
        >
          <option value="">Semua foto</option>
          <option value="sampel">Sampel</option>
          <option value="umum">Umum</option>
        </select>
        {jenis === "umum" && (
          <select
            aria-label="Kategori"
            value={kategori}
            onChange={(e) => {
              setKategori(e.target.value);
              setPengawas("");
              setPetugas("");
              setPage(1);
            }}
            className={`${INPUT} sm:w-52`}
          >
            <option value="">Semua kategori</option>
            {data?.kategori.map((k) => (
              <option key={k.id} value={k.id}>{k.nama}</option>
            ))}
          </select>
        )}
        <div className="w-full sm:w-64">
          <PilihCari
              label="Filter pengawas"
              value={pengawas}
              onChange={(v) => {
                setPengawas(v);
                setPetugas("");
                setPage(1);
              }}
              kosong="Semua pengawas"
              opsi={(data?.pengawas ?? []).map((x) => ({ value: x.id, label: x.nama }))}
              className={INPUT}
            />
        </div>
        <div className="w-full sm:w-64">
          <PilihCari
            label="Filter petugas"
            value={petugas}
            onChange={(v) => {
              setPetugas(v);
              setPage(1);
            }}
            kosong="Semua petugas"
            opsi={(data?.petugas ?? []).map((x) => ({ value: x.id, label: x.nama }))}
            className={INPUT}
          />
        </div>
        {data && <span className="text-xs text-gray-500">{data.total} foto</span>}
        {unduh ? (
          <button type="button" onClick={() => pembatal.current?.abort()} className={`${TOMBOL} ml-auto`}>
            Batalkan unduhan
          </button>
        ) : (
          <button type="button" onClick={() => void mulaiUnduh()} className="ui-btn ui-btn-utama ml-auto min-h-11 sm:min-h-9">
            Unduh semua foto
          </button>
        )}
      </div>

      {unduh && (
        <div className="mt-3 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-800" role="status">
          <p>
            {unduh.total ? `Mengunduh ${unduh.selesai} / ${unduh.total} foto.` : "Menyiapkan daftar foto…"} Jangan tutup halaman ini.
            {unduh.total > FOTO_PER_ZIP ? ` Hasilnya ${Math.ceil(unduh.total / FOTO_PER_ZIP)} file ZIP; izinkan bila browser bertanya.` : ""}
          </p>
          <progress className="mt-1.5 h-2 w-full" value={unduh.selesai} max={unduh.total || 1} />
        </div>
      )}
      {pesanUnduh && <p className="mt-3 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-xs text-gray-700">{pesanUnduh}</p>}

      {galat && <p className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{galat}</p>}
      {!data && !galat && <Skeleton baris={6} />}
      {data && muat && <p role="status" className="mt-3 flex items-center gap-2 text-sm text-gray-600"><Spinner /> Memuat foto…</p>}
      {data && data.total === 0 && <p className="mt-3 rounded-lg border border-dashed border-gray-300 bg-gray-50 p-6 text-center text-sm text-gray-500">Belum ada foto.</p>}

      {data && (
        <ul className={`mt-3 grid grid-cols-2 gap-3 sm:grid-cols-5 ${muat ? "opacity-60" : ""}`}>
          {data.items.map((f) => (
            <li key={f.foto_id} className="overflow-hidden rounded-lg border border-gray-200">
              <FotoThumb thumbUrl={f.thumb_url} fileUrl={f.drive_url} alt={`Foto ${f.keterangan ?? f.responden}`} label="Foto" />
              <div className="space-y-0.5 p-2 text-[11px] leading-tight text-gray-500">
                <p className="truncate text-xs font-medium text-gray-900">{f.kategori ?? f.responden}</p>
                {f.keterangan && <p className="break-words text-gray-700">{f.keterangan}</p>}
                <p className="truncate">{f.petugas}</p>
                <p className="truncate">{[f.nks ? `NKS ${f.nks}` : "", f.ruta ? `Ruta ${f.ruta}` : ""].filter(Boolean).join(" · ")}</p>
                <p>{waktu(f.uploaded_at)}</p>
              </div>
            </li>
          ))}
        </ul>
      )}

      {data && halaman > 1 && (
        <div className="mt-4 flex items-center justify-between gap-2 text-xs text-gray-600">
          <span>
            Halaman {data.page} / {halaman}
          </span>
          <span className="flex gap-2">
            <button type="button" disabled={muat || data.page <= 1} onClick={() => setPage(data.page - 1)} className={TOMBOL}>
              Sebelumnya
            </button>
            <button type="button" disabled={muat || data.page >= halaman} onClick={() => setPage(data.page + 1)} className={TOMBOL}>
              Berikutnya
            </button>
          </span>
        </div>
      )}
    </section>
  );
}
