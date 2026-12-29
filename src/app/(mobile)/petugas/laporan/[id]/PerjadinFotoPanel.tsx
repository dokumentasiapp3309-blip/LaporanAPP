"use client";
// P6.1 — Foto dokumentasi laporan perjadin (maks 5): ambil foto kamera / galeri, kompres di browser, unggah berurutan.
// g2 — Thumbnail memakai FotoThumb (lazy, antrean, retry 429, fallback "Buka foto").
import { useCallback, useEffect, useRef, useState } from "react";
import { siapkanFotoSampel } from "@/lib/foto-client";
import { ProgressUpload, Sibuk, konfirmasi, toast } from "@/components/umpan-balik";
import { MIN_FOTO_PERJADIN } from "@/lib/perjadin";
import { uploadXhr } from "@/lib/uploadXhr";
import FotoThumb from "@/app/(main)/kegiatan/[id]/FotoThumb";

interface Foto {
  foto_id: string;
  urutan: number;
  thumb_url: string;
  drive_url: string;
}

export default function PerjadinFotoPanel({
  kegiatanId,
  perjadinId,
  bisaUbah,
  onJumlah,
  onSibuk,
}: {
  kegiatanId: string;
  perjadinId: string;
  bisaUbah: boolean;
  onJumlah?: (n: number) => void;
  /** true selama unggah/hapus: induk mengunci navigasi. */
  onSibuk?: (sibuk: boolean) => void;
}) {
  const [items, setItems] = useState<Foto[]>([]);
  const [maks, setMaks] = useState(5);
  const [galat, setGalat] = useState("");
  const [termuat, setTermuat] = useState(false);
  const [galatMuat, setGalatMuat] = useState("");
  const [sibuk, setSibuk] = useState(false);
  const [naik, setNaik] = useState<{ nama: string; persen: number } | null>(null);
  const kamera = useRef<HTMLInputElement>(null);
  const galeri = useRef<HTMLInputElement>(null);
  const dasar = `/api/kegiatan/${kegiatanId}/perjadin/foto`;

  const muat = useCallback(async () => {
    try {
      const r = await fetch(`${dasar}?perjadin_id=${perjadinId}`, { cache: "no-store" });
      const j = await r.json();
      if (!r.ok) {
        setGalatMuat(j?.error ?? "Gagal memuat foto.");
        return;
      }
      setGalatMuat("");
      setTermuat(true);
      setItems(j.items ?? []);
      setMaks(j.maks ?? 5);
      onJumlah?.((j.items ?? []).length);
    } catch {
      setGalatMuat("Gagal memuat foto. Periksa koneksi.");
    }
  }, [dasar, perjadinId, onJumlah]);

  useEffect(() => {
    void muat();
  }, [muat]);

  useEffect(() => {
    onSibuk?.(sibuk);
  }, [sibuk, onSibuk]);

  async function unggah(files: FileList | null) {
    if (!files || files.length === 0) return;
    setGalat("");
    setSibuk(true);
    let sisa = maks - items.length;
    let berhasil = 0;
    try {
      for (const f of Array.from(files)) {
        if (sisa <= 0) {
          setGalat(`Foto maksimal ${maks}.`);
          break;
        }
        const siap = await siapkanFotoSampel(f);
        const fd = new FormData();
        fd.append("file", siap);
        fd.append("perjadin_id", perjadinId);
        const nama = `foto ${items.length + berhasil + 1}`;
        const r = await uploadXhr(dasar, fd, (persen) => setNaik({ nama, persen }));
        const j = (await r.json().catch(() => ({}))) as { error?: string };
        if (!r.ok) {
          setGalat(j?.error ?? "Gagal mengunggah foto.");
          break;
        }
        sisa -= 1;
        berhasil += 1;
      }
    } catch (e) {
      setGalat(e instanceof Error ? e.message : "Gagal mengunggah foto.");
    } finally {
      setNaik(null);
      if (berhasil) toast(`${berhasil} foto terunggah`);
      if (kamera.current) kamera.current.value = "";
      if (galeri.current) galeri.current.value = "";
      await muat();
      setSibuk(false);
    }
  }

  async function hapus(id: string) {
    if (!(await konfirmasi({ judul: "Hapus foto ini?", labelYa: "Hapus", bahaya: true }))) return;
    setSibuk(true);
    setGalat("");
    try {
      const r = await fetch(`${dasar}?foto_id=${id}`, { method: "DELETE" });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) setGalat(j?.error ?? "Gagal menghapus foto.");
      else toast("Foto dihapus");
    } catch {
      setGalat("Gagal menghapus foto. Periksa koneksi.");
    } finally {
      await muat();
      setSibuk(false);
    }
  }

  const penuh = items.length >= maks;
  return (
    <div className="space-y-3">
      <div className="text-sm text-gray-600">
        Foto dokumentasi ({termuat ? `${items.length}/${maks}` : "…"}). Minimal {MIN_FOTO_PERJADIN} foto untuk mengajukan laporan.
      </div>
      {galatMuat && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-red-50 p-3 text-sm text-red-700">
          <span>{galatMuat}</span>
          <button type="button" onClick={() => void muat()} className="min-h-11 font-semibold underline">Coba lagi</button>
        </div>
      )}
      <div className="grid grid-cols-3 gap-2 lg:grid-cols-5">
        {items.map((f) => (
          <div key={f.foto_id} className="relative overflow-hidden rounded-lg border border-gray-200 bg-gray-100">
            <FotoThumb thumbUrl={f.thumb_url} fileUrl={f.drive_url} alt={`Foto ${f.urutan}`} label={`Foto ${f.urutan}`} />
            {bisaUbah && (
              <button
                type="button"
                onClick={() => hapus(f.foto_id)}
                disabled={sibuk}
                className="absolute right-1 top-1 min-h-11 rounded-full bg-black/60 px-3 text-xs font-medium text-white"
                aria-label={`Hapus foto ${f.urutan}`}
              >
                Hapus
              </button>
            )}
          </div>
        ))}
      </div>
      {bisaUbah && (
        <div className="grid grid-cols-2 gap-2 lg:flex">
          <input ref={kamera} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => unggah(e.target.files)} />
          <input ref={galeri} type="file" accept="image/jpeg,image/png" multiple className="hidden" onChange={(e) => unggah(e.target.files)} />
          <button
            type="button"
            disabled={sibuk || penuh || !termuat}
            onClick={() => kamera.current?.click()}
            className="rounded-lg bg-blue-600 px-3 py-3 text-sm font-medium text-white disabled:opacity-50 lg:hidden"
          >
            Ambil foto
          </button>
          <button
            type="button"
            disabled={sibuk || penuh || !termuat}
            onClick={() => galeri.current?.click()}
            className="rounded-lg border border-blue-600 px-3 py-3 text-sm font-medium text-blue-700 disabled:opacity-50"
          >
            <span className="lg:hidden">Pilih dari galeri</span>
            <span className="hidden lg:inline">Pilih foto dari komputer</span>
          </button>
        </div>
      )}
      {naik ? <ProgressUpload {...naik} /> : sibuk && <p className="text-sm text-gray-600"><Sibuk>Memproses…</Sibuk></p>}
      {galat && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{galat}</p>}
    </div>
  );
}