"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import AlokasiSampelModal from "./AlokasiSampelModal";

/**
 * P4.4 — Panel Sampel Lapangan di tab Tahap 2 (hanya Lapangan; hanya pengelola).
 * Mengunduh template Excel, mengimpor sampel (Tambah / Ganti semua), menampilkan ringkasan & galat per baris.
 * `onUbah` dipanggil setelah impor berhasil agar progres dimuat ulang (sama seperti PenugasanPanel).
 * Panel menyembunyikan dirinya sendiri (render null) bila bukan kegiatan Lapangan atau bukan pengelola.
 */

interface Ringkasan {
  total: number;
  utama: number;
  cadangan: number;
  per_status: Record<string, number>;
  dengan_petugas: number;
  tanpa_petugas: number;
}
interface DataPanel {
  hak: { bisaUbah: boolean };
  maks_byte: number;
  maks_baris: number;
  ringkasan: Ringkasan;
  bisa_ganti: boolean;
}
interface GalatBaris {
  baris: number;
  kolom: string | null;
  pesan: string;
}
interface HasilImport {
  ditambah: number;
  dilewati: number;
  diganti: number;
  utama: number;
  cadangan: number;
  peringatan: string[];
}

const TAMPIL_GALAT = 50;

/** `bisaUbah` (opsional, dari server lewat halaman detail) dikunci DAN dengan `data.hak.bisaUbah` (P5.3g: Viewer hanya-lihat). */
export default function SampelPanel({ kegiatanId, onUbah, bisaUbah: bisaUbahInduk = true, adaUpdating = false }: { kegiatanId: string; onUbah?: () => void; bisaUbah?: boolean; adaUpdating?: boolean }) {
  const [data, setData] = useState<DataPanel | null>(null);
  const [sembunyi, setSembunyi] = useState(false);
  const [muat, setMuat] = useState(true);
  const [pesanGalat, setPesanGalat] = useState<string | null>(null);
  const [mode, setMode] = useState<"TAMBAH" | "GANTI">("TAMBAH");
  const [berkas, setBerkas] = useState<File | null>(null);
  const [kirim, setKirim] = useState(false);
  const [errors, setErrors] = useState<GalatBaris[]>([]);
  const [jumlahError, setJumlahError] = useState(0);
  const [hasil, setHasil] = useState<HasilImport | null>(null);
  const [alokasi, setAlokasi] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  /** 12.4 — ringkasan SLS updating; null = bukan ber-updating atau belum termuat (server tetap memeriksa tiap baris). */
  const [sls, setSls] = useState<{ selesai: number; total: number } | null>(null);

  const muatSls = useCallback(async () => {
    if (!adaUpdating) return;
    try {
      const res = await fetch(`/api/kegiatan/${kegiatanId}/updating`, { cache: "no-store" });
      const j = (await res.json().catch(() => null)) as { items?: { status: string }[] } | null;
      if (res.ok && j?.items) setSls({ selesai: j.items.filter((x) => x.status === "SELESAI").length, total: j.items.length });
    } catch {
      /* hanya keterangan; abaikan */
    }
  }, [adaUpdating, kegiatanId]);

  useEffect(() => {
    void muatSls();
  }, [muatSls]);

  const base = `/api/kegiatan/${kegiatanId}/sampel`;

  const muatData = useCallback(async () => {
    setMuat(true);
    try {
      const res = await fetch(base, { cache: "no-store" });
      if (res.status === 403 || res.status === 404 || res.status === 409) {
        setSembunyi(true);
        return;
      }
      const j = await res.json();
      if (!res.ok) {
        setPesanGalat(j?.error ?? "Gagal memuat ringkasan sampel.");
        return;
      }
      setData(j as DataPanel);
      setPesanGalat(null);
    } catch {
      setPesanGalat("Gagal memuat ringkasan sampel.");
    } finally {
      setMuat(false);
    }
  }, [base]);

  useEffect(() => {
    void muatData();
  }, [muatData]);

  async function unggah() {
    if (!berkas) {
      setPesanGalat("Pilih file Excel (.xlsx) terlebih dahulu.");
      return;
    }
    if (mode === "GANTI" && !window.confirm(`Semua sampel kegiatan ini${adaUpdating ? ", termasuk dari SLS lain," : ""} akan diganti dengan isi file. Lanjutkan?`)) return;
    setKirim(true);
    setPesanGalat(null);
    setErrors([]);
    setJumlahError(0);
    setHasil(null);
    try {
      const fd = new FormData();
      fd.append("file", berkas);
      fd.append("mode", mode);
      const res = await fetch(`${base}/import`, { method: "POST", body: fd });
      const j = await res.json().catch(() => null);
      if (res.status === 422 && j?.errors) {
        setErrors(j.errors as GalatBaris[]);
        setJumlahError(Number(j.jumlahError ?? j.errors.length));
        setPesanGalat(j.error ?? "File tidak lolos validasi.");
        return;
      }
      if (!res.ok || !j?.ok) {
        setPesanGalat(j?.error ?? "Impor gagal.");
        return;
      }
      setHasil(j as HasilImport);
      setBerkas(null);
      if (inputRef.current) inputRef.current.value = "";
      setMode("TAMBAH");
      await muatData();
      onUbah?.();
    } catch {
      setPesanGalat("Impor gagal. Periksa koneksi lalu coba lagi.");
    } finally {
      setKirim(false);
    }
  }

  if (sembunyi) return null;
  const r = data?.ringkasan;
  const bisaUbah = bisaUbahInduk && !!data?.hak.bisaUbah;

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-base font-semibold text-slate-800">Sampel Lapangan</h3>
          <p className="text-xs text-slate-500">Impor daftar sampel UTAMA & CADANGAN dari Excel. Petugas dapat dikaitkan lewat kolom id_pegawai_petugas.</p>
        </div>
        {bisaUbah && (
          <a href={`${base}/template`} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50">
            Unduh template Excel
          </a>
        )}
      </div>

      {muat && <p className="text-sm text-slate-500">Memuat…</p>}

      {r && (
        <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {[
            ["Total sampel", r.total],
            ["Utama", r.utama],
            ["Cadangan", r.cadangan],
            ["Belum ada petugas", r.tanpa_petugas],
          ].map(([label, nilai]) => (
            <div key={String(label)} className="rounded-lg bg-slate-50 p-2 text-center">
              <div className="text-lg font-semibold text-slate-800">{nilai}</div>
              <div className="text-xs text-slate-500">{label}</div>
            </div>
          ))}
        </div>
      )}

      {bisaUbah && r && r.total > 0 && (
        <button
          type="button"
          onClick={() => setAlokasi(true)}
          className="mb-4 rounded-lg border border-blue-300 bg-blue-50 px-4 py-1.5 text-sm font-medium text-blue-700 hover:bg-blue-100"
        >
          Alokasikan sampel
        </button>
      )}

      {alokasi && (
        <AlokasiSampelModal
          kegiatanId={kegiatanId}
          onTutup={(berubah) => {
            setAlokasi(false);
            if (berubah) {
              void muatData();
              onUbah?.();
            }
          }}
        />
      )}

      {bisaUbah && data && (
        <div className="space-y-3">
          {sls && (
            <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs leading-relaxed text-amber-900">
              <strong>
                {sls.selesai} dari {sls.total} SLS selesai updating.
              </strong>{" "}
              Hanya sampel dari SLS yang Selesai yang bisa diimpor, dan petugasnya mengikuti pemilik SLS. Impor bertahap: pakai &quot;Tambah&quot;.
            </p>
          )}
          <div className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-xs leading-relaxed text-slate-700">
            <p className="font-semibold text-slate-800">Kolom wajib di file impor</p>
            <ul className="mt-1 list-disc space-y-0.5 pl-4">
              <li>
                <code>jenis_sampel</code>: UTAMA atau CADANGAN
              </li>
              <li>
                <code>nama_responden</code>: nama responden / KRT
              </li>
              <li>
                {adaUpdating ? (
                  <>
                    Wilayah: <code>id_sub_sls</code> (16 digit)
                  </>
                ) : (
                  <>
                    Wilayah: <code>id_sub_sls</code> (16 digit), <strong>atau</strong> <code>nama_kec</code> dan <code>nama_desa</code>
                  </>
                )}
              </li>
            </ul>
            <p className="mt-1">Kolom lain opsional. Penjelasan lengkap ada di sheet &quot;Petunjuk&quot; pada template.</p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <input
              ref={inputRef}
              type="file"
              accept=".xlsx"
              onChange={(e) => {
                setBerkas(e.target.files?.[0] ?? null);
                void muatSls(); // status bisa berubah sejak panel dibuka
              }}
              aria-label="File Excel sampel"
              className="max-w-full text-sm text-slate-700 file:mr-3 file:cursor-pointer file:rounded-lg file:border file:border-solid file:border-blue-300 file:bg-blue-50 file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-blue-700 hover:file:bg-blue-100 disabled:opacity-50"
              disabled={kirim}
            />
            <label className="flex items-center gap-1 text-sm text-slate-700">
              <input type="radio" name={`mode-${kegiatanId}`} checked={mode === "TAMBAH"} onChange={() => setMode("TAMBAH")} disabled={kirim} />
              Tambah (lewati yang sama)
            </label>
            <label className={`flex items-center gap-1 text-sm ${data.bisa_ganti ? "text-slate-700" : "text-slate-400"}`}>
              <input
                type="radio"
                name={`mode-${kegiatanId}`}
                checked={mode === "GANTI"}
                onChange={() => setMode("GANTI")}
                disabled={kirim || !data.bisa_ganti}
              />
              Ganti semua
            </label>
            <button
              type="button"
              onClick={() => void unggah()}
              disabled={kirim || !berkas || sls?.selesai === 0}
              className="rounded-lg bg-blue-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {kirim ? "Mengimpor…" : "Impor"}
            </button>
          </div>
          {!data.bisa_ganti && <p className="text-xs text-slate-500">&quot;Ganti semua&quot; dinonaktifkan karena sudah ada sampel yang diproses petugas.</p>}
          <p className="text-xs text-slate-500">
            Maks {Math.round(data.maks_byte / 1024 / 1024)} MB & {data.maks_baris.toLocaleString("id-ID")} baris. Semua baris harus valid; bila ada yang salah, tidak ada data yang disimpan.
          </p>
        </div>
      )}

      {pesanGalat && <p className="mt-3 rounded-lg bg-red-50 p-2 text-sm text-red-700">{pesanGalat}</p>}

      {errors.length > 0 && (
        <div className="mt-2 overflow-x-auto">
          <p className="mb-1 text-xs text-slate-600">
            {jumlahError} galat{jumlahError > errors.length || errors.length > TAMPIL_GALAT ? ` (menampilkan ${Math.min(errors.length, TAMPIL_GALAT)} pertama)` : ""}:
          </p>
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b text-slate-500">
                <th className="py-1 pr-3">Baris</th>
                <th className="py-1 pr-3">Kolom</th>
                <th className="py-1">Pesan</th>
              </tr>
            </thead>
            <tbody>
              {errors.slice(0, TAMPIL_GALAT).map((e, i) => (
                <tr key={i} className="border-b border-slate-100">
                  <td className="py-1 pr-3">{e.baris || "-"}</td>
                  <td className="py-1 pr-3">{e.kolom ?? "-"}</td>
                  <td className="py-1">{e.pesan}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {hasil && (
        <div className="mt-3 rounded-lg bg-emerald-50 p-2 text-sm text-emerald-800">
          Impor berhasil: {hasil.ditambah} ditambah ({hasil.utama} utama, {hasil.cadangan} cadangan)
          {hasil.dilewati > 0 ? `, ${hasil.dilewati} dilewati` : ""}
          {hasil.diganti > 0 ? `, ${hasil.diganti} sampel lama diganti` : ""}.
          {hasil.peringatan.map((p, i) => (
            <div key={i} className="mt-1 text-xs text-amber-700">
              ⚠ {p}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
