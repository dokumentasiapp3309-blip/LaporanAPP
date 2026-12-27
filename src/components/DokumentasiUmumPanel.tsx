"use client";

/**
 * Backlog 21.3 — Dokumentasi umum (foto tanpa sampel). Dipakai halaman HP petugas & pengawas dan tab Lapangan desktop.
 * Tertutup secara bawaan: data baru diambil saat dibuka. Hak diatur server (`/api/kegiatan/[id]/dokumentasi-umum`).
 */
import { useCallback, useEffect, useRef, useState } from "react";
import FotoThumb from "@/app/(main)/kegiatan/[id]/FotoThumb";
import { konfirmasi, toast, MemuatPanel, ProgressUpload, TombolProses } from "@/components/umpan-balik";
import { DOK_UMUM_MAKS_KETERANGAN } from "@/lib/dokumentasi-umum";
import { siapkanFotoSampel } from "@/lib/foto-client";
import { periksaFileFoto } from "@/lib/sampel-foto";
import { uploadXhr } from "@/lib/uploadXhr";

interface Item {
  dok_umum_id: string;
  nama: string;
  kategori: string;
  keterangan: string;
  created_at: string;
  url: string | null;
  thumb_url: string;
  bisa_hapus: boolean;
}
interface Data {
  items: Item[];
  kategori: { kategori_id: string; nama: string; contoh: string[] }[];
  bisa_unggah: boolean;
  jumlah_saya: number;
  maks: number;
  total: number;
}

const KUNCI_KATEGORI = "dok-umum-kategori";
const PER_HALAMAN = 12;
const INPUT = "min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-base sm:text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500";
const tanggal = (iso: string) => new Date(iso).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Jakarta" });

export default function DokumentasiUmumPanel({ kegiatanId }: { kegiatanId: string }) {
  const base = `/api/kegiatan/${kegiatanId}/dokumentasi-umum`;
  const [buka, setBuka] = useState(false);
  const [data, setData] = useState<Data | null>(null);
  const [galat, setGalat] = useState("");
  const [kategoriId, setKategoriId] = useState("");
  const [keterangan, setKeterangan] = useState("");
  const [berkas, setBerkas] = useState<File | null>(null);
  const [sibuk, setSibuk] = useState(false);
  const [persen, setPersen] = useState<number | null>(null);
  const [tampil, setTampil] = useState(PER_HALAMAN);
  const [menghapus, setMenghapus] = useState("");
  const kameraRef = useRef<HTMLInputElement>(null);
  const galeriRef = useRef<HTMLInputElement>(null);

  const muat = useCallback(async () => {
    try {
      const res = await fetch(`${base}?batas=${tampil}`, { cache: "no-store" });
      const j = (await res.json().catch(() => null)) as (Data & { ok?: boolean; error?: string }) | null;
      if (!res.ok || !j?.ok) throw new Error(j?.error ?? "Gagal memuat dokumentasi.");
      setData(j);
      setGalat("");
    } catch (e) {
      setGalat(e instanceof Error ? e.message : "Gagal memuat dokumentasi.");
    }
  }, [base, tampil]);

  useEffect(() => {
    if (buka) void muat();
  }, [buka, muat]);

  // Pilihan terakhir; bila sudah tidak aktif, kembali ke "belum dipilih".
  let tersimpan = "";
  try {
    tersimpan = typeof window === "undefined" ? "" : (localStorage.getItem(KUNCI_KATEGORI) ?? "");
  } catch {
    /* penyimpanan diblokir */
  }
  const kategori = data?.kategori.find((k) => k.kategori_id === (kategoriId || tersimpan));
  const penuh = !!data && data.jumlah_saya >= data.maks;

  function kosongkanBerkas() {
    setBerkas(null);
    if (kameraRef.current) kameraRef.current.value = "";
    if (galeriRef.current) galeriRef.current.value = "";
  }

  async function simpan(e: React.FormEvent) {
    e.preventDefault();
    if (!kategori) return setGalat("Pilih kategori dulu.");
    if (!keterangan.trim()) return setGalat("Isi keterangan foto.");
    if (!berkas) return setGalat("Ambil atau pilih foto dulu.");
    setGalat("");
    setSibuk(true);
    try {
      const siap = await siapkanFotoSampel(berkas);
      const pesan = periksaFileFoto(siap.name, siap.size);
      if (pesan) throw new Error(pesan);
      const fd = new FormData();
      fd.append("kategori_id", kategori.kategori_id);
      fd.append("keterangan", keterangan);
      fd.append("file", siap);
      const res = await uploadXhr(base, fd, setPersen);
      const j = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!res.ok || !j?.ok) throw new Error(j?.error ?? (res.status === 413 ? "Foto terlalu besar." : "Foto gagal diunggah."));
      try {
        localStorage.setItem(KUNCI_KATEGORI, kategori.kategori_id);
      } catch {
        /* penyimpanan diblokir */
      }
      setKategoriId(kategori.kategori_id);
      setKeterangan("");
      kosongkanBerkas();
      toast("Foto diunggah");
      await muat();
    } catch (er) {
      setGalat(er instanceof Error && er.message ? er.message : "Foto gagal diunggah. Periksa koneksi.");
    } finally {
      setPersen(null);
      setSibuk(false);
    }
  }

  async function hapus(f: Item) {
    if (!(await konfirmasi({ judul: "Hapus foto ini?", pesan: f.keterangan, labelYa: "Hapus", bahaya: true }))) return;
    setMenghapus(f.dok_umum_id);
    try {
      const res = await fetch(`${base}?dok_umum_id=${f.dok_umum_id}`, { method: "DELETE" });
      const j = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!res.ok || !j?.ok) return setGalat(j?.error ?? "Foto gagal dihapus.");
      toast("Foto dihapus");
      await muat();
    } catch {
      setGalat("Foto gagal dihapus. Periksa koneksi.");
    } finally {
      setMenghapus("");
    }
  }

  return (
    <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
      <button type="button" onClick={() => setBuka((b) => !b)} aria-expanded={buka} className="flex min-h-11 w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left text-sm font-semibold text-slate-900">
        <span>Dokumentasi Umum</span>
        <span aria-hidden="true">{buka ? "▲" : "▼"}</span>
      </button>

      {buka && (
        <div className="space-y-3 border-t border-slate-100 p-3.5">
          {!data && !galat && <MemuatPanel nama="dokumentasi" baris={2} />}
          {galat && (
            <div role="alert" className="rounded-lg bg-red-50 p-2 text-sm text-red-700">
              {galat}
              {!data && (
                <button type="button" onClick={() => void muat()} className="ml-2 min-h-11 font-semibold underline">Coba lagi</button>
              )}
            </div>
          )}

          {data?.bisa_unggah && (
            <form onSubmit={simpan} className="space-y-2">
              <p className="text-xs text-slate-500">
                Foto Anda: {data.jumlah_saya} dari {data.maks}
              </p>
              {!penuh && (
                <>
                  <label className="block text-sm text-slate-700">
                    Kategori
                    <select value={kategori?.kategori_id ?? ""} onChange={(e) => setKategoriId(e.target.value)} disabled={sibuk} className={INPUT}>
                      <option value="">Pilih kategori</option>
                      {data.kategori.map((k) => (
                        <option key={k.kategori_id} value={k.kategori_id}>{k.nama}</option>
                      ))}
                    </select>
                  </label>
                  {!!kategori?.contoh.length && (
                    <div className="flex flex-wrap gap-2">
                      {kategori.contoh.map((c) => (
                        <button key={c} type="button" disabled={sibuk} onClick={() => setKeterangan((k) => (!k.trim() || kategori.contoh.includes(k.trim()) ? `${c} ` : k))} className="min-h-11 rounded-full border border-blue-200 bg-blue-50 px-3 text-sm text-blue-800 sm:min-h-8">
                          {c}
                        </button>
                      ))}
                    </div>
                  )}
                  <label className="block text-sm text-slate-700">
                    Keterangan
                    <input value={keterangan} onChange={(e) => setKeterangan(e.target.value)} maxLength={DOK_UMUM_MAKS_KETERANGAN} disabled={sibuk} placeholder="mis. Izin ke Ketua RT 02" className={INPUT} />
                  </label>
                  <input ref={kameraRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => setBerkas(e.target.files?.[0] ?? null)} />
                  <input ref={galeriRef} type="file" accept="image/jpeg,image/png" className="hidden" onChange={(e) => setBerkas(e.target.files?.[0] ?? null)} />
                  <div className="flex flex-wrap gap-2">
                    <button type="button" disabled={sibuk} onClick={() => kameraRef.current?.click()} className="ui-btn ui-btn-sekunder min-h-11">Ambil foto</button>
                    <button type="button" disabled={sibuk} onClick={() => galeriRef.current?.click()} className="ui-btn ui-btn-sekunder min-h-11">Pilih dari galeri</button>
                  </div>
                  {berkas && <p className="break-all text-xs text-slate-600">Foto dipilih: {berkas.name}</p>}
                  {persen !== null && <ProgressUpload nama="foto" persen={persen} />}
                  <TombolProses type="submit" sibuk={sibuk} teksSibuk="Mengunggah..." disabled={!berkas} className="ui-btn ui-btn-utama min-h-11 w-full sm:w-auto">
                    Simpan foto
                  </TombolProses>
                </>
              )}
            </form>
          )}

          {data && data.items.length === 0 && <p className="text-sm text-slate-500">Belum ada foto dokumentasi.</p>}
          {!!data?.items.length && (
            <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {data.items.map((f) => (
                <li key={f.dok_umum_id} className="overflow-hidden rounded-lg border border-slate-200">
                  <FotoThumb thumbUrl={f.thumb_url} fileUrl={f.url} alt={f.keterangan} label={f.kategori} />
                  <div className="space-y-0.5 p-2 text-xs">
                    <p className="font-semibold text-slate-900">{f.kategori}</p>
                    <p className="break-words text-slate-700">{f.keterangan}</p>
                    <p className="text-slate-500">{f.nama} · {tanggal(f.created_at)}</p>
                    {f.bisa_hapus && (
                      <button type="button" disabled={!!menghapus} onClick={() => void hapus(f)} className="min-h-11 font-semibold text-red-700 disabled:opacity-50 sm:min-h-8">
                        {menghapus === f.dok_umum_id ? "Menghapus…" : "Hapus"}
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
          {!!data && data.total > data.items.length && (
            <button type="button" onClick={() => setTampil((n) => n + PER_HALAMAN)} className="ui-btn ui-btn-sekunder min-h-11 w-full">
              Tampilkan lebih banyak ({data.total - data.items.length})
            </button>
          )}
        </div>
      )}
    </section>
  );
}
