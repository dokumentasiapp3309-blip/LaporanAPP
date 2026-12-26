"use client";
/** PL.2/PL.6 — Bukti pulsa milik sendiri: pilih -> pratinjau -> Kirim. Tidak tampil bila bukan penerima. */
import { useCallback, useEffect, useState } from "react";
import FotoThumb from "@/app/(main)/kegiatan/[id]/FotoThumb";
import { siapkanFotoSampel } from "@/lib/foto-client";
import { PERISTIWA_PULSA } from "./usePulsa";
import { MemuatPanel, ProgressUpload, Sibuk, toast } from "@/components/umpan-balik";
import { uploadXhr } from "@/lib/uploadXhr";

interface Foto { bukti_id: string; urutan: number; drive_url: string; thumb_url: string }
interface Data { saya: Record<string, { wajib: boolean; foto: Foto[] }>; maks?: number; arsip?: boolean }

const NAMA: Record<string, string> = { PELATIHAN: "Pulsa pelatihan", LAPANGAN: "Pulsa lapangan" };

export default function PulsaKartu({ kegiatanId, judul, nama, hanyaTermin }: { kegiatanId: string; judul?: string; nama?: string; hanyaTermin?: string[] }) {
  const [data, setData] = useState<Data | null>(null);
  const [sibuk, setSibuk] = useState("");
  const [galat, setGalat] = useState("");
  const [unggah, setUnggah] = useState<{ nama: string; persen: number } | null>(null);
  const [antre, setAntre] = useState<Record<string, { file: File; pratinjau: string }[]>>({});
  const adaAntre = Object.values(antre).some((a) => a.length);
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

  // Hanya dipegang di HP sampai "Kirim" ditekan.
  useEffect(() => {
    if (!adaAntre) return;
    const cegah = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", cegah);
    return () => window.removeEventListener("beforeunload", cegah);
  }, [adaAntre]);

  function pilih(termin: string, files: File[], sisa: number) {
    setGalat(files.length > sisa ? `Hanya ${sisa} foto lagi yang bisa dipilih.` : "");
    const baru = files.slice(0, sisa).map((file) => ({ file, pratinjau: URL.createObjectURL(file) }));
    setAntre((a) => ({ ...a, [termin]: [...(a[termin] ?? []), ...baru] }));
  }

  function buang(termin: string, pratinjau: string) {
    URL.revokeObjectURL(pratinjau);
    setAntre((a) => ({ ...a, [termin]: (a[termin] ?? []).filter((x) => x.pratinjau !== pratinjau) }));
  }

  /** Satu per satu; yang gagal tetap di pratinjau, yang berhasil tidak dikirim ulang. */
  async function kirim(termin: string) {
    setSibuk(termin);
    setGalat("");
    let gagal = "";
    let terkirim = 0;
    const daftar = antre[termin] ?? [];
    for (const [i, item] of daftar.entries()) {
      try {
        const form = new FormData();
        form.set("termin", termin);
        form.set("file", await siapkanFotoSampel(item.file));
        const label = `foto ${i + 1} dari ${daftar.length}`;
        setUnggah({ nama: label, persen: 0 });
        const r = await uploadXhr(url, form, (persen) => setUnggah({ nama: label, persen }));
        const j = (await r.json().catch(() => null)) as { error?: string } | null;
        if (!r.ok) throw new Error(j?.error ?? "Gagal mengirim. Coba foto yang lebih kecil.");
        buang(termin, item.pratinjau);
        terkirim++;
      } catch (e) {
        gagal = e instanceof TypeError ? "Gagal mengirim. Periksa koneksi Anda." : (e as Error).message;
      }
    }
    await muat();
    // Daftar di halaman Pulsa baru disegarkan bila semua terkirim, agar pratinjau yang gagal tidak hilang.
    setUnggah(null);
    const sasaran = `${(NAMA[termin] ?? termin).toLowerCase()}${nama ?? judul ? ` · ${nama ?? judul}` : ""}`;
    if (terkirim) toast(`Bukti ${sasaran} terkirim (${terkirim} foto).`);
    if (gagal) toast(`Bukti ${sasaran}: ${gagal}`, { gagal: true });
    if (gagal) setGalat(gagal);
    else window.dispatchEvent(new Event(PERISTIWA_PULSA));
    setSibuk("");
  }

  if (!data && !galat) return <MemuatPanel nama="bukti pulsa" baris={2} />;

  const termin = Object.entries(data?.saya ?? {}).filter(([t, v]) => (v.wajib || v.foto.length) && (!hanyaTermin || hanyaTermin.includes(t)));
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
          {(antre[t]?.length ?? 0) > 0 && (
            <div className="space-y-2 rounded-xl border border-dashed border-amber-400 bg-amber-50 p-2.5">
              <p className="text-xs font-semibold text-amber-900">Belum dikirim</p>
              <div className="grid grid-cols-3 gap-2">
                {antre[t].map((x, i) => (
                  <div key={x.pratinjau} className="space-y-1">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={x.pratinjau} alt={`Pratinjau ${i + 1}`} className="aspect-square w-full rounded-lg border border-slate-200 bg-white object-contain" />
                    <button type="button" disabled={!!sibuk} onClick={() => buang(t, x.pratinjau)} className="min-h-11 w-full rounded-lg border border-red-200 bg-white text-xs font-medium text-red-700 disabled:opacity-50">
                      Hapus
                    </button>
                  </div>
                ))}
              </div>
              <p className="text-xs text-amber-900">Setelah dikirim, foto tidak bisa dihapus sendiri.</p>
              <button type="button" disabled={!!sibuk} onClick={() => void kirim(t)} className="w-full rounded-xl bg-blue-600 px-3 py-2.5 text-sm font-semibold text-white disabled:opacity-60">
                {sibuk === t ? <Sibuk>Mengirim…</Sibuk> : `Kirim (${antre[t].length})`}
              </button>
            </div>
          )}
          {v.wajib && !data?.arsip && v.foto.length + (antre[t]?.length ?? 0) < maks && (
            <label className="block cursor-pointer rounded-xl border border-blue-600 px-3 py-2.5 text-center text-sm font-semibold text-blue-700 focus-within:ring-2 focus-within:ring-blue-300">
              Pilih foto
              <input
                type="file"
                accept="image/jpeg,image/png"
                multiple
                className="sr-only"
                disabled={!!sibuk}
                onChange={(e) => {
                  const files = Array.from(e.target.files ?? []);
                  e.target.value = "";
                  if (files.length) pilih(t, files, maks - v.foto.length - (antre[t]?.length ?? 0));
                }}
              />
            </label>
          )}
        </div>
      ))}
      {galat && <p role="alert" className="text-sm text-red-700">{galat}</p>}
      {unggah && <ProgressUpload nama={unggah.nama} persen={unggah.persen} />}
    </section>
  );
}
