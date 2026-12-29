"use client";

import { useCallback, useEffect, useState } from "react";
import { MODE_GLOBAL_KAB } from "@/lib/sampel-alih";
import { konfirmasi, toast, TombolProses, Skeleton } from "@/components/umpan-balik";
import { KeadaanGagal } from "@/components/ui";

/**
 * P5.4c — Antrean "Perlu pengalihan" (Aturan 15, mode `GLOBAL_KAB`) di tab Tahap 3, dirender oleh `SampelTugasPanel`.
 * Pelaksana: pengelola atau Pengawas (binaan); hak & aturan dinilai server (`GET ?lihat=antrean`, `PATCH ALIHKAN`).
 * Panel menyembunyikan diri (render null) bila 403/404/409 atau `mode_cadangan` bukan `GLOBAL_KAB`.
 * `versi` berubah -> muat ulang antrean; `onUbah` dipanggil setelah pengalihan berhasil.
 */

interface CadPilihan {
  sampel_id: string;
  nama_responden: string;
  alamat: string | null;
  nks: string | null;
  no_urut_ruta: string | null;
  nama_kec: string;
  nama_desa: string;
  sama_desa: boolean;
  sama_kec: boolean;
}
interface Tujuan {
  tugas_id: string | null;
  petugas_nama?: string | null;
  sisa: number;
  sama_desa: number;
  sama_kec: number;
  cadangan: CadPilihan[];
}
interface ItemAntrean {
  utama: {
    sampel_id: string;
    nama_responden: string;
    alamat: string | null;
    nks: string | null;
    no_urut_ruta: string | null;
    alasan_non_respon: string | null;
    nama_kec: string;
    nama_desa: string;
  };
  petugas_asal: { tugas_id?: string; nama?: string | null } | null;
  ditandai_habis: boolean;
  rekomendasi: Tujuan[];
}
interface DataAntrean {
  mode_cadangan: string;
  arsip: boolean;
  items: ItemAntrean[];
  total: number;
}

/** P5.3g: `hanyaLihat` (Viewer) menyembunyikan tombol "Alihkan"; server tetap menolak PATCH (403). */
export default function AntreanPengalihanPanel({
  kegiatanId,
  versi = 0,
  onUbah,
  hanyaLihat = false,
  sembunyiKosong = false,
}: {
  kegiatanId: string;
  versi?: number;
  onUbah?: () => void;
  hanyaLihat?: boolean;
  sembunyiKosong?: boolean;
}) {
  const base = `/api/kegiatan/${kegiatanId}/sampel`;
  const [data, setData] = useState<DataAntrean | null>(null);
  const [sembunyi, setSembunyi] = useState(false);
  const [galat, setGalat] = useState<string | null>(null);
  const [terbuka, setTerbuka] = useState<string | null>(null);
  const [cadId, setCadId] = useState("");
  const [galatForm, setGalatForm] = useState<string | null>(null);
  const [kirim, setKirim] = useState(false);

  const muatData = useCallback(async () => {
    try {
      const res = await fetch(`${base}?lihat=antrean`, { cache: "no-store" });
      if (res.status === 403 || res.status === 404 || res.status === 409) {
        setSembunyi(true);
        return;
      }
      const j = await res.json().catch(() => null);
      if (!res.ok || !j) {
        setGalat(j?.error ?? "Gagal memuat antrean pengalihan.");
        return;
      }
      if (j.mode_cadangan !== MODE_GLOBAL_KAB) {
        setSembunyi(true);
        return;
      }
      setData(j as DataAntrean);
      setGalat(null);
    } catch {
      setGalat("Gagal memuat antrean pengalihan.");
    }
  }, [base]);

  useEffect(() => {
    void muatData();
  }, [muatData, versi]);

  function bukaItem(id: string) {
    setGalatForm(null);
    setCadId("");
    setTerbuka((t) => (t === id ? null : id));
  }

  async function alihkan(it: ItemAntrean, t: Tujuan, c: CadPilihan) {
    if (hanyaLihat) return;
    const tujuan = t.petugas_nama || "Tanpa pemilik";
    if (!(await konfirmasi({ judul: `Alihkan slot "${it.utama.nama_responden}"?`, pesan: `Ke cadangan "${c.nama_responden}" (milik: ${tujuan}).`, labelYa: "Alihkan" }))) return;
    setKirim(true);
    setGalatForm(null);
    try {
      const res = await fetch(base, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ aksi: "ALIHKAN", utama_id: it.utama.sampel_id, cadangan_id: c.sampel_id }),
      });
      const j = await res.json().catch(() => null);
      if (!res.ok || !j?.ok) {
        setGalatForm(j?.error ?? "Pengalihan gagal disimpan.");
        return;
      }
      setTerbuka(null);
      setCadId("");
      toast(`Slot "${it.utama.nama_responden}" dialihkan ke cadangan ${c.nama_responden}.`);
      window.dispatchEvent(new Event("pengalihan-berubah"));
      // Induk menaikkan `versi` sehingga antrean dimuat ulang sekali saja; tanpa induk, muat sendiri.
      if (onUbah) onUbah();
      else await muatData();
    } catch {
      setGalatForm("Pengalihan gagal. Periksa koneksi lalu coba lagi.");
    } finally {
      setKirim(false);
    }
  }

  if (sembunyi || (sembunyiKosong && data?.total === 0 && !galat)) return null;
  if (!data) {
    if (!galat) return <Skeleton />;
    return <KeadaanGagal pesan={galat} onCobaLagi={() => void muatData()} />;
  }

  return (
    <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3.5 sm:p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-sm font-semibold text-amber-900">Perlu pengalihan ({data.total})</h4>
        {(data.arsip || hanyaLihat) && (
          <span className="rounded-md bg-amber-100/80 px-2 py-0.5 text-[11px] font-medium text-amber-800">
            {data.arsip ? "Diarsipkan · Hanya-lihat" : "Hanya-lihat"}
          </span>
        )}
      </div>
      <details className="mt-1 text-xs leading-relaxed text-amber-800">
        <summary className="min-h-11 cursor-pointer py-3 font-medium sm:min-h-0 sm:py-1">Penjelasan</summary>
        Sampel utama non-respon yang petugasnya sudah tidak punya cadangan. Pilih cadangan milik petugas lain sebagai pengganti slot (cadangan tetap milik petugas tersebut).
      </details>

      {galat && (
        <div className="mt-2.5">
          <KeadaanGagal pesan={galat} onCobaLagi={() => void muatData()} />
        </div>
      )}
      {data.total === 0 && <p className="mt-2.5 text-xs text-amber-900/70">Tidak ada sampel yang perlu dialihkan.</p>}
      {data.total > data.items.length && (
        <p className="mt-2.5 text-xs text-gray-600">
          Menampilkan {data.items.length} dari {data.total.toLocaleString("id-ID")} sampel.
        </p>
      )}

      <ul className="mt-3 space-y-2.5">
        {data.items.map((it) => {
          const id = it.utama.sampel_id;
          const aktif = terbuka === id;
          return (
            <li key={id} className="rounded-lg border border-amber-200 bg-white p-3.5 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-2.5">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-sm font-semibold text-gray-900">{it.utama.nama_responden}</span>
                    <span className="rounded px-1.5 py-0.5 text-[11px] font-medium bg-amber-100 text-amber-800">Non-respon</span>
                    {it.ditandai_habis && (
                      <span className="rounded px-1.5 py-0.5 text-[11px] font-medium bg-red-100 text-red-700">
                        Cadangan petugas habis
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-gray-500">
                    {[it.utama.alamat, it.utama.nama_desa, it.utama.nama_kec].filter(Boolean).join(", ") || "-"}
                    {it.utama.nks ? ` · NKS ${it.utama.nks}` : ""}
                    {it.utama.no_urut_ruta ? ` · Ruta ${it.utama.no_urut_ruta}` : ""}
                  </p>
                  <p className="mt-0.5 text-xs text-gray-500">Petugas: {it.petugas_asal?.nama || "-"}</p>
                  {it.utama.alasan_non_respon && <p className="mt-0.5 text-xs text-amber-700">Alasan: {it.utama.alasan_non_respon}</p>}
                </div>
                {!data.arsip && !hanyaLihat && (
                  <button
                    type="button"
                    disabled={kirim}
                    onClick={() => bukaItem(id)}
                    className="shrink-0 rounded-lg border border-purple-300 bg-white px-3 py-1.5 text-xs font-medium text-purple-700 hover:bg-purple-50 disabled:opacity-50"
                  >
                    {aktif ? "Tutup" : "Alihkan"}
                  </button>
                )}
              </div>

              {aktif && (
                <div className="mt-3 space-y-2.5 rounded-lg border border-gray-200 bg-gray-50 p-3">
                  {it.rekomendasi.length === 0 && (
                    <p className="text-xs text-gray-500">Tidak ada cadangan petugas lain yang tersedia.</p>
                  )}
                  {it.rekomendasi.map((t) => (
                    <div key={t.tugas_id ?? "bebas"} className="rounded-lg border border-gray-200 bg-white p-2.5">
                      <p className="text-xs font-semibold text-gray-900">
                        {t.petugas_nama || "Tanpa pemilik"}
                        <span className="ml-1 font-normal text-gray-500">
                          · sisa cadangan {t.sisa}
                          {t.sama_desa > 0 ? ` · ${t.sama_desa} satu desa` : ""}
                          {t.sama_kec > 0 ? ` · ${t.sama_kec} satu kecamatan` : ""}
                        </span>
                      </p>
                      <div className="mt-2 space-y-1.5">
                        {t.cadangan.map((c) => (
                          <label
                            key={c.sampel_id}
                            className={`flex cursor-pointer items-start gap-2 rounded-lg border p-2.5 text-xs transition-colors ${
                              cadId === c.sampel_id ? "border-purple-400 bg-purple-50/40" : "border-gray-200 hover:bg-gray-50"
                            }`}
                          >
                            <input
                              type="radio"
                              name={`alih-${id}`}
                              checked={cadId === c.sampel_id}
                              onChange={() => setCadId(c.sampel_id)}
                              className="mt-0.5"
                            />
                            <span>
                              <span className="font-medium text-gray-900">{c.nama_responden}</span>
                              {c.sama_desa ? (
                                <span className="ml-1 text-emerald-700">(satu desa)</span>
                              ) : c.sama_kec ? (
                                <span className="ml-1 text-blue-700">(satu kecamatan)</span>
                              ) : null}
                              <br />
                              <span className="text-gray-500">
                                {[c.alamat, c.nama_desa, c.nama_kec].filter(Boolean).join(", ") || "-"}
                                {c.nks ? ` · NKS ${c.nks}` : ""}
                              </span>
                            </span>
                          </label>
                        ))}
                      </div>
                      {cadId !== "" && t.cadangan.some((c) => c.sampel_id === cadId) && (
                        <TombolProses
                          type="button"
                          sibuk={kirim}
                          teksSibuk="Menyimpan…"
                          className="ui-btn ui-btn-utama mt-2.5"
                          onClick={() => {
                            const c = t.cadangan.find((x) => x.sampel_id === cadId);
                            if (c) void alihkan(it, t, c);
                          }}
                        >
                          Alihkan ke cadangan ini
                        </TombolProses>
                      )}
                    </div>
                  ))}
                  {galatForm && (
                    <p className="rounded-md border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs text-red-700">{galatForm}</p>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}