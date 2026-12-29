"use client";

import { useEffect, useState } from "react";
import { Skeleton, Spinner } from "@/components/umpan-balik";

/**
 * P5.3c (Aturan 19c) — Pemilih tampilan setelah login untuk pegawai berperan ganda.
 * GET /api/petugas/tampilan -> pilihan[]; satu pilihan = langsung masuk. Memilih = POST {tampilan} (pasang cookie) lalu pindah.
 * Cookie hanya mengatur halaman awal, bukan hak akses.
 */

type Tampilan = "petugas" | "pengawas" | "lengkap";

const KARTU: Record<Tampilan, { judul: string; teks: string; href: string }> = {
  petugas: { judul: "Pencacah", teks: "Perbarui hasil pendataan sampel sebagai petugas lapangan.", href: "/petugas" },
  pengawas: { judul: "Pengawasan", teks: "Pantau progres pencacah Anda atau seluruh petugas (Supervisi).", href: "/pengawas" },
  lengkap: { judul: "Dashboard lengkap", teks: "Kelola kegiatan, penugasan, surat tugas, dan monitoring.", href: "/dashboard" },
};
const URUTAN: Tampilan[] = ["petugas", "pengawas", "lengkap"];

export default function PemilihTampilan() {
  const [pilihan, setPilihan] = useState<Tampilan[] | null>(null);
  const [galat, setGalat] = useState<string | null>(null);
  const [proses, setProses] = useState<Tampilan | null>(null);

  // satuSatunya: cookie hanya mengatur halaman awal, jadi gagal menyimpannya (mis. Viewer 403) tidak boleh menahan.
  async function pilih(t: Tampilan, satuSatunya = false) {
    setProses(t);
    setGalat(null);
    try {
      const res = await fetch("/api/petugas/tampilan", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ tampilan: t }) });
      if (!res.ok && !satuSatunya) {
        const j = await res.json().catch(() => null);
        setGalat(j?.error ?? "Gagal memilih tampilan.");
        setProses(null);
        return;
      }
    } catch {
      /* tetap pindah */
    }
    window.location.assign(KARTU[t].href);
  }

  const [ulang, setUlang] = useState(0);

  useEffect(() => {
    let batal = false;
    // Kembali ke halaman ini (bfcache / state tersimpan): aktifkan lagi tombol yang terkunci.
    const reset = () => setProses(null);
    window.addEventListener("pageshow", reset);
    (async () => {
      try {
        const res = await fetch("/api/petugas/tampilan", { cache: "no-store" });
        const j = await res.json().catch(() => null);
        if (batal) return;
        if (!res.ok) {
          setGalat(j?.error ?? "Gagal memuat pilihan tampilan.");
          return;
        }
        const p = ((j?.pilihan as Tampilan[]) ?? []).filter((x) => URUTAN.includes(x));
        setPilihan(p);
        if (p.length <= 1) void pilih(p[0] ?? "lengkap", true);
      } catch {
        if (!batal) setGalat("Gagal memuat pilihan tampilan. Periksa koneksi Anda.");
      }
    })();
    return () => {
      batal = true;
      window.removeEventListener("pageshow", reset);
      reset();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ulang]);

  return (
    <div className="space-y-3">
      <div>
        <h1 className="text-xl font-semibold text-slate-900">Masuk sebagai apa?</h1>
        <p className="text-sm text-slate-600">Anda punya lebih dari satu peran. Pilihan ini bisa diganti kapan saja lewat Ganti Tampilan (menu samping atau menu Akun).</p>
      </div>

      {galat && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{galat}</p>}
      {galat && !pilihan && (
        <div className="flex gap-2">
          <button type="button" onClick={() => { setGalat(null); setUlang((n) => n + 1); }} className="ui-btn ui-btn-utama">Coba lagi</button>
          <a href="/dashboard" className="ui-btn ui-btn-sekunder">Ke halaman utama</a>
        </div>
      )}
      {!pilihan && !galat && <Skeleton baris={3} />}

      {pilihan && pilihan.length > 1 &&
        URUTAN.filter((t) => pilihan.includes(t)).map((t) => (
          <button
            key={t}
            type="button"
            disabled={proses !== null}
            onClick={() => void pilih(t)}
            className="flex min-h-20 w-full items-center gap-3 rounded-xl border border-slate-300 bg-white p-4 text-left shadow-sm active:bg-slate-50 disabled:opacity-50"
          >
            <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-blue-100 font-bold text-blue-800">
              {KARTU[t].judul.charAt(0)}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-base font-semibold text-slate-900">{proses === t ? "Membuka…" : KARTU[t].judul}</span>
              <span className="mt-0.5 block text-xs text-slate-600">{KARTU[t].teks}</span>
            </span>
            <span aria-hidden="true" className="text-xl text-blue-700">{proses === t ? <Spinner /> : "›"}</span>
          </button>
        ))}
    </div>
  );
}
