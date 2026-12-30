"use client";

import SuratTugasSaya from "../SuratTugasSaya";
import Link from "next/link";
import PulsaBeranda from "../PulsaBeranda";
import { useEffect, useState } from "react";
import { useRingkasanPengawas } from "../usePerluAlih";
import { KeadaanGagal, Status } from "@/components/ui";
import { Skeleton } from "@/components/umpan-balik";

/** P5.3c — /pengawas: kegiatan Lapangan tempat saya Pengawas (binaan) dan/atau Supervisi (semua petugas), dengan progres pendataan. */

interface ItemKegiatan {
  kegiatan_id: string;
  nama_kegiatan: string;
  tgl_mulai: string | null;
  tgl_selesai: string | null;
  status_kegiatan: string;
  peran: string[];
  jumlah_petugas: number;
  perlu_alih?: number;
  progres: { ditangani: number; utama: number; persen: number };
}

function tgl(v: string | null): string {
  if (!v) return "";
  const d = new Date(`${v.slice(0, 10)}T00:00:00`);
  return Number.isNaN(d.getTime()) ? v : d.toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" });
}

const urutan = (p: { utama: number; persen: number }) => (p.utama <= 0 ? 200 : p.persen);

export default function PengawasBeranda() {
  const [items, setItems] = useState<ItemKegiatan[] | null>(null);
  const [galat, setGalat] = useState<string | null>(null);
  const [coba, setCoba] = useState(0);

  const { items: ringkasan, galat: galatRingkasan, muat: muatRingkasan } = useRingkasanPengawas(true);
  const perluNilai = ringkasan?.reduce((a, k) => a + k.perlu_nilai, 0) ?? 0;
  const perluRevisi = ringkasan?.reduce((a, k) => a + (k.laporan_saya?.revisi ?? 0), 0) ?? 0;

  useEffect(() => {
    let batal = false;
    (async () => {
      try {
        const res = await fetch("/api/pengawas/kegiatan", { cache: "no-store" });
        const j = await res.json().catch(() => null);
        if (batal) return;
        if (!res.ok) setGalat(j?.error ?? "Gagal memuat daftar kegiatan.");
        else setItems((j?.items as ItemKegiatan[]) ?? []);
      } catch {
        if (!batal) setGalat("Gagal memuat daftar kegiatan. Periksa koneksi Anda.");
      }
    })();
    return () => {
      batal = true;
    };
  }, [coba]);

  return (
    <div className="space-y-3">
      <div className="lg:col-span-2">
        <h1 className="text-xl font-semibold text-slate-900">Monitoring Kegiatan</h1>
        <p className="text-xs text-slate-500">Pilih kegiatan untuk melihat progres pendataan petugas.</p>
      </div>

      {/* Blok "Perlu dikerjakan" disembunyikan bila tidak ada tautan. */}
      <section className="space-y-2 [&:not(:has(a))]:hidden">
        <h2 className="text-base font-semibold text-slate-900">Perlu dikerjakan</h2>
        {(ringkasan ?? [])
          .filter((k) => k.perlu_alih > 0)
          .map((k) => (
            <Link key={k.kegiatan_id} href={`/pengawas/${k.kegiatan_id}`} className="flex min-h-11 items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-sm font-medium text-amber-900">
              <span className="min-w-0 break-words">Sampel perlu dialihkan · {k.nama_kegiatan}</span>
              <span className="flex shrink-0 items-center gap-2">
                <span className="rounded-full bg-red-600 px-2 py-0.5 text-xs font-bold text-white">{k.perlu_alih}</span>
                <span aria-hidden="true">→</span>
              </span>
            </Link>
          ))}
        {(
          [
            [perluNilai, "/pengawas/penilaian", "Penilaian belum diisi"],
            [perluRevisi, "/pengawas/laporan", "Laporan Anda perlu direvisi"],
          ] as const
        ).map(([n, href, teks]) =>
          n > 0 ? (
            <Link key={href} href={href} className="flex min-h-11 items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-sm font-medium text-amber-900">
              <span className="min-w-0 break-words">{teks}</span>
              <span className="flex shrink-0 items-center gap-2">
                <span className="rounded-full bg-red-600 px-2 py-0.5 text-xs font-bold text-white">{n}</span>
                <span aria-hidden="true">→</span>
              </span>
            </Link>
          ) : null,
        )}
        <PulsaBeranda />
      </section>

      {galatRingkasan && <KeadaanGagal pesan={`Status penilaian dan revisi belum termuat. ${galatRingkasan}`} onCobaLagi={muatRingkasan} />}
      {galat && (
        <KeadaanGagal
          pesan={galat}
          onCobaLagi={() => {
            setGalat(null);
            setCoba((n) => n + 1);
          }}
        />
      )}
      {!items && !galat && <Skeleton baris={4} />}
      {items && items.length === 0 && (
        <p className="rounded-xl border border-dashed border-slate-300 bg-white p-4 text-sm text-slate-500">
          Belum ada kegiatan lapangan yang Anda awasi atau supervisi.
        </p>
      )}

      {/* Persen terendah dulu; yang selesai atau belum ada sampel di bawah. */}
      {[...(items ?? [])].sort((a, b) => urutan(a.progres) - urutan(b.progres)).map((k) => {
        const p = k.progres;
        const selesai = p.utama > 0 && p.persen === 100;
        // Pengawas tanpa pencacah belum punya monitoring (API menolak); arahkan ke laporannya sendiri.
        if (k.jumlah_petugas === 0 && !k.peran.includes("SUPERVISI")) {
          return (
            <Link key={k.kegiatan_id} href={`/pengawas/laporan?kegiatan=${k.kegiatan_id}`} className="block rounded-2xl border border-slate-200 bg-white p-4 shadow-sm hover:bg-blue-50 hover:shadow-[inset_4px_0_0_var(--color-blue-600)] active:bg-blue-50">
              <p className="break-words text-base font-semibold leading-snug text-slate-900">{k.nama_kegiatan}</p>
              <p className="mt-0.5 text-xs text-slate-500">Belum ada pencacah yang ditugaskan kepada Anda.</p>
              <p className="mt-2 text-right text-sm font-medium text-blue-700">Buka laporan saya →</p>
            </Link>
          );
        }
        return (
          <Link key={k.kegiatan_id} href={`/pengawas/${k.kegiatan_id}`} className="block rounded-2xl border border-slate-200 bg-white p-4 shadow-sm hover:bg-blue-50 hover:shadow-[inset_4px_0_0_var(--color-blue-600)] active:bg-blue-50 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_200px] lg:items-center lg:gap-8">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                {k.peran.map((r) => (
                  <span key={r} className={`rounded-full px-2 py-0.5 text-xs font-medium ${r === "SUPERVISI" ? "bg-indigo-100 text-indigo-800" : "bg-blue-100 text-blue-800"}`}>
                    {r === "SUPERVISI" ? "Supervisor" : "Pengawas"}
                  </span>
                ))}
              </div>
              <p className="mt-1 break-words text-base font-semibold leading-snug text-slate-900">{k.nama_kegiatan}</p>
              {!!k.perlu_alih && (
                <p className="mt-1">
                  <Status jenis="revisi">{k.perlu_alih} sampel perlu dialihkan</Status>
                </p>
              )}
              <p className="mt-0.5 text-xs text-slate-500">
                {[tgl(k.tgl_mulai), tgl(k.tgl_selesai)].filter(Boolean).filter((v, i, a) => a.indexOf(v) === i).join(" – ") || "Tanggal belum diisi"}
                {" · "}
                {k.jumlah_petugas} petugas
              </p>
            </div>
            <div className="mt-3 lg:mt-0">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-medium text-slate-700">{p.utama > 0 ? `Selesai ${p.ditangani} dari ${p.utama} sampel (termasuk non-respon)` : "Belum ada sampel"}</span>
                <span className="shrink-0 font-semibold tabular-nums text-slate-900">{p.persen}%</span>
              </div>
              <div className="mt-1 h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                <div className={`h-full rounded-full ${selesai ? "bg-emerald-500" : "bg-blue-500"}`} style={{ width: `${p.persen}%` }} />
              </div>
            </div>
            <p className="mt-3 text-right text-sm font-medium text-blue-700 lg:mt-0">Lihat monitoring →</p>
          </Link>
        );
      })}

      <SuratTugasSaya />
    </div>
  );
}
