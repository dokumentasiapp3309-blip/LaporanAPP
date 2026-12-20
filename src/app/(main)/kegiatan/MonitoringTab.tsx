"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { hariIniWib, INTERVAL_REFRESH_MS, ringkasKpi, statusTempo } from "@/lib/monitoring";
import type { HasilTempo, KegiatanMonItem, KelompokKetuaTim, PengawasMon, PetugasMon, RiwayatPergantian, SebaranItem } from "@/lib/monitoring";
import { useRefreshOtomatis } from "@/lib/refresh-otomatis";
import { BadgeTempo, BarPersen, BarSebaran, DonutSampel, LegendaDonut } from "./MonitoringChart";

/**
 * P5.3e — Tab "Monitoring" di /kegiatan desktop (Aturan 18a–d): KPI + donut global + kelompok per Ketua Tim + bar per kegiatan.
 * Data: GET /api/kegiatan/monitoring?tab=aktif|arsip&q= (hanya GET; Viewer hanya-lihat). Fetch HANYA di sini; chart murni presentasi.
 * 403 dari route (Pengawas/Petugas murni) -> `onDitolak` (sakelar Monitoring disembunyikan oleh pemanggil).
 * P5.3f: klik baris kegiatan = buka panel drill-down (satu panel sekaligus): sebaran, bar per pengawas (lipat/buka) -> bar petugas
 * (maks 25/halaman per pengawas, terendah dulu), klik petugas = rincian sampel + riwayat pergantian.
 * Data panel: GET /api/kegiatan/[id]/sampel?lihat=monitoring[&tugas=<id>] (hanya GET; fetch tetap di file ini).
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

/* ------------------------------ P5.3f: drill-down kegiatan ------------------------------ */

const MAKS_PER_HALAMAN = 25;

interface RingkasGlobal {
  utama: number;
  ditangani: number;
  persen: number;
  non_respon: number;
  dialihkan: number;
  diganti: number;
  belum: number;
}
interface ResponsKegiatan {
  kegiatan: { kegiatan_id: string; nama_kegiatan: string; status_kegiatan: string; mode_cadangan: string; tgl_mulai?: string | null; tgl_selesai?: string | null };
  hanya_lihat: boolean;
  arsip: boolean;
  global: RingkasGlobal;
  per_petugas: PetugasMon[];
  per_pengawas: PengawasMon[];
  sebaran: SebaranItem[];
}
interface ItemSampel {
  sampel_id: string;
  jenis_sampel: string;
  status_sampel: string;
  nama_responden: string | null;
  nama_kec: string;
  nama_desa: string;
  nks: string | null;
  no_urut_ruta: string | null;
  alasan_non_respon: string | null;
  ditandai_habis: boolean;
  diganti_oleh: string | null;
  pengganti_untuk: string | null;
  titipan_dari: string | null;
  dialihkan_ke: string | null;
}
interface ResponsPetugas {
  petugas: PetugasMon;
  items: ItemSampel[];
  total_items: number;
  riwayat: RiwayatPergantian[];
}

const NAMA_STATUS: Record<string, string> = { BELUM: "Belum", BERHASIL: "Berhasil", NON_RESPON: "Non-respon", DIGANTI: "Diganti", TIDAK_DIGUNAKAN: "Tidak digunakan" };
const KELAS_STATUS: Record<string, string> = {
  BELUM: "bg-gray-100 text-gray-700",
  BERHASIL: "bg-green-50 text-green-700",
  NON_RESPON: "bg-amber-50 text-amber-700",
  DIGANTI: "bg-blue-50 text-blue-700",
  TIDAK_DIGUNAKAN: "bg-gray-100 text-gray-500",
};
const KETERANGAN_ARAH: Record<string, string> = { SENDIRI: "Diganti sendiri", DIALIHKAN_KELUAR: "Dialihkan ke petugas lain", TITIPAN_MASUK: "Titipan dari petugas lain" };

function BadgeStatus({ status }: { status: string }) {
  return <span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-medium ${KELAS_STATUS[status] ?? "bg-gray-100 text-gray-700"}`}>{NAMA_STATUS[status] ?? status}</span>;
}

function Mini({ judul, nilai }: { judul: string; nilai: number }) {
  return (
    <div className="rounded-md border border-gray-200 bg-white px-2 py-1.5 text-center">
      <p className="text-[10px] uppercase tracking-wide text-gray-500">{judul}</p>
      <p className="text-sm font-semibold tabular-nums text-gray-900">{nilai}</p>
    </div>
  );
}

/** Rincian satu petugas: angka, riwayat pergantian, daftar sampel (maks 300 dari API). */
function DetailPetugas({ kegiatanId, tugasId }: { kegiatanId: string; tugasId: string }) {
  const [data, setData] = useState<ResponsPetugas | null>(null);
  const [memuat, setMemuat] = useState(true);
  const [galat, setGalat] = useState("");
  const no = useRef(0);

  const muat = useCallback(async () => {
    const n = ++no.current;
    setMemuat(true);
    setGalat("");
    try {
      const r = await panggil(`/api/kegiatan/${kegiatanId}/sampel?lihat=monitoring&tugas=${encodeURIComponent(tugasId)}`);
      if (n !== no.current) return;
      if (!r.ok || !r.j) {
        setGalat(r.j?.error ?? "Gagal memuat rincian petugas.");
        setMemuat(false);
        return;
      }
      setData(r.j as ResponsPetugas);
    } catch {
      if (n !== no.current) return;
      setGalat("Gagal memuat rincian petugas. Periksa koneksi Anda.");
    }
    setMemuat(false);
  }, [kegiatanId, tugasId]);

  useEffect(() => {
    void muat();
  }, [muat]);

  return (
    <div className="space-y-3 border-t border-gray-100 bg-gray-50 px-4 py-3">
      {memuat && !data && <p className="text-xs text-gray-500">Memuat rincian…</p>}
      {galat && (
        <p className="text-xs text-red-700" role="alert">
          {galat}{" "}
          <button type="button" onClick={() => void muat()} className="font-medium underline">
            Coba lagi
          </button>
        </p>
      )}
      {data && (
        <>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
            <Mini judul="Utama" nilai={data.petugas.utama} />
            <Mini judul="Sendiri" nilai={data.petugas.ditangani_sendiri} />
            <Mini judul="Dialihkan" nilai={data.petugas.dialihkan} />
            <Mini judul="Non-respon" nilai={data.petugas.non_respon} />
            <Mini judul="Diganti" nilai={data.petugas.diganti} />
            <Mini judul="Belum" nilai={data.petugas.belum} />
          </div>

          <div>
            <p className="text-xs font-semibold text-gray-800">Riwayat pergantian ({data.riwayat.length})</p>
            {data.riwayat.length === 0 ? (
              <p className="mt-1 text-xs text-gray-500">Belum ada pergantian sampel.</p>
            ) : (
              <ul className="mt-1 divide-y divide-gray-200 rounded-md border border-gray-200 bg-white text-xs">
                {data.riwayat.map((r) => (
                  <li key={r.pengganti_id} className="space-y-0.5 px-3 py-2">
                    <p className="text-gray-900">
                      <span className="font-medium">{r.utama || "-"}</span> → <span className="font-medium">{r.pengganti || "-"}</span> <BadgeStatus status={r.status_pengganti} />
                    </p>
                    <p className="text-gray-500">
                      {KETERANGAN_ARAH[r.arah] ?? r.arah}
                      {r.dialihkan_dari ? ` (asal slot: ${r.dialihkan_dari})` : ""}
                      {r.alasan ? ` · Alasan: ${r.alasan}` : ""}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div>
            <p className="text-xs font-semibold text-gray-800">Sampel ({data.total_items})</p>
            {data.items.length === 0 ? (
              <p className="mt-1 text-xs text-gray-500">Belum ada sampel.</p>
            ) : (
              <div className="mt-1 max-h-72 overflow-auto rounded-md border border-gray-200 bg-white">
                <table className="min-w-full text-left text-xs">
                  <thead className="sticky top-0 bg-gray-100 text-gray-600">
                    <tr>
                      <th className="px-2 py-1.5 font-medium">Jenis</th>
                      <th className="px-2 py-1.5 font-medium">Status</th>
                      <th className="px-2 py-1.5 font-medium">Responden</th>
                      <th className="px-2 py-1.5 font-medium">Wilayah</th>
                      <th className="px-2 py-1.5 font-medium">Keterangan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {data.items.map((it) => {
                      const ket = [
                        it.alasan_non_respon ? `Alasan: ${it.alasan_non_respon}` : "",
                        it.diganti_oleh ? `Diganti oleh ${it.diganti_oleh}` : "",
                        it.pengganti_untuk ? `Pengganti ${it.pengganti_untuk}` : "",
                        it.titipan_dari ? `Titipan dari ${it.titipan_dari}` : "",
                        it.dialihkan_ke ? `Dialihkan ke ${it.dialihkan_ke}` : "",
                        it.ditandai_habis ? "Cadangan habis" : "",
                      ].filter(Boolean);
                      return (
                        <tr key={it.sampel_id}>
                          <td className="px-2 py-1.5 text-gray-600">{it.jenis_sampel === "CADANGAN" ? "Cadangan" : "Utama"}</td>
                          <td className="px-2 py-1.5">
                            <BadgeStatus status={it.status_sampel} />
                          </td>
                          <td className="px-2 py-1.5 text-gray-900">{it.nama_responden || "-"}</td>
                          <td className="px-2 py-1.5 text-gray-600">{[it.nama_desa, it.nama_kec].filter(Boolean).join(", ") || "-"}</td>
                          <td className="px-2 py-1.5 text-gray-600">{ket.join(" · ") || "-"}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            {data.total_items > data.items.length && (
              <p className="mt-1 text-[11px] text-gray-500">Menampilkan {data.items.length} dari {data.total_items} sampel.</p>
            )}
          </div>
        </>
      )}
    </div>
  );
}

/** Panel drill-down satu kegiatan: ringkasan + sebaran + kelompok pengawas -> petugas. */
function PanelKegiatan({ kegiatanId, hariIni, aktif = true }: { kegiatanId: string; hariIni: string; aktif?: boolean }) {
  const [data, setData] = useState<ResponsKegiatan | null>(null);
  const [memuat, setMemuat] = useState(true);
  const [galat, setGalat] = useState("");
  const [qNama, setQNama] = useState("");
  const [hanyaTertinggal, setHanyaTertinggal] = useState(false);
  const [pengawas, setPengawas] = useState("");
  const [tertutup, setTertutup] = useState<Record<string, boolean>>({});
  const [halaman, setHalaman] = useState<Record<string, number>>({});
  const [petugasTerbuka, setPetugasTerbuka] = useState<string | null>(null);
  const [diperbarui, setDiperbarui] = useState<Date | null>(null);
  const akar = useRef<HTMLDivElement>(null);
  const no = useRef(0);

  const muat = useCallback(async () => {
    const n = ++no.current;
    setMemuat(true);
    setGalat("");
    try {
      const r = await panggil(`/api/kegiatan/${kegiatanId}/sampel?lihat=monitoring`);
      if (n !== no.current) return; // jawaban usang
      if (!r.ok || !r.j) {
        setGalat(r.j?.error ?? "Gagal memuat rincian kegiatan.");
        setMemuat(false);
        return;
      }
      setData(r.j as ResponsKegiatan);
      setDiperbarui(new Date());
    } catch {
      if (n !== no.current) return;
      setGalat("Gagal memuat rincian kegiatan. Periksa koneksi Anda.");
    }
    setMemuat(false);
  }, [kegiatanId]);

  useEffect(() => {
    void muat();
  }, [muat]);

  // P5.3h: panel yang terbuka ikut disegarkan otomatis (rincian petugas `DetailPetugas` tidak: manual agar hemat egress).
  useRefreshOtomatis({ muat, memuat, galat: !!galat, diperbarui, aktif, elemenRef: akar });

  const kunciPengawas = (id: string | null | undefined) => id ?? KUNCI_TANPA;
  const pengawasAktif = data?.per_pengawas.some((g) => kunciPengawas(g.pengawas_id) === pengawas) ? pengawas : "";
  const qn = qNama.trim().toLowerCase();

  const kelompok = useMemo(() => {
    if (!data) return [];
    return data.per_pengawas
      .filter((g) => !pengawasAktif || kunciPengawas(g.pengawas_id) === pengawasAktif)
      .map((g) => ({
        g,
        petugas: data.per_petugas
          .filter((p) => (p.pengawas_id ?? null) === g.pengawas_id)
          .filter((p) => !qn || p.nama.toLowerCase().includes(qn))
          .filter((p) => !hanyaTertinggal || (p.utama > 0 && p.ditangani_sendiri < p.utama)),
      }))
      .filter((x) => x.petugas.length > 0);
  }, [data, pengawasAktif, qn, hanyaTertinggal]);

  const tempoDari = (persen: number, utama: number): HasilTempo | null => {
    if (!data || utama <= 0 || data.kegiatan.status_kegiatan === "ARSIP") return null;
    return statusTempo({ persen, tglMulai: data.kegiatan.tgl_mulai, tglSelesai: data.kegiatan.tgl_selesai, hariIni });
  };

  const g0 = data?.global;

  return (
    <div ref={akar} className="space-y-4 border-t border-gray-200 bg-gray-50/60 px-4 py-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-gray-500">
          Rincian per pengawas dan petugas{data?.hanya_lihat ? " · Hanya-lihat" : ""}
          {diperbarui ? ` · Diperbarui pukul ${fmtJam(diperbarui)} WIB` : ""}
        </p>
        <div className="flex items-center gap-2">
          <Link href={`/kegiatan/${kegiatanId}`} className="rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs text-gray-700 hover:bg-gray-50">
            Buka halaman kegiatan
          </Link>
          <button type="button" onClick={() => void muat()} disabled={memuat} className="rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs text-gray-700 hover:bg-gray-50 disabled:opacity-40">
            {memuat ? "Memuat…" : "Segarkan"}
          </button>
        </div>
      </div>

      {galat && (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">
          <span>{galat}</span>
          <button type="button" onClick={() => void muat()} className="font-medium underline">
            Coba lagi
          </button>
        </div>
      )}

      {!data && memuat && <div className="h-28 animate-pulse rounded-lg border border-gray-100 bg-gray-100" aria-busy="true" />}

      {data && g0 && (
        <>
          <div className="flex flex-wrap items-start gap-6 rounded-lg border border-gray-200 bg-white p-3">
            <DonutSampel utama={g0.utama} ditangani={g0.ditangani} nonRespon={g0.non_respon} persen={g0.persen} ukuran={96} tebal={11} judul={data.kegiatan.nama_kegiatan} />
            <div className="min-w-[14rem] flex-1 space-y-2">
              <LegendaDonut />
              <p className="text-xs text-gray-600 tabular-nums">
                {g0.utama > 0 ? `${g0.ditangani}/${g0.utama} sampel ditangani` : "Belum ada sampel"} · Non-respon {g0.non_respon} · Dialihkan {g0.dialihkan} · Diganti {g0.diganti}
              </p>
              <p className="text-[11px] text-gray-500">
                Bar pengawas dan petugas memakai ditangani sendiri (tanpa yang dialihkan), jadi bisa berbeda dari donut di atas.
              </p>
            </div>
            <div className="min-w-[15rem] flex-1">
              <BarSebaran sebaran={data.sebaran} />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <input value={qNama} onChange={(e) => setQNama(e.target.value)} placeholder="Cari nama petugas…" className={`${input} w-full max-w-xs`} aria-label="Cari nama petugas" />
            <select value={pengawasAktif} onChange={(e) => setPengawas(e.target.value)} className={input} aria-label="Filter pengawas" disabled={data.per_pengawas.length === 0}>
              <option value="">Semua pengawas</option>
              {data.per_pengawas.map((g) => (
                <option key={kunciPengawas(g.pengawas_id)} value={kunciPengawas(g.pengawas_id)}>
                  {g.pengawas_nama}
                </option>
              ))}
            </select>
            <label className="flex items-center gap-2 text-sm text-gray-700">
              <input type="checkbox" checked={hanyaTertinggal} onChange={(e) => setHanyaTertinggal(e.target.checked)} />
              Hanya yang tertinggal
            </label>
          </div>

          {kelompok.length === 0 && (
            <p className="rounded-lg border border-gray-200 bg-white px-4 py-6 text-center text-sm text-gray-500">
              {data.per_petugas.length === 0
                ? "Belum ada petugas pada kegiatan ini."
                : hanyaTertinggal && !qn && !pengawasAktif
                  ? "Tidak ada petugas yang tertinggal."
                  : "Tidak ada petugas yang cocok dengan filter."}
            </p>
          )}

          {kelompok.map(({ g, petugas }) => {
            const kunci = kunciPengawas(g.pengawas_id);
            const lipat = tertutup[kunci] === true;
            const jumlahHal = Math.max(1, Math.ceil(petugas.length / MAKS_PER_HALAMAN));
            const hal = Math.min(halaman[kunci] ?? 0, jumlahHal - 1);
            const awal = hal * MAKS_PER_HALAMAN;
            const potong = petugas.slice(awal, awal + MAKS_PER_HALAMAN);
            const tg = tempoDari(g.persen, g.utama);
            return (
              <section key={kunci} className="rounded-lg border border-gray-200 bg-white">
                <button
                  type="button"
                  onClick={() => setTertutup((p) => ({ ...p, [kunci]: !lipat }))}
                  aria-expanded={!lipat}
                  className="block w-full px-4 py-3 text-left hover:bg-gray-50"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <h4 className="truncate text-sm font-semibold text-gray-900">{g.pengawas_nama}</h4>
                      <p className="text-xs tabular-nums text-gray-500">
                        {g.jumlah_petugas} petugas · {g.utama > 0 ? `${g.ditangani_sendiri}/${g.utama} sampel ditangani sendiri` : "Belum ada sampel"}
                        {g.tertinggal > 0 && <span className="font-medium text-amber-700"> · {g.tertinggal} tertinggal</span>}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <BadgeTempo tempo={tg} />
                      <span className="text-xs text-gray-400" aria-hidden="true">
                        {lipat ? "▸ Buka" : "▾ Lipat"}
                      </span>
                    </div>
                  </div>
                  <div className="mt-2">
                    <BarPersen persen={g.persen} target={tg?.target ?? null} tempo={tg?.status ?? null} label={`Progres binaan ${g.pengawas_nama}`} />
                  </div>
                </button>

                {!lipat && (
                  <div className="border-t border-gray-100">
                    <ul className="divide-y divide-gray-100">
                      {potong.map((p) => {
                        const tp = tempoDari(p.persen, p.utama);
                        const buka = petugasTerbuka === p.tugas_id;
                        return (
                          <li key={p.tugas_id}>
                            <button
                              type="button"
                              onClick={() => setPetugasTerbuka(buka ? null : p.tugas_id)}
                              aria-expanded={buka}
                              className="block w-full px-4 py-2.5 text-left hover:bg-gray-50"
                            >
                              <div className="grid grid-cols-1 items-center gap-2 sm:grid-cols-[minmax(0,12rem)_minmax(0,1fr)]">
                                <p className="truncate text-sm text-gray-900">{p.nama || "-"}</p>
                                <BarPersen persen={p.persen} target={tp?.target ?? null} tempo={tp?.status ?? null} label={`Progres ${p.nama}`} />
                              </div>
                              <p className="mt-1 text-xs tabular-nums text-gray-500">
                                {p.utama > 0 ? `${p.ditangani_sendiri}/${p.utama} sendiri` : "Belum ada sampel"} · Non-respon {p.non_respon} · Dialihkan {p.dialihkan} · Diganti {p.diganti}
                                <span className="text-gray-400"> · {buka ? "▾ Tutup rincian" : "▸ Rincian"}</span>
                              </p>
                            </button>
                            {buka && <DetailPetugas kegiatanId={kegiatanId} tugasId={p.tugas_id} />}
                          </li>
                        );
                      })}
                    </ul>
                    {jumlahHal > 1 && (
                      <div className="flex items-center justify-between gap-2 border-t border-gray-100 px-4 py-2 text-xs text-gray-600">
                        <span className="tabular-nums">
                          Petugas {awal + 1}–{awal + potong.length} dari {petugas.length}
                        </span>
                        <span className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => setHalaman((x) => ({ ...x, [kunci]: Math.max(0, hal - 1) }))}
                            disabled={hal <= 0}
                            className="rounded-lg border border-gray-300 px-2.5 py-1 hover:bg-gray-50 disabled:opacity-40"
                          >
                            Sebelumnya
                          </button>
                          <button
                            type="button"
                            onClick={() => setHalaman((x) => ({ ...x, [kunci]: Math.min(jumlahHal - 1, hal + 1) }))}
                            disabled={hal >= jumlahHal - 1}
                            className="rounded-lg border border-gray-300 px-2.5 py-1 hover:bg-gray-50 disabled:opacity-40"
                          >
                            Berikutnya
                          </button>
                        </span>
                      </div>
                    )}
                  </div>
                )}
              </section>
            );
          })}
        </>
      )}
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
  const [memuat, setMemuat] = useState(true);
  const [galat, setGalat] = useState("");
  const [diperbarui, setDiperbarui] = useState<Date | null>(null);
  const [tertutup, setTertutup] = useState<Record<string, boolean>>({});
  const [terbuka, setTerbuka] = useState<string | null>(null);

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

  return (
    <section ref={akar} className={`space-y-4 ${penuh ? "overflow-y-auto bg-gray-50 p-4" : ""}`}>
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-gray-200 bg-white px-4 py-3 shadow-sm">
        <div className="flex gap-1 text-sm">
          {(["aktif", "arsip"] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className={`rounded-md px-3 py-1.5 ${tab === t ? "bg-blue-50 font-medium text-blue-700" : "text-gray-500 hover:bg-gray-100"}`}
            >
              {t === "aktif" ? `Kegiatan ${data?.tahun_aktif ?? ""}`.trim() : "Arsip"}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-3 text-xs text-gray-500">
          {data?.hanya_lihat && <span className="rounded-full bg-indigo-50 px-2 py-0.5 font-medium text-indigo-700">Hanya-lihat</span>}
          {diperbarui && (
            <span>
              Diperbarui pukul {fmtJam(diperbarui)} WIB · {galat ? "penyegaran otomatis berhenti" : `otomatis tiap ${MENIT_REFRESH} menit`}
            </span>
          )}
          {bisaPenuh && (
            <button
              type="button"
              onClick={() => void ubahLayarPenuh()}
              className="rounded-lg border border-gray-300 px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-50"
              aria-pressed={penuh}
            >
              {penuh ? "Keluar layar penuh" : "Layar penuh"}
            </button>
          )}
          <button
            type="button"
            onClick={() => void muat()}
            disabled={memuat}
            className="rounded-lg border border-gray-300 px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-50 disabled:opacity-40"
          >
            {memuat ? "Memuat…" : "Segarkan"}
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3 rounded-lg border border-gray-200 bg-white px-4 py-3 shadow-sm">
        <input value={qInput} onChange={(e) => setQInput(e.target.value)} placeholder="Cari nama atau kode kegiatan…" className={`${input} w-full max-w-xs`} />
        <select value={ketuaAktif} onChange={(e) => setKetua(e.target.value)} className={input} aria-label="Filter Ketua Tim" disabled={opsiKetua.length === 0}>
          <option value="">Semua Ketua Tim</option>
          {opsiKetua.map((o) => (
            <option key={o.kunci} value={o.kunci}>
              {o.nama}
            </option>
          ))}
        </select>
        <label className="flex items-center gap-2 text-sm text-gray-700">
          <input type="checkbox" checked={hanyaTertinggal} onChange={(e) => setHanyaTertinggal(e.target.checked)} />
          Hanya yang tertinggal
        </label>
      </div>

      {galat && (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">
          <span>{galat}</span>
          <button type="button" onClick={() => void muat()} className="font-medium underline">
            Coba lagi
          </button>
        </div>
      )}

      {data && data.total_kegiatan >= MAKS_KEGIATAN && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
          Daftar terpotong di {MAKS_KEGIATAN} kegiatan; persempit dengan pencarian agar angka ringkasan sesuai.
        </div>
      )}

      {!data && memuat && (
        <div className="space-y-3" aria-busy="true">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            {[0, 1, 2, 3, 4].map((i) => (
              <div key={i} className="h-20 animate-pulse rounded-lg border border-gray-100 bg-gray-50" />
            ))}
          </div>
          <div className="h-40 animate-pulse rounded-lg border border-gray-100 bg-gray-50" />
        </div>
      )}

      {data && (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            <KartuKpi judul="Kegiatan" nilai={String(kpi.kegiatan)} ket={tab === "aktif" ? "Lapangan, tahun aktif" : "Lapangan, arsip"} />
            <KartuKpi judul="Total sampel utama" nilai={kpi.utama.toLocaleString("id-ID")} ket={`${kpi.ditangani.toLocaleString("id-ID")} ditangani`} />
            <KartuKpi judul="Ditangani" nilai={kpi.utama > 0 ? `${kpi.persen}%` : "—"} ket={kpi.utama > 0 ? "dari seluruh sampel utama" : "Belum ada sampel"} />
            <KartuKpi
              judul="Tertinggal"
              nilai={`${kpi.kegiatan_tertinggal} kegiatan`}
              ket={`${kpi.petugas_tertinggal} petugas perlu perhatian`}
              tone={kpi.kegiatan_tertinggal > 0 ? "bahaya" : "biasa"}
            />
            <KartuKpi judul="Non-respon" nilai={kpi.utama > 0 ? `${kpi.rasio_non_respon}%` : "—"} ket={`${kpi.non_respon} sampel`} />
          </div>

          <div className="flex flex-wrap items-center gap-6 rounded-lg border border-gray-200 bg-white p-4 shadow-sm">
            <DonutSampel utama={kpi.utama} ditangani={kpi.ditangani} nonRespon={kpi.non_respon} persen={kpi.persen} judul="Seluruh kegiatan yang tampil" />
            <div className="min-w-0 flex-1 space-y-2 text-sm text-gray-700">
              <p className="font-medium text-gray-900">Ringkasan seluruh kegiatan yang tampil</p>
              <LegendaDonut />
              <p className="text-xs text-gray-500">
                Donut menghitung sampel yang dialihkan ke petugas lain sebagai ditangani; bar per petugas (rincian kegiatan) memakai ditangani sendiri, jadi
                angkanya bisa berbeda.
              </p>
            </div>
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
            const lipat = tertutup[kunci] === true;
            const rk = ringkasKpi(k.kegiatan, hariIni);
            return (
              <section key={kunci} className="rounded-lg border border-gray-200 bg-white shadow-sm">
                <button
                  type="button"
                  onClick={() => setTertutup((p) => ({ ...p, [kunci]: !lipat }))}
                  aria-expanded={!lipat}
                  className="flex w-full items-center gap-4 px-4 py-3 text-left hover:bg-gray-50"
                >
                  <DonutSampel utama={rk.utama} ditangani={rk.ditangani} nonRespon={rk.non_respon} persen={rk.persen} ukuran={56} tebal={8} judul={k.ketua_tim_nama} />
                  <div className="min-w-0 flex-1">
                    <h3 className="truncate text-sm font-semibold text-gray-900">{k.ketua_tim_nama}</h3>
                    <p className="text-xs text-gray-500">
                      {rk.kegiatan} kegiatan · {rk.ditangani}/{rk.utama} sampel ditangani
                      {rk.kegiatan_tertinggal > 0 && <span className="text-red-600"> · {rk.kegiatan_tertinggal} tertinggal</span>}
                    </p>
                  </div>
                  <span className="text-xs text-gray-400" aria-hidden="true">
                    {lipat ? "▸ Buka" : "▾ Lipat"}
                  </span>
                </button>

                {!lipat && (
                  <ul className="divide-y divide-gray-100 border-t border-gray-100">
                    {k.kegiatan.map((x) => {
                      const tempo = tempoKegiatan(x, hariIni);
                      return (
                        <li key={x.kegiatan_id}>
                          <button
                            type="button"
                            onClick={() => setTerbuka(terbuka === x.kegiatan_id ? null : x.kegiatan_id)}
                            aria-expanded={terbuka === x.kegiatan_id}
                            className="block w-full px-4 py-3 text-left hover:bg-gray-50"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="min-w-0 flex-1">
                                <p className="truncate text-sm font-medium text-gray-900">{x.nama_kegiatan}</p>
                                <p className="text-xs text-gray-500">{rentang(x.tgl_mulai, x.tgl_selesai)}</p>
                              </div>
                              <div className="flex items-center gap-2">
                                {x.status_kegiatan === "ARSIP" && <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-700">ARSIP</span>}
                                <BadgeTempo tempo={tempo} />
                                <span className="text-xs text-gray-400" aria-hidden="true">
                                  {terbuka === x.kegiatan_id ? "▾ Rincian" : "▸ Rincian"}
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
                          </button>
                          {terbuka === x.kegiatan_id && <PanelKegiatan key={x.kegiatan_id} kegiatanId={x.kegiatan_id} hariIni={hariIni} aktif={aktif} />}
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
