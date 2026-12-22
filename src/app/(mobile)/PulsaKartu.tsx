"use client";
/** PL.2 — Kartu unggah bukti pulsa milik sendiri. Tidak tampil bila bukan penerima. */
import { useCallback, useEffect, useState } from "react";
import FotoThumb from "@/app/(main)/kegiatan/[id]/FotoThumb";
import { siapkanFotoSampel } from "@/lib/foto-client";

interface Foto { bukti_id: string; urutan: number; drive_url: string; thumb_url: string }
interface Data { saya: Record<string, { wajib: boolean; foto: Foto[] }>; maks?: number; arsip?: boolean }

const NAMA: Record<string, string> = { PELATIHAN: "Pulsa pelatihan", LAPANGAN: "Pulsa lapangan" };

export default function PulsaKartu({ kegiatanId, judul }: { kegiatanId: string; judul?: string }) {
  const [data, setData] = useState<Data | null>(null);
  const [sibuk, setSibuk] = useState("");
  const [galat, setGalat] = useState("");
  const url = `/api/kegiatan/${kegiatanId}/pulsa`;

  const muat = useCallback(async () => {
    try {
      const r = await fetch(`${url}?saya=1`, { cache: "no-store" });
      if (!r.ok) throw new Error();
      setData(await r.json());
    } catch {
      setGalat("Gagal memuat bukti pulsa. Muat ulang halaman.");
    }
  }, [url]);

  useEffect(() => {
    void muat();
  }, [muat]);

  async function unggah(termin: string, file: File) {
    setSibuk(termin);
    setGalat("");
    try {
      const form = new FormData();
      form.set("termin", termin);
      form.set("file", await siapkanFotoSampel(file));
      const r = await fetch(url, { method: "POST", body: form });
      const j = await r.json().catch(() => null);
      if (!r.ok) throw new Error(j?.error ?? "Gagal mengunggah. Coba foto yang lebih kecil.");
      await muat();
    } catch (e) {
      setGalat(e instanceof TypeError ? "Gagal mengunggah. Periksa koneksi Anda." : (e as Error).message);
    } finally {
      setSibuk("");
    }
  }

  const termin = Object.entries(data?.saya ?? {}).filter(([, v]) => v.wajib || v.foto.length);
  if (!termin.length) return galat ? <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{galat}</p> : null;
  const maks = data?.maks ?? 3;

  return (
    <section className="space-y-3 rounded-2xl border border-slate-200 bg-white px-3.5 py-3 shadow-sm">
      <h2 className="text-sm font-bold text-slate-900">Bukti transfer pulsa{judul ? ` · ${judul}` : ""}</h2>
      {termin.map(([t, v]) => (
        <div key={t} className="space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-slate-700">{NAMA[t] ?? t}</span>
            <span className={v.foto.length ? "font-semibold text-emerald-700" : "font-semibold text-amber-700"}>
              {v.foto.length ? `Sudah (${v.foto.length}/${maks})` : "Belum diunggah"}
            </span>
          </div>
          {v.foto.length > 0 && (
            <div className="grid grid-cols-3 gap-2">
              {v.foto.map((f) => (
                <FotoThumb key={f.bukti_id} thumbUrl={f.thumb_url} fileUrl={f.drive_url} alt={`Bukti ${NAMA[t]} ${f.urutan}`} label={`Foto ${f.urutan}`} />
              ))}
            </div>
          )}
          {v.wajib && !data?.arsip && v.foto.length < maks && (
            <label className="block cursor-pointer rounded-xl bg-blue-600 px-3 py-2.5 text-center text-sm font-semibold text-white focus-within:ring-2 focus-within:ring-blue-300">
              {sibuk === t ? "Mengunggah…" : "Unggah bukti"}
              <input
                type="file"
                accept="image/jpeg,image/png"
                className="sr-only"
                disabled={!!sibuk}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = "";
                  if (f) void unggah(t, f);
                }}
              />
            </label>
          )}
        </div>
      ))}
      {galat && <p role="alert" className="text-sm text-red-700">{galat}</p>}
    </section>
  );
}
