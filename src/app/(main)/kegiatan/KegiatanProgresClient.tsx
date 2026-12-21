"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import type { ProgresKegiatan } from "@/lib/progres";
import { BarTahap, ChecklistTahap } from "./ProgresKomponen";
import MonitoringTab from "./MonitoringTab";

/**
 * P3.3 — Daftar kegiatan dengan progress bar per tahap (data: GET /api/kegiatan + GET /api/kegiatan/progres).
 * P5.3e — sakelar "Daftar | Monitoring" (komponen default di bagian bawah file; Monitoring = MonitoringTab.tsx).
 */

type Tipe = "RAPAT_RUTIN" | "LAPANGAN";

interface Item {
  kegiatan_id: string;
  kode_kegiatan: string;
  nama_kegiatan: string;
  tipe_kegiatan: Tipe;
  ketua_tim_nama: string | null;
  tgl_mulai: string;
  tgl_selesai: string;
  lokasi_pelatihan: string;
  status_kegiatan: string;
  peran_saya: string[];
  /** P3.4: hak per kegiatan dari GET /api/kegiatan (opsional; server tetap memeriksa ulang). */
  hak?: { bisaUbah?: boolean };
}

const NAMA_TIPE: Record<Tipe, string> = { RAPAT_RUTIN: "Rapat Rutin", LAPANGAN: "Lapangan" };
const WARNA_STATUS: Record<string, string> = {
  DRAFT: "bg-gray-100 text-gray-700",
  AKTIF: "bg-green-50 text-green-700",
  SELESAI: "bg-blue-50 text-blue-700",
  ARSIP: "bg-amber-50 text-amber-700",
};
const input =
  "w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500";

function fmtTgl(s: string): string {
  if (!s) return "-";
  const d = new Date(String(s).slice(0, 10) + "T00:00:00");
  if (Number.isNaN(d.getTime())) return s;
  return d.toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" });
}
function rentang(a: string, b: string): string {
  return String(a).slice(0, 10) === String(b).slice(0, 10) ? fmtTgl(a) : `${fmtTgl(a)} – ${fmtTgl(b)}`;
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
  return { ok: r.ok, j };
}

function DaftarKegiatan() {
  const [tab, setTab] = useState<"aktif" | "arsip">("aktif");
  const [qInput, setQInput] = useState("");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [items, setItems] = useState<Item[]>([]);
  const [total, setTotal] = useState(0);
  const [pageSize, setPageSize] = useState(20);
  const [tahunAktif, setTahunAktif] = useState<number | null>(null);
  const [memuat, setMemuat] = useState(true);
  const [galat, setGalat] = useState("");
  /** P5.3g: Viewer (peran_saya memuat "Viewer") -> tautan tulis disembunyikan. Hanya naik ke true, tidak di-reset saat ganti tab/halaman. */
  const [viewer, setViewer] = useState(false);

  const [progres, setProgres] = useState<Record<string, ProgresKegiatan>>({});
  const [memuatProgres, setMemuatProgres] = useState(false);
  const [galatProgres, setGalatProgres] = useState("");
  const [belumLengkap, setBelumLengkap] = useState(false);
  /** kegiatan_id -> nomor tahap yang sedang dibuka rinciannya */
  const [terbuka, setTerbuka] = useState<Record<string, number | null>>({});

  useEffect(() => {
    const t = setTimeout(() => {
      setQ(qInput.trim());
      setPage(1);
    }, 350);
    return () => clearTimeout(t);
  }, [qInput]);

  const muatProgres = useCallback(async (daftar: Item[]) => {
    setGalatProgres("");
    setProgres({});
    if (daftar.length === 0) return;
    setMemuatProgres(true);
    const r = await panggil(`/api/kegiatan/progres?ids=${daftar.map((x) => x.kegiatan_id).join(",")}`);
    if (!r.ok) setGalatProgres(r.j?.error ?? "Gagal memuat progres.");
    else setProgres(r.j.items ?? {});
    setMemuatProgres(false);
  }, []);

  const muat = useCallback(async () => {
    setMemuat(true);
    setGalat("");
    const p = new URLSearchParams({ tab, page: String(page) });
    if (q) p.set("q", q);
    const r = await panggil(`/api/kegiatan?${p.toString()}`);
    if (!r.ok) {
      setGalat(r.j?.error ?? "Gagal memuat daftar kegiatan.");
      setItems([]);
      setTotal(0);
      setMemuat(false);
      return;
    }
    const daftar: Item[] = r.j.items ?? [];
    setItems(daftar);
    if (daftar.some((x) => x.peran_saya.includes("Viewer") && !x.hak?.bisaUbah)) setViewer(true);
    setTotal(r.j.total ?? 0);
    setPageSize(r.j.pageSize ?? 20);
    setTahunAktif(r.j.tahun_aktif ?? null);
    setMemuat(false);
    void muatProgres(daftar);
  }, [tab, page, q, muatProgres]);

  useEffect(() => {
    void muat();
  }, [muat]);

  const tampil = belumLengkap
    ? items.filter((it) => {
        const pr = progres[it.kegiatan_id];
        return !pr || pr.perlu_perhatian > 0;
      })
    : items;
  const jumlahHalaman = Math.max(1, Math.ceil(total / pageSize));

  return (
    <section className="rounded-lg border border-gray-200 bg-white shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-gray-200 px-3 py-2.5 sm:px-4 sm:py-3">
        <div className="inline-flex rounded-full bg-gray-100 p-0.5 text-xs sm:text-sm">
          {(["aktif", "arsip"] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => {
                setTab(t);
                setPage(1);
              }}
              className={`whitespace-nowrap rounded-full px-3 py-1 font-medium transition-colors ${
                tab === t ? "bg-white text-blue-700 shadow-sm" : "text-gray-600 hover:text-gray-900"
              }`}
            >
              {t === "aktif" ? `Kegiatan ${tahunAktif ?? ""}` : "Arsip"}
            </button>
          ))}
        </div>
        {viewer ? (
          <span className="inline-flex rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-medium text-indigo-700 ring-1 ring-inset ring-indigo-200">
            Mode hanya-lihat
          </span>
        ) : (
          <Link href="/dashboard" className="text-xs font-medium text-blue-700 hover:underline">
            Tambah / ubah / arsipkan kegiatan → Dashboard
          </Link>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2.5 border-b border-gray-100 px-3 py-2.5 sm:gap-3 sm:px-4 sm:py-3">
        <div className="relative min-w-0 flex-1 sm:max-w-xs lg:max-w-sm">
          <input
            value={qInput}
            onChange={(e) => setQInput(e.target.value)}
            placeholder="Cari nama atau kode kegiatan…"
            className={`${input} pr-8`}
          />
          {qInput && (
            <button
              type="button"
              onClick={() => setQInput("")}
              aria-label="Hapus pencarian"
              className="absolute inset-y-0 right-0 flex w-8 items-center justify-center text-gray-400 transition-colors hover:text-gray-700"
            >
              ×
            </button>
          )}
        </div>
        <label className="flex items-center gap-2 text-sm text-gray-700">
          <input type="checkbox" checked={belumLengkap} onChange={(e) => setBelumLengkap(e.target.checked)} />
          Hanya yang belum lengkap
        </label>
      </div>

      {galat && <div className="mx-4 mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{galat}</div>}
      {galatProgres && (
        <div className="mx-4 mt-3 flex items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
          <span>{galatProgres}</span>
          <button onClick={() => void muatProgres(items)} className="font-medium underline">
            Coba lagi
          </button>
        </div>
      )}

      <div className="divide-y divide-gray-100">
        {memuat &&
          [0, 1, 2].map((i) => (
              <div key={i} className="space-y-3 px-3 py-3 sm:px-4 sm:py-4">
              <div className="h-3 w-1/2 animate-pulse rounded bg-gray-100" />
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                {[0, 1, 2, 3, 4].map((n) => (
                  <div key={n} className="h-14 animate-pulse rounded-lg bg-gray-100" />
                ))}
              </div>
            </div>
          ))}

        {!memuat &&
          tampil.map((it) => {
            const pr = progres[it.kegiatan_id];
            const buka = terbuka[it.kegiatan_id] ?? null;
            const tahapBuka = pr?.tahap.find((t) => t.tahap === buka) ?? null;
            return (
              <article key={it.kegiatan_id} className="px-4 py-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-semibold text-gray-900">
                        <Link href={`/kegiatan/${it.kegiatan_id}`} className="hover:text-blue-700 hover:underline">
                          {it.nama_kegiatan}
                        </Link>
                      </h3>
                      <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${WARNA_STATUS[it.status_kegiatan] ?? "bg-gray-100 text-gray-700"}`}>
                        {it.status_kegiatan}
                      </span>
                      <span className="rounded-full bg-gray-100 px-2 py-0.5 text-[11px] font-medium text-gray-600">{NAMA_TIPE[it.tipe_kegiatan]}</span>
                    </div>
                    <p className="mt-1 text-xs text-gray-500">
                      {it.kode_kegiatan} · {rentang(it.tgl_mulai, it.tgl_selesai)} · {it.lokasi_pelatihan}
                    </p>
                    <p className="mt-1 text-xs text-gray-500">
                      Ketua Tim: {it.ketua_tim_nama ?? "-"}
                      {it.peran_saya.length > 0 && <span className="text-blue-700"> · Peran Anda: {it.peran_saya.join(", ")}</span>}
                    </p>
                  </div>
                  <div className="text-right">
                    {pr ? (
                      <>
                        <p className="text-lg font-semibold text-gray-900">{pr.persen_total === null ? "—" : `${pr.persen_total}%`}</p>
                        <p className="text-[11px] text-gray-500">
                          {pr.perlu_perhatian > 0 ? `${pr.perlu_perhatian} tahap perlu diisi` : pr.persen_total === 100 ? "Semua tahap lengkap" : "Keseluruhan"}
                        </p>
                      </>
                    ) : (
                      memuatProgres && <div className="h-8 w-14 animate-pulse rounded bg-gray-100" />
                    )}
                  </div>
                </div>

                <div className={`mt-3 grid gap-2 ${it.tipe_kegiatan === "LAPANGAN" ? "grid-cols-2 sm:grid-cols-5" : "grid-cols-1 sm:max-w-xs"}`}>
                  {pr
                    ? pr.tahap.map((t) => (
                        <BarTahap
                          key={t.tahap}
                          t={t}
                          terpilih={buka === t.tahap}
                          onKlik={() => setTerbuka((p) => ({ ...p, [it.kegiatan_id]: p[it.kegiatan_id] === t.tahap ? null : t.tahap }))}
                        />
                      ))
                    : (it.tipe_kegiatan === "LAPANGAN" ? [1, 2, 3, 4, 5] : [1]).map((n) => (
                        <div key={n} className="h-[3.75rem] animate-pulse rounded-lg border border-gray-100 bg-gray-50" />
                      ))}
                </div>

                {tahapBuka && (
                  <div className="mt-3 rounded-lg border border-gray-200 bg-gray-50 p-3">
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <h4 className="text-xs font-semibold text-gray-800">
                        Tahap {tahapBuka.tahap}. {tahapBuka.nama}
                      </h4>
                      <Link href={`/kegiatan/${it.kegiatan_id}?tahap=${tahapBuka.tahap}`} className="text-xs text-blue-700 hover:underline">
                        Buka tahap ini →
                      </Link>
                    </div>
                    <ChecklistTahap t={tahapBuka} />
                  </div>
                )}
              </article>
            );
          })}
      </div>

      {!memuat && !galat && tampil.length === 0 && (
        <p className="border-t border-gray-100 px-4 py-6 text-center text-sm text-gray-500">
          {belumLengkap && items.length > 0
            ? "Semua kegiatan di halaman ini sudah lengkap."
            : q
              ? "Tidak ada kegiatan yang cocok dengan pencarian."
              : tab === "aktif"
                ? "Belum ada kegiatan. Tambahkan lewat Dashboard."
                : "Belum ada kegiatan di arsip."}
        </p>
      )}

      {total > pageSize && (
        <div className="flex items-center justify-between border-t border-gray-100 px-4 py-3 text-sm text-gray-600">
          <span>
            Halaman {page} dari {jumlahHalaman} · {total} kegiatan
          </span>
          <div className="flex gap-2">
            <button disabled={page <= 1 || memuat} onClick={() => setPage(page - 1)} className="rounded-lg border border-gray-300 px-3 py-1 disabled:opacity-40">
              Sebelumnya
            </button>
            <button disabled={page >= jumlahHalaman || memuat} onClick={() => setPage(page + 1)} className="rounded-lg border border-gray-300 px-3 py-1 disabled:opacity-40">
              Berikutnya
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

/**
 * P5.3e — Sakelar "Daftar | Monitoring" (Aturan 18a, 18f). Monitoring dimuat baru saat pertama dibuka; Daftar tetap terpasang
 * (hanya disembunyikan) agar pencarian/halamannya tidak hilang. `lib/auth.ts` belum punya helper peran pengelola di server,
 * jadi sakelar disembunyikan setelah route monitoring membalas 403 (Pengawas/Petugas murni).
 */
export default function KegiatanProgresClient() {
  const [mode, setMode] = useState<"daftar" | "monitoring">("daftar");
  const [sudahBuka, setSudahBuka] = useState(false);
  const [bisaMonitoring, setBisaMonitoring] = useState(true);

  const pilih = (m: "daftar" | "monitoring") => {
    setMode(m);
    if (m === "monitoring") setSudahBuka(true);
  };
  const tolak = useCallback(() => {
    setBisaMonitoring(false);
    setMode("daftar");
  }, []);

  return (
    <div className="space-y-4">
      {bisaMonitoring && (
        <div
          className="inline-flex gap-1 rounded-xl border border-gray-200 bg-gray-100/80 p-1 text-sm shadow-sm"
          role="tablist"
          aria-label="Tampilan halaman kegiatan"
        >
          {(["daftar", "monitoring"] as const).map((m) => (
            <button
              key={m}
              type="button"
              role="tab"
              aria-selected={mode === m}
              onClick={() => pilih(m)}
              className={`rounded-lg px-4 py-1.5 font-medium transition-colors ${
                mode === m ? "bg-white text-blue-700 shadow-sm" : "text-gray-600 hover:text-gray-900"
              }`}
            >
              {m === "daftar" ? "Daftar" : "Monitoring"}
            </button>
          ))}
        </div>
      )}
      <div className={mode === "daftar" ? "" : "hidden"}>
        <DaftarKegiatan />
      </div>
      {bisaMonitoring && sudahBuka && (
        <div className={mode === "monitoring" ? "" : "hidden"}>
          <MonitoringTab onDitolak={tolak} />
        </div>
      )}
    </div>
  );
}
