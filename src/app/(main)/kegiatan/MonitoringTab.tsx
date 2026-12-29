"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { hariIniWib, INTERVAL_REFRESH_MS, ringkasKpi, statusTempo } from "@/lib/monitoring";
import type { HasilTempo, KegiatanMonItem, KelompokKetuaTim } from "@/lib/monitoring";
import { useRefreshOtomatis } from "@/lib/refresh-otomatis";
import { BadgeTempo, BarPersen, BarTumpukSeratus, DonutSampel } from "./MonitoringChart";
import { IkonKeluarPenuh, IkonLayarPenuh, IkonSegarkan } from "@/components/ikon";
import PilihCari from "@/components/PilihCari";
import type { ItemTumpukSeratus } from "./MonitoringChart";

/**
 * P5.3e — Tab "Monitoring" di /kegiatan desktop (Aturan 18a–d): KPI + donut global + kelompok per Ketua Tim + bar per kegiatan.
 * Data: GET /api/kegiatan/monitoring?tab=aktif|arsip&q= (hanya GET; Viewer hanya-lihat). Fetch HANYA di sini; chart murni presentasi.
 * 403 dari route (Pengawas/Petugas murni) -> `onDitolak` (sakelar Monitoring disembunyikan oleh pemanggil).
 * Klik baris kegiatan mengarah ke halaman monitoring khusus `/kegiatan/[id]/monitoring`.
 */

interface Respons {
  kelompok: KelompokKetuaTim[];
  hanya_lihat: boolean;
  tahun_aktif: number | null;
  tab: "aktif" | "arsip";
  total_kegiatan: number;
}

const MAKS_KEGIATAN = 300; // = MAKS_KEGIATAN di route
const KUNCI_TANPA = "__tanpa__";

const input =
  "rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500";

const TOMBOL_IKON =
  "inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg border border-gray-300 bg-white text-gray-700 hover:bg-gray-50 disabled:opacity-40 sm:min-h-9 sm:min-w-9";

const MENIT_REFRESH = Math.round(INTERVAL_REFRESH_MS / 60000);

function fmtTgl(s: string | null | undefined): string {
  if (!s) return "-";
  const d = new Date(String(s).slice(0, 10) + "T00:00:00");
  if (Number.isNaN(d.getTime())) return String(s);
  return d.toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" });
}
function rentang(a: string | null | undefined, b: string | null | undefined): string {
  if (!a && !b) return "-";
  return String(a ?? "").slice(0, 10) === String(b ?? "").slice(0, 10) ? fmtTgl(a) : `${fmtTgl(a)} – ${fmtTgl(b)}`;
}
function fmtJam(d: Date): string {
  return d.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta" }).replace(".", ":");
}

/** Tempo kegiatan; kegiatan ARSIP tidak dinilai tempo. */
function tempoKegiatan(k: KegiatanMonItem, hariIni: string): HasilTempo | null {
  if (k.status_kegiatan === "ARSIP") return null;
  return statusTempo({ persen: k.persen, tglMulai: k.tgl_mulai, tglSelesai: k.tgl_selesai, hariIni });
}

/** "Tertinggal": tempo TERTINGGAL; bila tanggal kosong (tanpa tempo) -> masih ada petugas yang perlu perhatian. */
function tertinggal(k: KegiatanMonItem, hariIni: string): boolean {
  const t = tempoKegiatan(k, hariIni);
  return t ? t.status === "TERTINGGAL" : k.perlu_perhatian > 0;
}

async function panggil(url: string) {
  const r = await fetch(url, { cache: "no-store" });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let j: any = null;
  try {
    j = await r.json();
  } catch {
    /* body kosong */
  }
  if (r.status === 401) window.location.href = "/login";
  return { ok: r.ok, status: r.status, j };
}

function KartuKpi({ judul, nilai, ket, tone = "biasa" }: { judul: string; nilai: string; ket?: string; tone?: "biasa" | "bahaya" }) {
  return (
    <div className="rounded-lg border border-gray-200 bg-white p-3 shadow-sm">
      <p className="text-[11px] font-medium uppercase tracking-wide text-gray-500">{judul}</p>
      <p className={`mt-1 text-2xl font-semibold tabular-nums ${tone === "bahaya" ? "text-red-600" : "text-gray-900"}`}>{nilai}</p>
      {ket && <p className="mt-0.5 text-[11px] text-gray-500">{ket}</p>}
    </div>
  );
}

export default function MonitoringTab({ onDitolak, aktif = true }: { onDitolak?: () => void; aktif?: boolean }) {
  const [tab, setTab] = useState<"aktif" | "arsip">("aktif");
  const [qInput, setQInput] = useState("");
  const [q, setQ] = useState("");
  const [ketua, setKetua] = useState("");
  const [hanyaTertinggal, setHanyaTertinggal] = useState(false);
  const [data, setData] = useState<Respons | null>(null);
  const [qData, setQData] = useState("");
  const [memuat, setMemuat] = useState(true);
  const [galat, setGalat] = useState("");
  const [diperbarui, setDiperbarui] = useState<Date | null>(null);
  const [tertutup, setTertutup] = useState<Record<string, boolean>>({});

  const [penuh, setPenuh] = useState(false);
  const [bisaPenuh, setBisaPenuh] = useState(false);
  const akar = useRef<HTMLElement>(null);
  const noPermintaan = useRef(0);
  const tolakRef = useRef(onDitolak);
  useEffect(() => {
    tolakRef.current = onDitolak;
  }, [onDitolak]);

  useEffect(() => {
    const t = setTimeout(() => setQ(qInput.trim()), 350);
    return () => clearTimeout(t);
  }, [qInput]);

  const muat = useCallback(async () => {
    const no = ++noPermintaan.current;
    setMemuat(true);
    setGalat("");
    try {
      const p = new URLSearchParams({ tab });
      if (q) p.set("q", q);
      const r = await panggil(`/api/kegiatan/monitoring?${p.toString()}`);
      if (no !== noPermintaan.current) return; // jawaban usang
      if (r.status === 403) {
        tolakRef.current?.();
        setGalat(r.j?.error ?? "Akses ditolak.");
        setData(null);
        setMemuat(false);
        return;
      }
      if (!r.ok || !r.j) {
        setGalat(r.j?.error ?? "Gagal memuat monitoring.");
        setMemuat(false);
        return;
      }
      setData(r.j as Respons);
      setQData(q);
      setDiperbarui(new Date());
    } catch {
      if (no !== noPermintaan.current) return;
      setGalat("Gagal memuat monitoring. Periksa koneksi Anda.");
    }
    setMemuat(false);
  }, [tab, q]);

  useEffect(() => {
    void muat();
  }, [muat]);

  // P5.3h: penyegaran otomatis (INTERVAL_REFRESH_MS); berhenti saat galat, tab browser tersembunyi, atau tab Monitoring tidak aktif.
  useRefreshOtomatis({ muat, memuat, galat: !!galat, diperbarui, aktif, elemenRef: akar });

  // P5.3h: layar penuh (Fullscreen API) pada kontainer tab; tombol disembunyikan bila peramban tidak mendukung (mis. iPhone).
  useEffect(() => {
    setBisaPenuh(typeof document !== "undefined" && !!document.fullscreenEnabled);
    const ubah = () => setPenuh(!!akar.current && document.fullscreenElement === akar.current);
    document.addEventListener("fullscreenchange", ubah);
    return () => document.removeEventListener("fullscreenchange", ubah);
  }, []);

  useEffect(() => {
    // Tab Monitoring ditutup saat layar penuh -> keluar dari layar penuh.
    if (!aktif && document.fullscreenElement === akar.current) void document.exitFullscreen().catch(() => undefined);
  }, [aktif]);

  async function ubahLayarPenuh() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await akar.current?.requestFullscreen();
    } catch {
      /* ditolak peramban: abaikan */
    }
  }

  const hariIni = hariIniWib();
  // 283: data milik tab/pencarian lain tidak ditampilkan di bawah pilihan baru.
  const usang = !!data && (data.tab !== tab || qData !== q);

  const opsiKetua = useMemo(
    () => (data?.kelompok ?? []).map((k) => ({ kunci: k.ketua_tim_id ?? KUNCI_TANPA, nama: k.ketua_tim_nama })),
    [data],
  );
  const ketuaAktif = opsiKetua.some((o) => o.kunci === ketua) ? ketua : "";

  const kelompokTampil = useMemo(() => {
    const hasil: KelompokKetuaTim[] = [];
    for (const k of data?.kelompok ?? []) {
      if (ketuaAktif && (k.ketua_tim_id ?? KUNCI_TANPA) !== ketuaAktif) continue;
      const kegiatan = hanyaTertinggal ? k.kegiatan.filter((x) => tertinggal(x, hariIni)) : k.kegiatan;
      if (kegiatan.length > 0) hasil.push({ ...k, kegiatan });
    }
    return hasil;
  }, [data, ketuaAktif, hanyaTertinggal, hariIni]);

  const semuaTampil = useMemo(() => kelompokTampil.flatMap((k) => k.kegiatan), [kelompokTampil]);
  const kpi = useMemo(() => ringkasKpi(semuaTampil, hariIni), [semuaTampil, hariIni]);

  const dataTumpukGlobal = useMemo<{ judul: string; items: ItemTumpukSeratus[] }>(() => {
    if (kelompokTampil.length > 1) {
      return {
        judul: "Perbandingan proporsi sampel per Ketua Tim",
        items: kelompokTampil.map((k) => {
          const rk = ringkasKpi(k.kegiatan, hariIni);
          const tangani = Math.max(0, Math.min(rk.ditangani, rk.utama));
          const nonRespon = Math.max(0, Math.min(rk.non_respon, tangani));
          const selesai = Math.max(0, tangani - nonRespon);
          const belum = Math.max(0, rk.utama - tangani);
          return {
            id: k.ketua_tim_id ?? KUNCI_TANPA,
            label: k.ketua_tim_nama,
            sublabel: `${rk.kegiatan} keg · ${rk.utama}`,
            selesai,
            nonRespon,
            belum,
          };
        }),
      };
    }
    return {
      judul: "Perbandingan proporsi sampel per kegiatan",
      items: semuaTampil.map((x) => {
        const tangani = Math.max(0, Math.min(x.ditangani, x.utama));
        const nonRespon = Math.max(0, Math.min(x.non_respon, tangani));
        const selesai = Math.max(0, tangani - nonRespon);
        const belum = Math.max(0, x.utama - tangani);
        return {
          id: x.kegiatan_id,
          label: x.nama_kegiatan,
          sublabel: `${x.utama} sampel`,
          selesai,
          nonRespon,
          belum,
        };
      }),
    };
  }, [kelompokTampil, semuaTampil, hariIni]);

  return (
    <section ref={akar} className={`space-y-4 ${penuh ? "overflow-y-auto bg-gray-50 p-4" : ""}`}>
      <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-lg border border-gray-200 bg-white px-3 py-2.5 shadow-sm sm:px-4 sm:py-3">
        <div className="inline-flex rounded-full bg-gray-100 p-0.5 text-xs sm:text-sm">
          {(["aktif", "arsip"] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className={`whitespace-nowrap rounded-full px-3 py-1 font-medium transition-colors ${
                tab === t ? "bg-white text-blue-700 shadow-sm" : "text-gray-600 hover:text-gray-900"
              }`}
            >
              {t === "aktif" ? `Kegiatan ${data?.tahun_aktif ?? ""}`.trim() : "Arsip"}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs text-gray-500">
          {data?.hanya_lihat && (
            <span className="inline-flex items-center rounded-full bg-indigo-50 px-2.5 py-0.5 font-medium text-indigo-700 ring-1 ring-inset ring-indigo-200">
              Hanya-lihat
            </span>
          )}
          {diperbarui && (
            <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-gray-50 px-2.5 py-0.5 ring-1 ring-inset ring-gray-200">
              <span className={`h-1.5 w-1.5 rounded-full ${galat ? "bg-red-500" : "bg-emerald-500"}`} aria-hidden="true" />
              {fmtJam(diperbarui)} WIB · {galat ? "otomatis berhenti" : `tiap ${MENIT_REFRESH} mnt`}
            </span>
          )}
          <button type="button" onClick={() => void muat()} disabled={memuat} aria-label="Segarkan" title="Segarkan" className={TOMBOL_IKON}>
            <span className={memuat ? "animate-spin" : ""}>
              <IkonSegarkan />
            </span>
          </button>
          {bisaPenuh && (
            <button type="button" onClick={() => void ubahLayarPenuh()} aria-pressed={penuh} aria-label={penuh ? "Keluar layar penuh" : "Layar penuh"} title={penuh ? "Keluar layar penuh" : "Layar penuh"} className={TOMBOL_IKON}>
              {penuh ? <IkonKeluarPenuh /> : <IkonLayarPenuh />}
            </button>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2.5 rounded-lg border border-gray-200 bg-white px-3 py-2.5 shadow-sm sm:gap-3 sm:px-4 sm:py-3">
        <div className="relative min-w-0 flex-1 sm:max-w-xs lg:max-w-sm">
          <input
            value={qInput}
            onChange={(e) => setQInput(e.target.value)}
            placeholder="Cari nama atau kode kegiatan…"
            className={`${input} w-full pr-8`}
          />
          {qInput && (
            <button
              type="button"
              onClick={() => setQInput("")}
              aria-label="Hapus pencarian kegiatan"
              className="absolute inset-y-0 right-0 flex w-8 items-center justify-center text-gray-400 transition-colors hover:text-gray-700"
            >
              ×
            </button>
          )}
        </div>
        <label className="flex min-h-11 items-center gap-2 text-sm text-gray-700">
          <input type="checkbox" checked={hanyaTertinggal} onChange={(e) => setHanyaTertinggal(e.target.checked)} />
          Hanya yang tertinggal
        </label>
        <details className="text-sm">
          <summary className="flex min-h-11 cursor-pointer items-center px-2 text-blue-700">{ketuaAktif ? "Filter (1)" : "Filter"}</summary>
          <div className="w-64">
            <PilihCari label="Filter Ketua Tim" className={`${input} w-full`} value={ketuaAktif} onChange={setKetua} kosong="Semua Ketua Tim" opsi={opsiKetua.map((o) => ({ value: o.kunci, label: o.nama }))} />
          </div>
        </details>
      </div>

      {galat && (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">
          <span>{galat}</span>
          <button type="button" onClick={() => void muat()} className="font-medium underline">
            Coba lagi
          </button>
        </div>
      )}

      {data && !usang && data.total_kegiatan >= MAKS_KEGIATAN && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
          Daftar terpotong di {MAKS_KEGIATAN} kegiatan; persempit dengan pencarian agar angka ringkasan sesuai.
        </div>
      )}

      {(!data || usang) && memuat && (
        <div className="space-y-3" aria-busy="true">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="h-20 animate-pulse rounded-lg bg-slate-200" />
            ))}
          </div>
          <div className="h-40 animate-pulse rounded-lg bg-slate-200" />
        </div>
      )}

      {data && !usang && (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <KartuKpi judul="Kegiatan" nilai={String(kpi.kegiatan)} ket={tab === "aktif" ? "Lapangan, tahun aktif" : "Lapangan, arsip"} />
            <KartuKpi judul="Selesai" nilai={kpi.utama > 0 ? `${kpi.persen}%` : "—"} ket={`${kpi.ditangani.toLocaleString("id-ID")} dari ${kpi.utama.toLocaleString("id-ID")} sampel · Termasuk non-respon`} />
            <KartuKpi
              judul="Tertinggal"
              nilai={`${kpi.kegiatan_tertinggal} kegiatan`}
              ket={`${kpi.petugas_tertinggal} petugas perlu perhatian`}
              tone={kpi.kegiatan_tertinggal > 0 ? "bahaya" : "biasa"}
            />
            <KartuKpi judul="Non-respon" nilai={kpi.utama > 0 ? `${kpi.rasio_non_respon}%` : "—"} ket={`${kpi.non_respon} sampel`} />
          </div>

          <div className="grid gap-4 rounded-lg border border-gray-200 bg-white p-4 shadow-sm lg:grid-cols-[auto_minmax(0,1fr)] lg:items-center">
            <div className="flex flex-col items-center gap-2">
              <DonutSampel utama={kpi.utama} ditangani={kpi.ditangani} nonRespon={kpi.non_respon} persen={kpi.persen} judul="Seluruh kegiatan yang tampil" />
              <ul className="flex gap-3 text-sm font-semibold tabular-nums text-gray-900">
                {[
                  { teks: "Berhasil", n: Math.max(0, kpi.ditangani - kpi.non_respon), warna: "bg-emerald-500" },
                  { teks: "Non-respon", n: kpi.non_respon, warna: "bg-amber-500" },
                  { teks: "Belum", n: Math.max(0, kpi.utama - kpi.ditangani), warna: "bg-slate-300" },
                ].map((x) => (
                  <li key={x.teks} title={x.teks} className="flex items-center gap-1">
                    <span className={`h-2.5 w-2.5 rounded-full ${x.warna}`} aria-hidden="true" />
                    {x.n.toLocaleString("id-ID")}
                    <span className="sr-only">{x.teks}</span>
                  </li>
                ))}
              </ul>
            </div>
            {dataTumpukGlobal.items.length > 0 && (
              <div className="min-w-0 border-t border-gray-100 pt-4 lg:border-l lg:border-t-0 lg:pl-5 lg:pt-0">
                <BarTumpukSeratus items={dataTumpukGlobal.items} judul={dataTumpukGlobal.judul} />
              </div>
            )}
          </div>

          {kelompokTampil.length === 0 && !memuat && (
            <p className="rounded-lg border border-gray-200 bg-white px-4 py-6 text-center text-sm text-gray-500 shadow-sm">
              {hanyaTertinggal && (data.kelompok.length > 0)
                ? "Tidak ada kegiatan yang tertinggal."
                : q
                  ? "Tidak ada kegiatan yang cocok dengan pencarian."
                  : tab === "aktif"
                    ? "Belum ada kegiatan Lapangan yang dapat dipantau."
                    : "Belum ada kegiatan Lapangan di arsip."}
            </p>
          )}

          {kelompokTampil.map((k) => {
            const kunci = k.ketua_tim_id ?? KUNCI_TANPA;
            const rk = ringkasKpi(k.kegiatan, hariIni);
            const lipat = tertutup[kunci] ?? (kelompokTampil.length > 1 && rk.kegiatan_tertinggal === 0);
            return (
              <section key={kunci} className={`overflow-hidden rounded-lg border border-gray-200 bg-white shadow-sm ${!lipat ? "border-l-4 border-l-blue-500" : ""}`}>
                <button
                  type="button"
                  onClick={() => setTertutup((p) => ({ ...p, [kunci]: !lipat }))}
                  aria-expanded={!lipat}
                  className={`flex w-full items-center gap-4 px-4 py-3 text-left transition-colors ${!lipat ? "bg-slate-50/70 hover:bg-slate-50" : "hover:bg-gray-50"}`}
                >
                  <DonutSampel utama={rk.utama} ditangani={rk.ditangani} nonRespon={rk.non_respon} persen={rk.persen} ukuran={56} tebal={8} judul={k.ketua_tim_nama} />
                  <div className="min-w-0 flex-1">
                    <h3 className="break-words text-sm font-semibold text-gray-900">{k.ketua_tim_nama}</h3>
                    <p className="text-xs text-gray-500">
                      {rk.kegiatan} kegiatan · {rk.ditangani}/{rk.utama} sampel selesai (termasuk non-respon)
                      {rk.kegiatan_tertinggal > 0 && <span className="text-red-600"> · {rk.kegiatan_tertinggal} tertinggal</span>}
                    </p>
                  </div>
                  <span className="text-xs text-gray-400" aria-hidden="true">
                    {lipat ? "▸ Buka" : "▾ Lipat"}
                  </span>
                </button>

                {!lipat && (
                  <ul className="divide-y divide-gray-100 border-t border-gray-200">
                    {k.kegiatan.map((x) => {
                      const tempo = tempoKegiatan(x, hariIni);
                      return (
                        <li key={x.kegiatan_id}>
                          <Link
                            href={`/kegiatan/${x.kegiatan_id}/monitoring`}
                            className="block w-full px-4 py-3 text-left transition-colors hover:bg-gray-50"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="min-w-0 flex-1 basis-48">
                                <p className="break-words text-sm font-medium text-gray-900">{x.nama_kegiatan}</p>
                                <p className="text-xs text-gray-500">{rentang(x.tgl_mulai, x.tgl_selesai)}</p>
                              </div>
                              <div className="flex items-center gap-2">
                                {x.status_kegiatan === "ARSIP" && <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-700">ARSIP</span>}
                                <BadgeTempo tempo={tempo} />
                                <span className="text-xs font-medium text-blue-700" aria-hidden="true">
                                  Monitoring →
                                </span>
                              </div>
                            </div>
                            <div className="mt-2 grid grid-cols-1 items-center gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
                              <BarPersen persen={x.persen} target={tempo?.target ?? null} tempo={tempo?.status ?? null} label={`Progres ${x.nama_kegiatan}`} />
                              <p className="text-xs tabular-nums text-gray-600">
                                {x.utama > 0 ? `${x.ditangani}/${x.utama} sampel` : "Belum ada sampel"} · Non-respon {x.non_respon} · Dialihkan {x.dialihkan} ·{" "}
                                <span className={x.perlu_perhatian > 0 ? "font-medium text-amber-700" : ""}>{x.perlu_perhatian} petugas perlu perhatian</span>
                              </p>
                            </div>
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            );
          })}
        </>
      )}
    </section>
  );
}
