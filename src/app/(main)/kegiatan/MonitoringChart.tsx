"use client";

import { useState } from "react";
import type { HasilTempo, KodeTempo } from "@/lib/monitoring";

/**
 * P5.3e — Komponen presentasi command center monitoring (Aturan 18d). SVG/CSS murni, TANPA library chart, TANPA fetch.
 * Dipakai MonitoringTab.tsx (P5.3e, P5.3f) dan nanti /pengawas/[id] (P5.3h).
 */

const WARNA = {
  selesai: "#10b981", // emerald-500
  nonRespon: "#f59e0b", // amber-500
  belum: "#cbd5e1", // slate-300
  kosong: "#e5e7eb", // gray-200
};

/**
 * Donut sampel: 3 segmen yang jumlahnya = `utama`: Selesai = max(0, ditangani - nonRespon), Non-respon, Belum = max(0, utama - ditangani).
 * `persen` (di tengah) diberikan pemanggil dari `persenDari(ditangani, utama)` / API; JANGAN dihitung dari persen anak.
 * `utama = 0` -> cincin abu-abu + "Belum ada sampel".
 */
export function DonutSampel({
  utama,
  ditangani,
  nonRespon,
  persen,
  ukuran = 128,
  tebal = 14,
  judul = "Sampel",
  namaUtama = "Berhasil",
  namaTengah = "Non-respon",
  satuan = "sampel",
}: {
  utama: number;
  ditangani: number;
  nonRespon: number;
  persen: number;
  ukuran?: number;
  tebal?: number;
  judul?: string;
  namaUtama?: string;
  namaTengah?: string;
  satuan?: string;
}) {
  const r = (ukuran - tebal) / 2;
  const c = 2 * Math.PI * r;
  const pusat = ukuran / 2;
  const kecil = ukuran < 96;

  if (!(utama > 0)) {
    return (
      <svg width={ukuran} height={ukuran} viewBox={`0 0 ${ukuran} ${ukuran}`} role="img" aria-label={`${judul}: belum ada ${satuan}`}>
        <circle cx={pusat} cy={pusat} r={r} fill="none" stroke={WARNA.kosong} strokeWidth={tebal} />
        <text x={pusat} y={pusat} textAnchor="middle" dominantBaseline="middle" fontSize={kecil ? 8 : 11} fill="#6b7280">
          Belum ada {satuan}
        </text>
      </svg>
    );
  }

  const tangani = Math.max(0, Math.min(ditangani, utama));
  const non = Math.max(0, Math.min(nonRespon, tangani));
  const selesai = Math.max(0, tangani - non);
  const belum = Math.max(0, utama - tangani);
  const segmen = [
    { n: selesai, warna: WARNA.selesai },
    { n: non, warna: WARNA.nonRespon },
    { n: belum, warna: WARNA.belum },
  ];
  let geser = 0;

  return (
    <svg
      width={ukuran}
      height={ukuran}
      viewBox={`0 0 ${ukuran} ${ukuran}`}
      role="img"
      aria-label={`${judul}: ${persen} persen. ${namaUtama} ${selesai}, ${namaTengah.toLowerCase()} ${non}, belum ${belum} dari ${utama} ${satuan}.`}
      className="shrink-0"
    >
      <circle cx={pusat} cy={pusat} r={r} fill="none" stroke={WARNA.kosong} strokeWidth={tebal} />
      {segmen.map((s, i) => {
        if (s.n <= 0) return null;
        const panjang = (s.n / utama) * c;
        const el = (
          <circle
            key={i}
            cx={pusat}
            cy={pusat}
            r={r}
            fill="none"
            stroke={s.warna}
            strokeWidth={tebal}
            strokeDasharray={`${panjang} ${Math.max(0, c - panjang)}`}
            strokeDashoffset={-geser}
            transform={`rotate(-90 ${pusat} ${pusat})`}
            className="ui-grafik-donat transition-all duration-300"
          />
        );
        geser += panjang;
        return el;
      })}
      <text
        x={pusat}
        y={pusat}
        textAnchor="middle"
        dominantBaseline="middle"
        fontSize={kecil ? 14 : 21}
        fontWeight={700}
        fill="#111827"
        style={{ fontVariantNumeric: "tabular-nums" }}
      >
        {persen}%
      </text>
    </svg>
  );
}

/** Legenda warna donut (3 segmen). */
export function LegendaDonut({ namaUtama = "Berhasil", namaTengah = "Non-respon" }: { namaUtama?: string; namaTengah?: string }) {
  return (
    <ul className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-gray-600">
      <li className="flex items-center gap-1">
        <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: WARNA.selesai }} aria-hidden="true" />
        {namaUtama}
      </li>
      <li className="flex items-center gap-1">
        <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: WARNA.nonRespon }} aria-hidden="true" />
        {namaTengah}
      </li>
      <li className="flex items-center gap-1">
        <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: WARNA.belum }} aria-hidden="true" />
        Belum
      </li>
    </ul>
  );
}

const WARNA_TEMPO: Record<KodeTempo, { kelas: string; nama: string }> = {
  AMAN: { kelas: "bg-green-50 text-green-700", nama: "Aman" },
  WASPADA: { kelas: "bg-amber-50 text-amber-700", nama: "Waspada" },
  TERTINGGAL: { kelas: "bg-red-50 text-red-700", nama: "Tertinggal" },
};

/** Badge status tempo; `tempo = null` (tanggal kosong) -> tidak menampilkan apa pun. */
export function BadgeTempo({ tempo }: { tempo: HasilTempo | null }) {
  if (!tempo) return null;
  const g = WARNA_TEMPO[tempo.status];
  return (
    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium ${g.kelas}`} title={`Target hari ini ${tempo.target}%`}>
      {g.nama} · target {tempo.target}%
    </span>
  );
}

/**
 * Bar persen skala tetap 0–100 + garis penanda target (opsional). Angka persen selalu tertulis (bukan hanya warna).
 * `warna` mengikuti tempo bila ada; jika tidak, biru (hijau saat 100).
 */
export function BarPersen({
  persen,
  target,
  tempo,
  tanpaAngka = false,
  label = "Progres pendataan",
}: {
  persen: number;
  target?: number | null;
  tempo?: KodeTempo | null;
  tanpaAngka?: boolean;
  label?: string;
}) {
  const p = Math.max(0, Math.min(100, persen));
  const warna =
    p >= 100 ? "bg-emerald-500" : tempo === "TERTINGGAL" ? "bg-red-400" : tempo === "WASPADA" ? "bg-amber-500" : tempo === "AMAN" ? "bg-emerald-500" : "bg-blue-500";
  return (
    <div className="flex items-center gap-2.5">
      <div
        className="relative h-2.5 w-full overflow-hidden rounded-full bg-gray-100 ring-1 ring-inset ring-gray-200/70"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={p}
        aria-label={label}
      >
        <div className={`ui-grafik-x h-full rounded-full transition-all duration-300 ${warna}`} style={{ width: `${p}%` }} />
        {typeof target === "number" && target > 0 && target < 100 && (
          <div
            className="absolute inset-y-0 w-[2px] -translate-x-1/2 bg-slate-900/80 ring-1 ring-white/80"
            style={{ left: `${target}%` }}
            title={`Target hari ini ${target}%`}
            aria-hidden="true"
          />
        )}
      </div>
      {!tanpaAngka && <span className="w-10 shrink-0 text-right text-xs font-semibold tabular-nums text-gray-800">{p}%</span>}
    </div>
  );
}

const WARNA_SEBARAN = ["bg-red-400", "bg-orange-400", "bg-amber-400", "bg-lime-500", "bg-emerald-500"];

export interface PetugasSebaran {
  id: string;
  nama: string;
  pengawas?: string | null;
  persen: number;
  selesai: number;
  total: number;
}

/** Sama dengan rentang `sebaranPersen` di lib/monitoring. */
const indeksRentang = (persen: number) => (persen >= 100 ? 4 : persen >= 75 ? 3 : persen >= 50 ? 2 : persen >= 25 ? 1 : 0);

/**
 * P5.3f — Sebaran jumlah petugas per rentang persen (0–24, 25–49, 50–74, 75–99, 100). Batang horizontal CSS murni;
 * jumlah selalu tertulis. Batang diklik = daftar petugas di rentang itu (nama, pengawas, persen).
 * `petugas` hanya berisi petugas yang ikut dihitung di `sebaran`.
 */
export function BarSebaran({
  sebaran,
  petugas,
  judul = "Sebaran petugas menurut persen selesai",
  keterangan,
}: {
  sebaran: { rentang: string; jumlah: number }[];
  petugas: PetugasSebaran[];
  judul?: string;
  keterangan?: string;
}) {
  const [pilih, setPilih] = useState<number | null>(null);
  const total = sebaran.reduce((a, s) => a + s.jumlah, 0);
  const maks = Math.max(1, ...sebaran.map((s) => s.jumlah));
  const daftar =
    pilih === null
      ? []
      : petugas.filter((p) => indeksRentang(p.persen) === pilih).sort((a, b) => a.persen - b.persen || a.nama.localeCompare(b.nama, "id"));
  return (
    <div>
      <p className="text-xs font-medium text-gray-700">{judul}</p>
      {keterangan && <p className="text-[11px] text-gray-500">{keterangan}</p>}
      {total === 0 ? (
        <p className="mt-1 text-xs text-gray-500">Belum ada petugas dengan sampel utama.</p>
      ) : (
        <ul className="mt-2 space-y-1">
          {sebaran.map((s, i) => (
            <li key={s.rentang}>
              <button
                type="button"
                disabled={s.jumlah === 0}
                onClick={() => setPilih(pilih === i ? null : i)}
                aria-expanded={pilih === i && s.jumlah > 0}
                aria-label={`${s.rentang} persen: ${s.jumlah} petugas (${Math.round((s.jumlah / total) * 100)}% dari ${total})`}
                className={`flex min-h-11 w-full items-center gap-2 rounded px-1 text-left text-[11px] text-gray-600 transition-colors enabled:hover:bg-gray-50 sm:min-h-8 ${pilih === i && s.jumlah > 0 ? "bg-blue-50" : ""}`}
              >
                <span className="w-12 shrink-0 tabular-nums">{s.rentang}%</span>
                <span className="relative h-2.5 flex-1 overflow-hidden rounded-full bg-gray-100 ring-1 ring-inset ring-gray-200/60" aria-hidden="true">
                  {s.jumlah > 0 && (
                    <span
                      className={`ui-grafik-x absolute inset-y-0 left-0 rounded-full transition-all duration-300 ${WARNA_SEBARAN[i] ?? "bg-blue-500"}`}
                      style={{ width: `${(s.jumlah / maks) * 100}%` }}
                    />
                  )}
                </span>
                <span className="w-8 shrink-0 text-right font-semibold tabular-nums text-gray-800">{s.jumlah}</span>
              </button>
              {pilih === i && daftar.length > 0 && (
                <ul className="my-1 max-h-64 divide-y divide-gray-100 overflow-y-auto rounded-md border border-gray-200 bg-white">
                  {daftar.map((p) => (
                    <li key={p.id} className="flex items-center justify-between gap-3 px-3 py-2 text-xs">
                      <span className="min-w-0">
                        <span className="block break-words font-medium text-gray-900">{p.nama || "-"}</span>
                        <span className="block break-words text-[11px] text-gray-500">Pengawas: {p.pengawas || "Tanpa pengawas"}</span>
                      </span>
                      <span className="shrink-0 text-right tabular-nums">
                        <span className="block font-semibold text-gray-900">{p.persen}%</span>
                        <span className="block text-[11px] text-gray-500">{p.selesai}/{p.total}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export interface ItemTumpukSeratus {
  id: string;
  label: string;
  sublabel?: string;
  selesai: number;
  nonRespon: number;
  belum: number;
}

/**
 * 100% Stacked Column Chart (SVG/CSS murni, tanpa library, tanpa fetch).
 * Membandingkan proporsi Selesai / Non-respon / Belum antar kegiatan, ketua tim, atau pengawas.
 */
export function BarTumpukSeratus({
  items,
  judul = "Proporsi sampel (100%)",
  namaUtama = "Berhasil",
  namaTengah = "Non-respon",
  satuan = "sampel",
}: {
  items: ItemTumpukSeratus[];
  judul?: string;
  namaUtama?: string;
  namaTengah?: string;
  satuan?: string;
}) {
  if (items.length === 0) return null;

  const ringkas = items
    .map((it) => {
      const s = Math.max(0, it.selesai);
      const n = Math.max(0, it.nonRespon);
      const b = Math.max(0, it.belum);
      const tot = s + n + b;
      if (tot <= 0) return `${it.label}: belum ada ${satuan}`;
      const pS = Math.round((s / tot) * 100);
      const pN = Math.round((n / tot) * 100);
      const pB = Math.max(0, 100 - pS - pN);
      return `${it.label}: ${namaUtama.toLowerCase()} ${pS}%, ${namaTengah.toLowerCase()} ${pN}%, belum ${pB}%`;
    })
    .join("; ");

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-semibold text-gray-800">{judul}</p>
        <LegendaDonut namaUtama={namaUtama} namaTengah={namaTengah} />
      </div>

      <div className="overflow-x-auto pb-1">
        <div className="flex min-w-max items-stretch gap-3" role="img" aria-label={`${judul}. ${ringkas}.`}>
          {/* Sumbu Y */}
          <div className="flex h-40 shrink-0 flex-col justify-between pb-0.5 text-right text-[10px] tabular-nums text-gray-400" aria-hidden="true">
            <span>100%</span>
            <span>50%</span>
            <span>0%</span>
          </div>

          {/* Area kolom */}
          <div className="relative flex flex-1 items-end gap-3 border-b border-gray-300 px-1 sm:gap-4">
            {/* Garis bantu horizontal */}
            <div className="pointer-events-none absolute inset-x-0 top-0 border-t border-dashed border-gray-200" aria-hidden="true" />
            <div className="pointer-events-none absolute inset-x-0 top-1/2 border-t border-dashed border-gray-200" aria-hidden="true" />

            {items.map((it) => {
              const s = Math.max(0, it.selesai);
              const n = Math.max(0, it.nonRespon);
              const b = Math.max(0, it.belum);
              const tot = s + n + b;
              const pS = tot > 0 ? Math.round((s / tot) * 100) : 0;
              const pN = tot > 0 ? Math.round((n / tot) * 100) : 0;
              const pB = tot > 0 ? Math.max(0, 100 - pS - pN) : 0;
              const tip =
                tot > 0
                  ? `${it.label}\n${namaUtama}: ${s} (${pS}%)\n${namaTengah}: ${n} (${pN}%)\nBelum: ${b} (${pB}%)\nTotal: ${tot} ${satuan}`
                  : `${it.label}\nBelum ada ${satuan}`;

              return (
                <div key={it.id} className="group flex w-[4.5rem] shrink-0 flex-col items-center sm:w-20" title={tip}>
                  <div className="ui-grafik-y relative flex h-40 w-10 flex-col overflow-hidden rounded-t-md ring-1 ring-inset ring-black/5 transition-all group-hover:brightness-95 sm:w-12">
                    {tot <= 0 ? (
                      <div className="flex h-full w-full items-center justify-center text-[10px] font-medium text-gray-500" style={{ background: WARNA.kosong }}>
                        0
                      </div>
                    ) : (
                      <>
                        {b > 0 && (
                          <div
                            className="flex items-center justify-center text-[10px] font-semibold tabular-nums text-slate-700 transition-all duration-300"
                            style={{ height: `${pB}%`, background: WARNA.belum }}
                          >
                            {pB >= 18 ? `${pB}%` : ""}
                          </div>
                        )}
                        {n > 0 && (
                          <div
                            className="flex items-center justify-center text-[10px] font-semibold tabular-nums text-white transition-all duration-300"
                            style={{ height: `${pN}%`, background: WARNA.nonRespon }}
                          >
                            {pN >= 18 ? `${pN}%` : ""}
                          </div>
                        )}
                        {s > 0 && (
                          <div
                            className="flex items-center justify-center text-[10px] font-semibold tabular-nums text-white transition-all duration-300"
                            style={{ height: `${pS}%`, background: WARNA.selesai }}
                          >
                            {pS >= 18 ? `${pS}%` : ""}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Baris label di bawah garis dasar */}
        <div className="mt-1.5 flex min-w-max items-start gap-3">
          <div className="w-[26px] shrink-0" aria-hidden="true" />
          <div className="flex flex-1 gap-3 px-1 sm:gap-4">
            {items.map((it) => (
              <div key={it.id} className="w-[4.5rem] shrink-0 text-center sm:w-20" title={it.label}>
                <p className="line-clamp-3 break-words text-[11px] font-medium leading-tight text-gray-700">{it.label}</p>
                {it.sublabel && <p className="break-words text-[10px] tabular-nums text-gray-400">{it.sublabel}</p>}
                <p className="mt-0.5 text-[11px] tabular-nums leading-tight">
                  <span className="block text-emerald-700">{Math.max(0, it.selesai)} {namaUtama.toLowerCase()}</span>
                  <span className="block text-amber-700">{Math.max(0, it.nonRespon)} {namaTengah.toLowerCase()}</span>
                  <span className="block text-slate-600">{Math.max(0, it.belum)} belum</span>
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
