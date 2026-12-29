"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { siapkanFotoSampel } from "@/lib/foto-client";
import FotoThumb from "./FotoThumb";
import { konfirmasi, toast, MemuatPanel, Sibuk, ProgressUpload } from "@/components/umpan-balik";
import { uploadXhr } from "@/lib/uploadXhr";
import { KeadaanGagal } from "@/components/ui";
import { FOTO_MAKS_BYTE, FOTO_MAKS_PER_SAMPEL, periksaFileFoto } from "@/lib/sampel-foto";

/**
 * P5.2 — Foto satu sampel: daftar thumbnail, ambil dari kamera (<input capture>) / galeri, hapus.
 * Dipakai `SampelTugasPanel` (desktop) dan `(mobile)/petugas/[id]/page.tsx`. API: `/api/kegiatan/[id]/sampel/foto`.
 * Foto dikompres di browser (lib/foto-client.ts) lalu diunggah BERURUTAN (pola P3.2: folder Drive tidak atomik).
 * `onJumlah(n)` dipanggil tiap jumlah foto diketahui/berubah agar pemanggil bisa membuka tombol "Simpan: Berhasil".
 */

interface Foto {
  foto_id: string;
  drive_url: string | null;
  thumb_url: string | null;
  uploaded_at: string | null;
}

interface Props {
  kegiatanId: string;
  sampelId: string;
  /** false = hanya-lihat (Pengawas / kegiatan ARSIP): tombol unggah & hapus disembunyikan. */
  bisaUbah: boolean;
  /** true = tombol besar untuk layar sentuh (tampilan mobile). */
  besar?: boolean;
  onJumlah?: (n: number) => void;
  /** true selama foto diunggah/dihapus, agar pemanggil tidak menutup panel. */
  onSibuk?: (sibuk: boolean) => void;
}

export default function SampelFotoPanel({ kegiatanId, sampelId, bisaUbah, besar, onJumlah, onSibuk }: Props) {
  const base = `/api/kegiatan/${kegiatanId}/sampel/foto`;
  const [items, setItems] = useState<Foto[]>([]);
  const [maks, setMaks] = useState(FOTO_MAKS_PER_SAMPEL);
  const [bisaDiubah, setBisaDiubah] = useState(bisaUbah);
  const [muat, setMuat] = useState(true);
  const [proses, setProses] = useState<string | null>(null);
  const [galat, setGalat] = useState<string | null>(null);
  const [galatMuat, setGalatMuat] = useState<string | null>(null);
  const [naik, setNaik] = useState<{ nama: string; persen: number } | null>(null);
  const kameraRef = useRef<HTMLInputElement>(null);
  const galeriRef = useRef<HTMLInputElement>(null);
  const onJumlahRef = useRef(onJumlah);
  onJumlahRef.current = onJumlah;

  const muatFoto = useCallback(async () => {
    try {
      const res = await fetch(`${base}?sampel_id=${sampelId}`, { cache: "no-store" });
      const j = await res.json().catch(() => null);
      if (!res.ok || !j) {
        setGalatMuat(j?.error ?? "Gagal memuat foto.");
        return;
      }
      const daftar = (j.items as Foto[]) ?? [];
      setItems(daftar);
      setMaks(Number(j.maks) || FOTO_MAKS_PER_SAMPEL);
      setBisaDiubah(!!j.bisa_ubah && bisaUbah);
      setGalatMuat(null);
      onJumlahRef.current?.(daftar.length);
    } catch {
      setGalatMuat("Gagal memuat foto. Periksa koneksi Anda.");
    } finally {
      setMuat(false);
    }
  }, [base, sampelId, bisaUbah]);

  useEffect(() => {
    void muatFoto();
  }, [muatFoto]);

  const onSibukRef = useRef(onSibuk);
  onSibukRef.current = onSibuk;
  useEffect(() => {
    onSibukRef.current?.(!!proses);
    return () => onSibukRef.current?.(false);
  }, [proses]);

  async function unggah(daftar: FileList | null) {
    const files = daftar ? Array.from(daftar) : [];
    if (files.length === 0) return;
    // Dikosongkan sejak awal agar berkas yang sama bisa dipilih lagi.
    if (kameraRef.current) kameraRef.current.value = "";
    if (galeriRef.current) galeriRef.current.value = "";
    if (items.length + files.length > maks) {
      setGalat(`Maksimal ${maks} foto per sampel (sudah ada ${items.length}).`);
      return;
    }
    setGalat(null);
    let gagal: string | null = null;
    let masuk = 0;
    for (let n = 0; n < files.length; n++) {
      const label = files.length > 1 ? ` ${n + 1}/${files.length}` : "";
      try {
        setProses(`Mengompres foto${label}…`);
        const siap = await siapkanFotoSampel(files[n]);
        const pesanLokal = periksaFileFoto(siap.name, siap.size);
        if (pesanLokal) {
          gagal = pesanLokal;
          break;
        }
        setProses(`Mengunggah foto${label}…`);
        const fd = new FormData();
        fd.append("sampel_id", sampelId);
        fd.append("file", siap);
        const res = await uploadXhr(base, fd, (persen) => setNaik({ nama: `foto${label}`, persen }));
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const j: any = await res.json().catch(() => null);
        if (!res.ok || !j?.ok) {
          gagal = j?.error ?? (res.status === 413 ? `Foto terlalu besar (maks ${Math.round(FOTO_MAKS_BYTE / 1048576)} MB).` : "Foto gagal diunggah.");
          break;
        }
        masuk++;
      } catch (e) {
        gagal = e instanceof Error && e.message ? e.message : "Foto gagal diunggah. Periksa koneksi lalu coba lagi.";
        break;
      }
    }
    setProses(null);
    setNaik(null);
    await muatFoto();
    if (gagal) setGalat(files.length > 1 ? `${masuk} dari ${files.length} foto terunggah, sisanya dibatalkan. ${gagal}` : gagal);
    else toast(`${files.length} foto diunggah`);
  }

  async function hapus(f: Foto) {
    if (!(await konfirmasi({ judul: "Hapus foto ini?", labelYa: "Hapus", bahaya: true }))) return;
    setProses("Menghapus foto…");
    setGalat(null);
    try {
      const res = await fetch(`${base}?foto_id=${f.foto_id}`, { method: "DELETE" });
      const j = await res.json().catch(() => null);
      if (!res.ok || !j?.ok) setGalat(j?.error ?? "Foto gagal dihapus.");
      else toast("Foto dihapus");
    } catch {
      setGalat("Foto gagal dihapus. Periksa koneksi lalu coba lagi.");
    }
    setProses(null);
    await muatFoto();
  }

  const penuh = items.length >= maks;
  const tombol = besar ? "min-h-11 rounded-xl px-4 text-sm font-semibold" : "rounded-lg px-3 py-1 text-xs font-medium";

  return (
    <div className="space-y-2">
      <p className={`${besar ? "text-sm" : "text-xs"} font-medium text-slate-700`}>
        Foto sampel{galatMuat ? "" : ` (${items.length} / ${maks})`}
      </p>
      {muat && <MemuatPanel nama="foto" baris={2} />}
      {naik && <ProgressUpload nama={naik.nama} persen={naik.persen} />}
      {galatMuat && (
        <KeadaanGagal
          pesan={galatMuat}
          onCobaLagi={() => {
            setMuat(true);
            void muatFoto();
          }}
        />
      )}
      {!muat && !galatMuat && items.length === 0 && <p className="text-xs text-slate-500">Belum ada foto.</p>}

      {items.length > 0 && (
        <ul className="grid grid-cols-3 gap-2">
          {items.map((f, n) => (
            <li key={f.foto_id} className="relative overflow-hidden rounded-lg border border-slate-200 bg-white">
              <FotoThumb thumbUrl={f.thumb_url} fileUrl={f.drive_url} alt={`Foto sampel ${n + 1}`} label={`Foto ${n + 1}`} />
              {bisaDiubah && (
                <button
                  type="button"
                  disabled={!!proses}
                  onClick={() => void hapus(f)}
                  aria-label={`Hapus foto ${n + 1}`}
                  className="absolute right-1 top-1 flex h-11 w-11 items-center sm:h-8 sm:w-8 justify-center rounded-full bg-black/60 text-sm text-white disabled:opacity-50"
                >
                  ×
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      {bisaDiubah && !muat && !galatMuat && (
        <div className="flex flex-wrap gap-2">
          <input ref={kameraRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => void unggah(e.target.files)} />
          <input ref={galeriRef} type="file" accept="image/jpeg,image/png" multiple className="hidden" onChange={(e) => void unggah(e.target.files)} />
          <button type="button" disabled={!!proses || penuh} onClick={() => kameraRef.current?.click()} className={`${tombol} bg-blue-600 text-white disabled:opacity-50`}>
            Ambil foto
          </button>
          <button type="button" disabled={!!proses || penuh} onClick={() => galeriRef.current?.click()} className={`${tombol} border border-slate-300 bg-white text-slate-700 disabled:opacity-50`}>
            Pilih dari galeri
          </button>
        </div>
      )}
      {proses && (
        <p className="text-xs text-blue-700">
          <Sibuk>{proses}</Sibuk>
        </p>
      )}
      {galat && (
        <p role="alert" className="rounded-lg bg-red-50 p-2 text-xs text-red-700">
          {galat}
        </p>
      )}
    </div>
  );
}