"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import type { ProgresKegiatan } from "@/lib/progres";
import { BarTahap, ChecklistTahap } from "./ProgresKomponen";
import { KeadaanGagal, KeadaanKosong, LencanaKegiatan, Segmen, Status } from "@/components/ui";

/**
 * P3.3 — Daftar kegiatan dengan progress bar per tahap (data: GET /api/kegiatan + GET /api/kegiatan/progres).
 * UI.6 — Monitoring pindah ke halaman /monitoring.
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
const input =
  "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500";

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
  try {
    const r = await fetch(url, { cache: "no-store" });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let j: any = null;
    try {
      j = await r.json();
    } catch {
      /* body kosong */
    }
    if (r.status === 401) window.location.href = "/login";
    return { ok: r.ok && !!j, j };
  } catch {
    return { ok: false, j: { error: "Koneksi bermasalah. Periksa internet Anda." } };
  }
}

export default function KegiatanProgresClient() {
  const awal = useSearchParams();
  const [tab, setTab] = useState<"aktif" | "arsip">(awal.get("tab") === "arsip" ? "arsip" : "aktif");
  const [qInput, setQInput] = useState(awal.get("q") ?? "");
  const [q, setQ] = useState((awal.get("q") ?? "").trim());
  const [page, setPage] = useState(Math.max(1, Number(awal.get("page")) || 1));
  const [tahun, setTahun] = useState(awal.get("tahun") ?? "");
  /** Nomor urut permintaan: respons lama diabaikan. */
  const urutDaftar = useRef(0);
  const urutProgres = useRef(0);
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
    const baru = qInput.trim();
    if (baru === q) return;
    const t = setTimeout(() => {
      setQ(baru);
      setPage(1);
    }, 350);
    return () => clearTimeout(t);
  }, [qInput, q]);

  // Tab, pencarian, halaman, dan tahun disimpan di URL agar tidak hilang saat kembali dari detail.
  useEffect(() => {
    const p = new URLSearchParams();
    if (tab === "arsip") p.set("tab", tab);
    if (q) p.set("q", q);
    if (page > 1) p.set("page", String(page));
    if (tab === "arsip" && tahun) p.set("tahun", tahun);
    const s = p.toString();
    window.history.replaceState(null, "", s ? `?${s}` : window.location.pathname);
    try {
      sessionStorage.setItem("asal-kegiatan", s ? `/kegiatan?${s}` : "/kegiatan");
    } catch {
      /* tidak penting */
    }
  }, [tab, q, page, tahun]);

  const muatProgres = useCallback(async (daftar: Item[]) => {
    const urut = ++urutProgres.current;
    setGalatProgres("");
    setProgres({});
    setMemuatProgres(daftar.length > 0);
    if (daftar.length === 0) return;
    const r = await panggil(`/api/kegiatan/progres?ids=${daftar.map((x) => x.kegiatan_id).join(",")}`);
    if (urut !== urutProgres.current) return;
    if (!r.ok) setGalatProgres(r.j?.error ?? "Gagal memuat progres.");
    else setProgres(r.j.items ?? {});
    setMemuatProgres(false);
  }, []);

  const muat = useCallback(async () => {
    const urut = ++urutDaftar.current;
    urutProgres.current++; // progres milik daftar lama tidak dipakai lagi
    setMemuat(true);
    setGalat("");
    const p = new URLSearchParams({ tab, page: String(page) });
    if (q) p.set("q", q);
    if (tab === "arsip" && tahun) p.set("tahun", tahun);
    const r = await panggil(`/api/kegiatan?${p.toString()}`);
    if (urut !== urutDaftar.current) return;
    if (!r.ok) {
      setGalat(r.j?.error ?? "Gagal memuat daftar kegiatan.");
      setItems([]);
      setTotal(0);
      setMemuat(false);
      return;
    }
    const daftar: Item[] = r.j.items ?? [];
    if (daftar.length === 0 && page > 1) {
      setPage(1);
      return;
    }
    setItems(daftar);
    if (daftar.some((x) => x.peran_saya.includes("Viewer") && !x.hak?.bisaUbah)) setViewer(true);
    setTotal(r.j.total ?? 0);
    setPageSize(r.j.pageSize ?? 20);
    setTahunAktif(r.j.tahun_aktif ?? null);
    setMemuat(false);
    void muatProgres(daftar);
  }, [tab, page, q, tahun, muatProgres]);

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
    <section className="rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-slate-200 px-3 py-2.5 sm:px-4 sm:py-3">
        <Segmen label="Daftar kegiatan" aktif={tab} onPilih={(v) => { setTab(v); setPage(1); }} pilihan={[{ id: "aktif", nama: `Kegiatan ${tahunAktif ?? ""}` }, { id: "arsip", nama: "Arsip" }]} />
        {viewer ? (
          <span className="inline-flex rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-medium text-indigo-700 ring-1 ring-inset ring-indigo-200">
            Mode hanya-lihat
          </span>
        ) : (
          <Link href="/dashboard" className="text-xs font-medium text-blue-700 hover:underline">
            Kelola di Dashboard
          </Link>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2.5 border-b border-slate-100 px-3 py-2.5 sm:gap-3 sm:px-4 sm:py-3">
        <div className="relative min-w-0 flex-1 sm:max-w-xs lg:max-w-sm">
          <input
            value={qInput}
            onChange={(e) => setQInput(e.target.value)}
            placeholder="Cari nama atau kode kegiatan…"
            className={`${input} pr-10`}
          />
          {qInput && (
            <button
              type="button"
              onClick={() => setQInput("")}
              aria-label="Hapus pencarian"
              className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-slate-400 transition-colors hover:text-slate-700"
            >
              ×
            </button>
          )}
        </div>
        {tab === "arsip" && tahunAktif && (
          <select
            aria-label="Tahun arsip"
            value={tahun}
            onChange={(e) => {
              setTahun(e.target.value);
              setPage(1);
            }}
            className="min-h-11 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900"
          >
            <option value="">Semua tahun</option>
            {[0, 1, 2, 3, 4, 5].map((n) => (
              <option key={n} value={tahunAktif - n}>
                {tahunAktif - n}
              </option>
            ))}
          </select>
        )}
        <label className="flex min-h-11 items-center gap-2 text-sm text-slate-700">
          <input type="checkbox" checked={belumLengkap} onChange={(e) => setBelumLengkap(e.target.checked)} />
          Hanya yang belum lengkap (halaman ini)
        </label>
      </div>

      {galat && <div className="m-3"><KeadaanGagal pesan={galat} onCobaLagi={() => void muat()} /></div>}
      {galatProgres && (
        <div className="mx-3 mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800 sm:mx-4">
          <span>{galatProgres}</span>
          <button type="button" onClick={() => void muatProgres(items)} className="font-medium underline">
            Coba lagi
          </button>
        </div>
      )}

      <div className="divide-y divide-slate-100">
        {memuat &&
          [0, 1, 2].map((i) => (
            <div key={i} className="space-y-3 px-3 py-3 sm:px-4 sm:py-4">
              <div className="h-3 w-1/2 animate-pulse rounded bg-slate-100" />
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                {[0, 1, 2, 3, 4].map((n) => (
                  <div key={n} className="h-14 animate-pulse rounded-lg bg-slate-100" />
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
              <article key={it.kegiatan_id} className="relative px-3 py-3 transition-colors hover:bg-blue-50 hover:shadow-[inset_4px_0_0_var(--color-blue-600)] sm:px-4 sm:py-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-semibold text-slate-900">
                        <Link href={`/kegiatan/${it.kegiatan_id}`} className="after:absolute after:inset-0 hover:text-blue-700">
                          {it.nama_kegiatan}
                        </Link>
                      </h3>
                      <LencanaKegiatan status={it.status_kegiatan} />
                      <span className="text-xs text-slate-500">{NAMA_TIPE[it.tipe_kegiatan]}</span>
                    </div>
                    <p className="mt-1 text-xs text-slate-500">
                      {[it.kode_kegiatan, rentang(it.tgl_mulai, it.tgl_selesai), it.lokasi_pelatihan].filter(Boolean).join(" · ")}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      Ketua Tim: {it.ketua_tim_nama ?? "-"}
                      {it.peran_saya.length > 0 && <span className="text-blue-700"> · Peran Anda: {it.peran_saya.join(", ")}</span>}
                    </p>
                  </div>
                  <div className="shrink-0">
                    {pr ? (
                      pr.perlu_perhatian > 0 ? (
                        <Status jenis="belum">{pr.perlu_perhatian} tahap belum lengkap</Status>
                      ) : pr.persen_total === 100 ? (
                        <Status jenis="selesai">Semua lengkap</Status>
                      ) : pr.persen_total !== null ? (
                        <span className="text-sm font-semibold text-slate-700">{pr.persen_total}%</span>
                      ) : null
                    ) : (
                      memuatProgres && <div className="h-6 w-28 animate-pulse rounded-full bg-slate-100" />
                    )}
                  </div>
                </div>

                <div className={`relative z-10 mt-3 grid gap-2 ${it.tipe_kegiatan === "LAPANGAN" ? "grid-cols-2 sm:grid-cols-5" : "grid-cols-1 sm:max-w-xs"}`}>
                  {pr
                    ? pr.tahap.map((t) => (
                        <BarTahap
                          key={t.tahap}
                          t={t}
                          terpilih={buka === t.tahap}
                          onKlik={() => setTerbuka((p) => ({ ...p, [it.kegiatan_id]: p[it.kegiatan_id] === t.tahap ? null : t.tahap }))}
                        />
                      ))
                    : memuatProgres && (it.tipe_kegiatan === "LAPANGAN" ? [1, 2, 3, 4, 5] : [1]).map((n) => (
                        <div key={n} className="h-[3.75rem] animate-pulse rounded-lg border border-slate-100 bg-slate-50" />
                      ))}
                </div>

                {pr && pr.perlu_perhatian > 0 && (
                  <ul className="mt-2 space-y-1 text-xs text-slate-700">
                    {pr.tahap
                      .filter((t) => t.status === "BELUM" || t.status === "SEBAGIAN")
                      .map((t) => {
                        const kurang = t.items.filter((i) => i.selesai < i.total);
                        return (
                          <li key={t.tahap}>
                            <span className="font-semibold text-amber-800">
                              Tahap {t.tahap} {t.nama}:
                            </span>{" "}
                            {kurang.length > 0 ? kurang.slice(0, 3).map((i) => `${i.label} (${i.selesai} dari ${i.total})`).join(", ") : "belum lengkap"}
                            {kurang.length > 3 ? `, +${kurang.length - 3} lagi` : ""}
                          </li>
                        );
                      })}
                  </ul>
                )}

                {tahapBuka && (
                  <div className="relative z-10 mt-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                      <h4 className="text-xs font-semibold text-slate-800">
                        Tahap {tahapBuka.tahap}. {tahapBuka.nama}
                      </h4>
                      <Link href={`/kegiatan/${it.kegiatan_id}?tahap=${tahapBuka.tahap}`} className="text-xs font-medium text-blue-700 hover:underline">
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
        <div className="p-3">
          <KeadaanKosong>
          {belumLengkap && items.length > 0
            ? "Semua kegiatan di halaman ini sudah lengkap."
            : q
              ? "Tidak ada kegiatan yang cocok dengan pencarian."
              : tab === "aktif"
                ? "Belum ada kegiatan. Tambahkan lewat Dashboard."
                : "Belum ada kegiatan di arsip."}
          </KeadaanKosong>
        </div>
      )}

      {total > pageSize && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 px-3 py-3 text-sm text-slate-600 sm:px-4">
          <span>
            Halaman {page} dari {jumlahHalaman} · {total} kegiatan
          </span>
          <div className="flex gap-2">
            <button type="button" disabled={page <= 1 || memuat} onClick={() => setPage(page - 1)} className="ui-btn ui-btn-sekunder">
              Sebelumnya
            </button>
            <button type="button" disabled={page >= jumlahHalaman || memuat} onClick={() => setPage(page + 1)} className="ui-btn ui-btn-sekunder">
              Berikutnya
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
