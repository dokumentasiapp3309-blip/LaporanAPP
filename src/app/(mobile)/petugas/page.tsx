"use client";

import SuratTugasSaya from "../SuratTugasSaya";
import Link from "next/link";
import PulsaBeranda from "../PulsaBeranda";
import { useRevisiSaya } from "../useRevisiSaya";
import { usePulsa } from "../usePulsa";
import { Skeleton } from "@/components/umpan-balik";
import { KeadaanGagal } from "@/components/ui";
import { useEffect, useState } from "react";

/** P5.1b — /petugas: kartu kegiatan Lapangan milik petugas + bar progres PRIBADI (sampel utama ditangani / target saya). */

interface ItemKegiatan {
  kegiatan_id: string;
  nama_kegiatan: string;
  tgl_mulai: string | null;
  tgl_selesai: string | null;
  status_kegiatan: string;
  progres: { ditangani: number; utama: number; persen: number };
}

function tgl(v: string | null): string {
  if (!v) return "";
  const d = new Date(`${v.slice(0, 10)}T00:00:00`);
  return Number.isNaN(d.getTime()) ? v : d.toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" });
}

/** Selisih hari kalender dari hari ini ke tenggat; negatif = sudah lewat. */
function sisaHari(v: string | null): number | null {
  if (!v) return null;
  const d = new Date(`${v.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(d.getTime())) return null;
  const kini = new Date();
  kini.setHours(0, 0, 0, 0);
  return Math.round((d.getTime() - kini.getTime()) / 86_400_000);
}

function KartuKegiatan({ k }: { k: ItemKegiatan }) {
  const p = k.progres;
  const selesai = p.utama > 0 && p.persen === 100;
  const sisa = selesai ? null : sisaHari(k.tgl_selesai);
  return (
    <Link href={`/petugas/${k.kegiatan_id}`} className="block rounded-2xl border border-slate-200 bg-white p-4 shadow-sm hover:bg-blue-50 hover:shadow-[inset_4px_0_0_var(--color-blue-600)] active:bg-blue-50 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_200px] lg:items-center lg:gap-8">
      <div className="min-w-0">
        <p className="break-words text-base font-semibold leading-snug text-slate-900">{k.nama_kegiatan}</p>
        <p className="mt-0.5 text-xs text-slate-500">
          {[tgl(k.tgl_mulai), tgl(k.tgl_selesai)].filter(Boolean).filter((v, i, a) => a.indexOf(v) === i).join(" – ") || "Tanggal belum diisi"}
        </p>
        {sisa !== null && (
          <p className={`mt-1 inline-block rounded-full px-2 py-0.5 text-xs font-semibold ${sisa < 0 ? "bg-amber-100 text-amber-800" : "bg-slate-100 text-slate-700"}`}>
            {sisa < 0 ? `Lewat tenggat ${-sisa} hari` : sisa === 0 ? "Tenggat hari ini" : `Sisa ${sisa} hari`}
          </p>
        )}
      </div>
      <div className="mt-3 lg:mt-0">
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="font-medium text-slate-700">{p.utama > 0 ? `Selesai ${p.ditangani} dari ${p.utama} sampel (termasuk non-respon)` : "Belum ada sampel untuk Anda"}</span>
          <span className="shrink-0 font-semibold tabular-nums text-slate-900">{p.persen}%</span>
        </div>
        <div className="mt-1 h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
          <div className={`h-full rounded-full ${selesai ? "bg-emerald-500" : "bg-blue-500"}`} style={{ width: `${p.persen}%` }} />
        </div>
      </div>
      <p className="mt-3 text-right text-sm font-medium text-blue-700 lg:mt-0">{selesai ? "Lihat sampel →" : "Lanjutkan pendataan →"}</p>
    </Link>
  );
}

export default function PetugasBeranda() {
  const revisi = useRevisiSaya();
  const pulsa = usePulsa();
  const [habisTunggu, setHabisTunggu] = useState(false);
  const [items, setItems] = useState<ItemKegiatan[] | null>(null);
  const [galat, setGalat] = useState<string | null>(null);
  const [coba, setCoba] = useState(0);

  useEffect(() => {
    let batal = false;
    (async () => {
      try {
        const res = await fetch("/api/petugas/kegiatan", { cache: "no-store" });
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

  // Sinyal lemah: daftar tidak menunggu status revisi/pulsa lebih dari 3 detik.
  useEffect(() => {
    const t = setTimeout(() => setHabisTunggu(true), 3000);
    return () => clearTimeout(t);
  }, []);

  // Semua bagian di atas daftar tampil bersamaan supaya isi tidak melompat.
  const statusSiap = habisTunggu || ((revisi.siap || revisi.galat) && (pulsa.siap || pulsa.galat));
  const tampil = statusSiap && items !== null;

  const perluRevisi = new Set(revisi.items.map((x) => x.kegiatan_id));
  const tuntas = (k: ItemKegiatan) => k.progres.utama > 0 && k.progres.persen === 100 && !perluRevisi.has(k.kegiatan_id);
  const tenggat = (k: ItemKegiatan) => k.tgl_selesai ?? "9999";
  const berjalan = (items ?? []).filter((k) => !tuntas(k)).sort((a, b) => tenggat(a).localeCompare(tenggat(b)));
  const sudah = (items ?? []).filter(tuntas);

  return (
    <div className="space-y-3">
      <div className="lg:col-span-2">
        <h1 className="text-xl font-semibold text-slate-900">Kegiatan Saya</h1>
        <p className="text-xs text-slate-500">Pilih kegiatan untuk memperbarui hasil pendataan sampel.</p>
      </div>

      {/* Disembunyikan bila tidak ada tautan (tidak ada yang perlu dikerjakan). */}
      <section className={`space-y-2 [&:not(:has(a))]:hidden ${tampil || galat ? "" : "hidden"}`}>
        <h2 className="text-base font-semibold text-slate-900">Perlu dikerjakan</h2>
        {revisi.items.map((x) => (
          <Link key={x.kegiatan_id} href={`/petugas/laporan/${x.kegiatan_id}`} className="flex min-h-11 items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-sm font-medium text-amber-900">
            <span className="min-w-0 break-words">Laporan diminta revisi · {x.nama_kegiatan}</span>
            <span className="flex shrink-0 items-center gap-2">
              <span className="rounded-full bg-red-600 px-2 py-0.5 text-xs font-bold text-white">{x.revisi}</span>
              <span aria-hidden="true">→</span>
            </span>
          </Link>
        ))}
        <PulsaBeranda />
      </section>

      {revisi.galat && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">Gagal memuat status revisi laporan.</p>}
      {galat && (
        <KeadaanGagal
          pesan={galat}
          onCobaLagi={() => {
            setGalat(null);
            setCoba((n) => n + 1);
          }}
        />
      )}
      {!tampil && !galat && <Skeleton baris={4} />}
      {tampil && items.length === 0 && (
        <p className="rounded-xl border border-dashed border-slate-300 bg-white p-4 text-sm text-slate-500">
          Belum ada kegiatan lapangan yang ditugaskan kepada Anda.
        </p>
      )}

      {tampil && berjalan.map((k) => (
        <KartuKegiatan key={k.kegiatan_id} k={k} />
      ))}

      {tampil && sudah.length > 0 && (
        <details>
          <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold text-blue-700">Selesai 100% ({sudah.length})</summary>
          <div className="space-y-3">
            {sudah.map((k) => (
              <KartuKegiatan key={k.kegiatan_id} k={k} />
            ))}
          </div>
        </details>
      )}

      {/* Tetap dimuat sejak awal, hanya disembunyikan sampai daftar siap. */}
      <div className={tampil || galat ? "empty:hidden" : "hidden"}>
        <SuratTugasSaya />
      </div>
    </div>
  );
}
