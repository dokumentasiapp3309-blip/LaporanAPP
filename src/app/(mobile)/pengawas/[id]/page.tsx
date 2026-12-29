"use client";

import DokumentasiUmumPanel from "@/components/DokumentasiUmumPanel";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { NAMA_STATUS_SAMPEL } from "@/lib/sampel-status";
import { hariIniWib, INTERVAL_REFRESH_MS, statusTempo } from "@/lib/monitoring";
import type { HasilTempo } from "@/lib/monitoring";
import { useRefreshOtomatis } from "@/lib/refresh-otomatis";
import { BadgeTempo, BarPersen, BarSebaran, DonutSampel, LegendaDonut } from "@/app/(main)/kegiatan/MonitoringChart";
import AntreanPengalihanPanel from "@/app/(main)/kegiatan/[id]/AntreanPengalihanPanel";
import { konfirmasi, toast } from "@/components/umpan-balik";
import { KeadaanGagal } from "@/components/ui";

/**
 * P5.3c — /pengawas/[id]: monitoring satu kegiatan (Aturan 17, 18, 19).
 * Sumber data: `GET /api/kegiatan/[id]/sampel?lihat=monitoring[&tugas=<id>]` (hak dinilai server).
 *  - Supervisi: tabel SEMUA petugas se-kabupaten urut persen terendah, klik = breakdown + riwayat (hanya-lihat).
 *  - Pengawas: ringkasan binaan + breakdown + antrean pengalihan (`AntreanPengalihanPanel`, hanya GLOBAL_KAB).
 * `persen` per petugas = ditangani sendiri / utama (petugas yang slotnya dialihkan tetap tampak tertinggal).
 * P5.3h: tampilan command center (donut/bar/badge tempo/sebaran dari `MonitoringChart.tsx`, Aturan 18d), cari nama + "hanya yang tertinggal" +
 * maks 25 petugas per halaman; penyegaran otomatis tiap `INTERVAL_REFRESH_MS` (hanya tab terlihat, berhenti saat galat) termasuk rincian petugas yang terbuka.
 */

const MAKS_PER_HALAMAN = 25;
const MENIT_REFRESH = Math.round(INTERVAL_REFRESH_MS / 60000);

function fmtJam(d: Date): string {
  return d.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta" }).replace(".", ":");
}

interface SebaranBaris {
  rentang: string;
  jumlah: number;
}
interface BarisPetugas {
  tugas_id: string;
  user_id: string;
  nama: string;
  pengawas_nama?: string | null;
  utama: number;
  ditangani_sendiri: number;
  dialihkan: number;
  non_respon: number;
  diganti: number;
  belum: number;
  persen: number;
}
interface Global {
  utama: number;
  ditangani: number;
  persen: number;
  non_respon: number;
  dialihkan: number;
  diganti: number;
}
interface Ringkasan {
  kegiatan: { nama_kegiatan: string; mode_cadangan: string; status_kegiatan?: string | null; tgl_mulai?: string | null; tgl_selesai?: string | null };
  peran: { pengelola: boolean; supervisi: boolean; pengawas: boolean; viewer: boolean };
  hanya_lihat: boolean;
  arsip: boolean;
  global: Global;
  per_petugas: BarisPetugas[];
  sebaran?: SebaranBaris[];
}
interface ItemSampel {
  sampel_id: string;
  nama_responden: string;
  jenis_sampel: string;
  status_sampel: string;
  alamat?: string | null;
  nks?: string | null;
  no_urut_ruta?: string | null;
  nama_kec?: string | null;
  nama_desa?: string | null;
  titipan_dari?: string | null;
  dialihkan_ke?: string | null;
  bisa_batal_alih?: boolean;
  alasan_non_respon?: string | null;
}
interface Riwayat {
  utama: string;
  pengganti: string;
  status_pengganti: string;
  alasan: string | null;
  dialihkan_dari: string | null;
  arah: "SENDIRI" | "DIALIHKAN_KELUAR" | "TITIPAN_MASUK";
}
interface Rinci {
  petugas: BarisPetugas;
  items: ItemSampel[];
  total_items?: number;
  riwayat: Riwayat[];
}

const WARNA_STATUS: Record<string, string> = {
  BELUM: "bg-slate-100 text-slate-700",
  BERHASIL: "bg-emerald-100 text-emerald-800",
  NON_RESPON: "bg-amber-100 text-amber-800",
  DIGANTI: "bg-purple-100 text-purple-800",
  TIDAK_DIGUNAKAN: "bg-slate-100 text-slate-400",
};
const NAMA_ARAH: Record<string, string> = {
  SENDIRI: "Diganti sendiri",
  DIALIHKAN_KELUAR: "Slot dialihkan ke petugas lain",
  TITIPAN_MASUK: "Cadangan dipakai untuk petugas lain",
};

export default function MonitoringPengawas() {
  const params = useParams<{ id: string }>();
  const id = String(params?.id ?? "");
  const base = `/api/kegiatan/${id}/sampel`;

  const [data, setData] = useState<Ringkasan | null>(null);
  const [tidakAda, setTidakAda] = useState<string | null>(null);
  const [galat, setGalat] = useState<string | null>(null);
  const [versi, setVersi] = useState(0);
  const [terpilih, setTerpilih] = useState<string | null>(null);
  const [rinci, setRinci] = useState<Rinci | null>(null);
  const [muatRinci, setMuatRinci] = useState(false);
  const [galatRinci, setGalatRinci] = useState<string | null>(null);
  const [memuat, setMemuat] = useState(false);
  const [diperbarui, setDiperbarui] = useState<Date | null>(null);
  const [qNama, setQNama] = useState("");
  const [hanyaTertinggal, setHanyaTertinggal] = useState(false);
  const [halaman, setHalaman] = useState(0);

  const muat = useCallback(async () => {
    setMemuat(true);
    try {
      const res = await fetch(`${base}?lihat=monitoring`, { cache: "no-store" });
      const j = await res.json().catch(() => null);
      if (res.status === 403 || res.status === 404 || res.status === 409) {
        setTidakAda(j?.error ?? "Kegiatan tidak ditemukan atau Anda tidak berhak melihat monitoring.");
        return;
      }
      if (!res.ok || !j) {
        setGalat(j?.error ?? "Gagal memuat monitoring.");
        return;
      }
      setData(j as Ringkasan);
      setGalat(null);
      setDiperbarui(new Date());
    } catch {
      setGalat("Gagal memuat monitoring. Periksa koneksi Anda.");
    } finally {
      setMemuat(false);
    }
  }, [base]);

  useEffect(() => {
    void muat();
  }, [muat]);

  // 274: hanya jawaban permintaan rincian TERAKHIR yang dipakai.
  const urutanRinci = useRef(0);
  const terpilihRef = useRef<string | null>(null);
  const muatDetail = useCallback(
    async (tugasId: string) => {
      const n = ++urutanRinci.current;
      setMuatRinci(true);
      setGalatRinci(null);
      try {
        const res = await fetch(`${base}?lihat=monitoring&tugas=${tugasId}`, { cache: "no-store" });
        const j = await res.json().catch(() => null);
        if (n !== urutanRinci.current) return;
        if (!res.ok || !j) {
          setGalatRinci(j?.error ?? "Gagal memuat rincian petugas.");
        } else {
          setRinci(j as Rinci);
        }
      } catch {
        if (n === urutanRinci.current) setGalatRinci("Gagal memuat rincian petugas.");
      } finally {
        if (n === urutanRinci.current) setMuatRinci(false);
      }
    },
    [base],
  );

  function bukaPetugas(tugasId: string) {
    if (terpilih === tugasId) {
      urutanRinci.current++;
      terpilihRef.current = null;
      setTerpilih(null);
      setRinci(null);
      return;
    }
    terpilihRef.current = tugasId;
    setTerpilih(tugasId);
    setRinci(null);
    void muatDetail(tugasId);
  }

  async function setelahAlih() {
    setVersi((v) => v + 1);
    await muat();
    if (terpilihRef.current) await muatDetail(terpilihRef.current);
  }

  const [membatalkan, setMembatalkan] = useState(false);
  async function batalAlih(i: ItemSampel) {
    if (!(await konfirmasi({ judul: `Batalkan pengalihan "${i.nama_responden}"?`, pesan: "Cadangan kembali tersedia bagi pemiliknya, dan sampel utama kembali ke antrean.", labelYa: "Batalkan pengalihan" }))) return;
    setMembatalkan(true);
    try {
      const res = await fetch(`${base}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ aksi: "BATAL_GANTI", utama_id: i.sampel_id }) });
      const j = await res.json().catch(() => null);
      if (!res.ok || !j?.ok) toast(j?.error ?? "Pembatalan gagal disimpan.", { gagal: true });
      else {
        toast("Pengalihan dibatalkan.");
        window.dispatchEvent(new Event("pengalihan-berubah"));
      }
    } catch {
      toast("Pembatalan gagal. Periksa koneksi lalu coba lagi.", { gagal: true });
    }
    await setelahAlih(); // muat ulang juga saat gagal: keadaan mungkin sudah berubah
    setMembatalkan(false);
  }

  // P5.3h: penyegaran otomatis; rincian petugas ikut dimuat ulang HANYA bila sedang terbuka.
  const segarkanOtomatis = useCallback(async () => {
    await muat();
    if (terpilihRef.current) await muatDetail(terpilihRef.current);
  }, [muat, muatDetail]);
  useRefreshOtomatis({ muat: segarkanOtomatis, memuat, galat: !!galat, diperbarui, aktif: !tidakAda });

  const hariIni = hariIniWib();
  const tempoDari = (persen: number, utama: number): HasilTempo | null => {
    if (!data || utama <= 0 || data.arsip || String(data.kegiatan.status_kegiatan ?? "") === "ARSIP") return null;
    return statusTempo({ persen, tglMulai: data.kegiatan.tgl_mulai, tglSelesai: data.kegiatan.tgl_selesai, hariIni });
  };

  const qn = qNama.trim().toLowerCase();
  const petugasTampil = useMemo(
    () =>
      (data?.per_petugas ?? [])
        .filter((p) => !qn || p.nama.toLowerCase().includes(qn))
        .filter((p) => !hanyaTertinggal || (p.utama > 0 && p.ditangani_sendiri < p.utama)),
    [data, qn, hanyaTertinggal],
  );
  const jumlahHal = Math.max(1, Math.ceil(petugasTampil.length / MAKS_PER_HALAMAN));
  const hal = Math.min(halaman, jumlahHal - 1);
  const awal = hal * MAKS_PER_HALAMAN;
  const potong = petugasTampil.slice(awal, awal + MAKS_PER_HALAMAN);

  if (tidakAda) {
    return (
      <div className="space-y-3">
        <Link href="/pengawas" className="text-sm font-medium text-blue-700">← Monitoring</Link>
        <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-800">{tidakAda}</p>
      </div>
    );
  }

  const g = data?.global;
  const sebagaiSupervisi = !!data?.peran.supervisi && !data.peran.pengawas && !data.peran.pengelola;
  const bisaAlih = !!data && !data.hanya_lihat && (data.peran.pengawas || data.peran.pengelola);

  return (
    <div className="space-y-3">
      <Link href="/pengawas" className="inline-block text-sm font-medium text-blue-700">← Monitoring</Link>

      <div>
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center gap-1.5">
          {data?.peran.pengawas && <span className="rounded bg-blue-100 px-1.5 py-0.5 text-[11px] font-medium text-blue-800">Pengawas</span>}
          {data?.peran.supervisi && <span className="rounded bg-indigo-100 px-1.5 py-0.5 text-[11px] font-medium text-indigo-800">Supervisi (hanya-lihat)</span>}
        </div>
        <h1 className="mt-1 text-base font-bold leading-snug text-slate-900">{data?.kegiatan.nama_kegiatan || "Memuat…"}</h1>
        {g && (
          <div className="mt-2">
            <div className="flex items-center gap-4">
              <DonutSampel utama={g.utama} ditangani={g.ditangani} nonRespon={g.non_respon} persen={g.persen} ukuran={96} tebal={11} judul={data?.kegiatan.nama_kegiatan ?? "Kegiatan"} />
              <div className="min-w-0 flex-1 space-y-1.5">
                <LegendaDonut />
                <p className="text-xs tabular-nums text-slate-700">{g.utama > 0 ? `Selesai ${g.ditangani} / ${g.utama} sampel (termasuk non-respon)` : "Belum ada sampel"}</p>
                <BadgeTempo tempo={tempoDari(g.persen, g.utama)} />
              </div>
            </div>
            <p className="mt-2 text-xs text-slate-600">
              Non-respon {g.non_respon} · Dialihkan {g.dialihkan} · Diganti {g.diganti}
            </p>
            <details className="mt-1 text-[11px] text-slate-500"><summary className="min-h-11 cursor-pointer content-center">Mengapa angka petugas bisa berbeda?</summary>Donut menghitung sampel yang dialihkan sebagai selesai; bar petugas memakai selesai sendiri.</details>
            {data?.arsip && <p className="mt-2 text-xs text-amber-700">Kegiatan diarsipkan: hanya-lihat.</p>}
          </div>
        )}
        <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-100 pt-2 text-[11px] text-slate-500">
          <span>
            {diperbarui ? `Diperbarui pukul ${fmtJam(diperbarui)} WIB · ${galat ? "penyegaran otomatis berhenti" : `otomatis tiap ${MENIT_REFRESH} menit`}` : "Memuat…"}
          </span>
          <button type="button" onClick={() => void setelahAlih()} disabled={memuat} className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 disabled:opacity-40">
            {memuat ? "Memuat…" : "Segarkan"}
          </button>
        </div>
      </div>

      </div>

      {galat && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{galat}</p>}
      {!data && !galat && <p className="text-sm text-slate-500">Memuat…</p>}

      {bisaAlih && <AntreanPengalihanPanel sembunyiKosong kegiatanId={id} versi={versi} onUbah={() => void setelahAlih()} />}

      <DokumentasiUmumPanel kegiatanId={id} />

      {data && (
        <section className="space-y-2">
          <h2 className="px-1 text-xs font-semibold uppercase tracking-wide text-slate-500">
            {sebagaiSupervisi ? "Semua petugas (persen terendah dulu)" : "Pencacah Anda (persen terendah dulu)"}
          </h2>

          {data.per_petugas.length === 0 && (
            <p className="rounded-xl border border-dashed border-slate-300 bg-white p-4 text-sm text-slate-500">Belum ada petugas dengan sampel pada kegiatan ini.</p>
          )}

          {data.per_petugas.length > 0 && (
            <div className="flex items-center gap-3 px-1">
              <input
                value={qNama}
                onChange={(e) => {
                  setQNama(e.target.value);
                  setHalaman(0);
                }}
                placeholder="Cari nama petugas…"
                aria-label="Cari nama petugas"
                className="min-h-11 min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 lg:max-w-80"
              />
              <label className="flex min-h-11 shrink-0 items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={hanyaTertinggal}
                  onChange={(e) => {
                    setHanyaTertinggal(e.target.checked);
                    setHalaman(0);
                  }}
                />
                Belum selesai saja
              </label>
            </div>
          )}

          {data.per_petugas.length > 0 && petugasTampil.length === 0 && (
            <p className="rounded-xl border border-dashed border-slate-300 bg-white p-4 text-sm text-slate-500">
              {hanyaTertinggal && !qn ? "Semua petugas sudah selesai." : "Tidak ada petugas yang cocok dengan filter."}
            </p>
          )}

          {petugasTampil.length > 0 && (
            <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
              <table className="min-w-full text-left text-xs lg:text-sm">
                <thead className="bg-slate-50 text-[11px] uppercase text-slate-500">
                  <tr>
                    <th className="px-3 py-2">Petugas</th>
                    <th className="hidden px-2 py-2 lg:table-cell">Progres</th>
                    <th className="hidden px-2 py-2 lg:table-cell">Status jadwal</th>
                    <th className="px-2 py-2 text-right">Selesai</th>
                    <th className="hidden px-2 py-2 text-right lg:table-cell">Non-respon</th>
                    <th className="hidden px-2 py-2 text-right lg:table-cell">Dialihkan</th>
                    <th className="hidden px-2 py-2 text-right lg:table-cell">Diganti</th>
                    <th className="px-3 py-2 text-right">%</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {potong.map((p) => (
                    <FragmenBaris
                      key={p.tugas_id}
                      p={p}
                      tempo={tempoDari(p.persen, p.utama)}
                      aktif={terpilih === p.tugas_id}
                      onKlik={() => bukaPetugas(p.tugas_id)}
                      rinci={terpilih === p.tugas_id ? rinci : null}
                      onBatalAlih={(i) => void batalAlih(i)}
                      membatalkan={membatalkan}
                      muat={terpilih === p.tugas_id && muatRinci}
                      onCobaLagi={() => void muatDetail(p.tugas_id)}
                      galat={terpilih === p.tugas_id ? galatRinci : null}
                    />
                  ))}
                </tbody>
              </table>
              {jumlahHal > 1 && (
                <div className="flex items-center justify-between gap-2 border-t border-slate-100 px-3 py-2 text-xs text-slate-600">
                  <span className="tabular-nums">
                    Petugas {awal + 1}–{awal + potong.length} dari {petugasTampil.length}
                  </span>
                  <span className="flex gap-2">
                    <button type="button" onClick={() => setHalaman(Math.max(0, hal - 1))} disabled={hal <= 0} className="rounded-lg border border-slate-300 px-3 py-1.5 disabled:opacity-40">
                      Sebelumnya
                    </button>
                    <button type="button" onClick={() => setHalaman(Math.min(jumlahHal - 1, hal + 1))} disabled={hal >= jumlahHal - 1} className="rounded-lg border border-slate-300 px-3 py-1.5 disabled:opacity-40">
                      Berikutnya
                    </button>
                  </span>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {data?.sebaran && data.per_petugas.length > 0 && (
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <BarSebaran
            sebaran={data.sebaran}
            keterangan="Termasuk non-respon. Ketuk batang untuk melihat petugas."
            petugas={data.per_petugas
              .filter((p) => p.utama > 0)
              .map((p) => ({ id: p.tugas_id, nama: p.nama, pengawas: p.pengawas_nama, persen: p.persen, selesai: p.ditangani_sendiri, total: p.utama }))}
          />
        </div>
      )}
    </div>
  );
}

function FragmenBaris({
  p,
  tempo,
  aktif,
  onKlik,
  rinci,
  muat,
  galat,
  onCobaLagi,
  onBatalAlih,
  membatalkan,
}: {
  onBatalAlih: (i: ItemSampel) => void;
  membatalkan: boolean;
  p: BarisPetugas;
  tempo: HasilTempo | null;
  aktif: boolean;
  onKlik: () => void;
  rinci: Rinci | null;
  muat: boolean;
  galat: string | null;
  onCobaLagi: () => void;
}) {
  return (
    <>
      <tr onClick={onKlik} className={`cursor-pointer active:bg-slate-50 ${aktif ? "bg-blue-50/50" : ""}`}>
        <td className="px-3 py-3 text-sm font-medium text-slate-900">
          <button type="button" aria-expanded={aktif} className="text-left">{p.nama}</button>
          <div className="mt-1 lg:hidden"><BarPersen persen={p.persen} target={tempo?.target ?? null} tempo={tempo?.status ?? null} tanpaAngka label={`Progres ${p.nama}`} /></div>
          <div className="mt-1 flex flex-wrap gap-1 text-[11px] font-medium lg:hidden">
            {p.non_respon > 0 && <span className="rounded bg-amber-100 px-1.5 text-amber-800">Non-respon {p.non_respon}</span>}
            {p.dialihkan > 0 && <span className="rounded bg-purple-100 px-1.5 text-purple-800">Dialihkan {p.dialihkan}</span>}
            {p.diganti > 0 && <span className="rounded bg-purple-100 px-1.5 text-purple-800">Diganti {p.diganti}</span>}
          </div>
        </td>
        <td className="hidden w-64 px-2 py-3 lg:table-cell"><BarPersen persen={p.persen} target={tempo?.target ?? null} tempo={tempo?.status ?? null} tanpaAngka label={`Progres ${p.nama}`} /></td>
        <td className="hidden px-2 py-3 lg:table-cell">{tempo ? <BadgeTempo tempo={tempo} /> : <span className="text-slate-400">-</span>}</td>
        <td className="px-2 py-3 text-right tabular-nums">{p.ditangani_sendiri}/{p.utama}</td>
        <td className="hidden px-2 py-3 text-right tabular-nums text-amber-700 lg:table-cell">{p.non_respon}</td>
        <td className="hidden px-2 py-3 text-right tabular-nums text-purple-700 lg:table-cell">{p.dialihkan}</td>
        <td className="hidden px-2 py-3 text-right tabular-nums text-purple-700 lg:table-cell">{p.diganti}</td>
        <td className="px-3 py-3 text-right text-sm font-semibold tabular-nums">{p.persen}%</td>
      </tr>
      {aktif && (
        <tr>
          <td colSpan={8} className="bg-slate-50 px-3 py-3">
            {muat && <p className="text-sm text-slate-500">Memuat rincian…</p>}
            {galat && <KeadaanGagal pesan={galat} onCobaLagi={onCobaLagi} />}
            {rinci && <Rincian rinci={rinci} onBatalAlih={onBatalAlih} membatalkan={membatalkan} />}
          </td>
        </tr>
      )}
    </>
  );
}

function Rincian({ rinci, onBatalAlih, membatalkan }: { rinci: Rinci; onBatalAlih: (i: ItemSampel) => void; membatalkan: boolean }) {
  const lokasi = (i: ItemSampel) => [i.alamat, i.nama_desa, i.nama_kec].filter(Boolean).join(", ");
  return (
    <div className="space-y-3 text-sm">
      <p className="text-xs text-slate-600">
        Belum {rinci.petugas.belum} · Non-respon {rinci.petugas.non_respon} · Dialihkan {rinci.petugas.dialihkan} · Diganti {rinci.petugas.diganti}
      </p>

      {rinci.riwayat.length > 0 && (
        <div>
          <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Riwayat pergantian</h3>
          <ul className="mt-1 space-y-1.5">
            {rinci.riwayat.map((r, k) => (
              <li key={k} className="rounded-lg border border-purple-200 bg-white p-2 text-xs">
                <span className="font-medium text-purple-800">{NAMA_ARAH[r.arah] ?? r.arah}</span>
                <p className="text-slate-700">
                  {r.utama} → {r.pengganti} ({NAMA_STATUS_SAMPEL[r.status_pengganti] ?? r.status_pengganti})
                </p>
                {r.dialihkan_dari && <p className="text-slate-500">Dari petugas: {r.dialihkan_dari}</p>}
                {r.alasan && <p className="text-slate-500">Alasan: {r.alasan}</p>}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div>
        <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
          Sampel{typeof rinci.total_items === "number" && rinci.total_items > rinci.items.length ? ` (menampilkan ${rinci.items.length} dari ${rinci.total_items})` : ` (${rinci.items.length})`}
        </h3>
        {rinci.items.length === 0 && <p className="mt-1 text-xs text-slate-500">Tidak ada sampel.</p>}
        <ul className="mt-1 divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white lg:grid lg:grid-cols-2 lg:divide-y-0 lg:gap-px lg:overflow-hidden lg:bg-slate-200">
          {rinci.items.map((i) => (
            <li key={i.sampel_id} className="p-2.5 lg:bg-white">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-sm font-semibold text-slate-900">{i.nama_responden}</span>
                <span className={`rounded px-1.5 py-0.5 text-[11px] ${i.jenis_sampel === "UTAMA" ? "bg-blue-100 text-blue-800" : "bg-slate-200 text-slate-700"}`}>
                  {i.jenis_sampel === "UTAMA" ? "Utama" : "Cadangan"}
                </span>
                <span className={`rounded px-1.5 py-0.5 text-[11px] ${WARNA_STATUS[i.status_sampel] ?? "bg-slate-100 text-slate-700"}`}>
                  {NAMA_STATUS_SAMPEL[i.status_sampel] ?? i.status_sampel}
                </span>
              </div>
              <p className="text-xs text-slate-500">
                {lokasi(i) || "-"}
                {i.nks ? ` · NKS ${i.nks}` : ""}
                {i.no_urut_ruta ? ` · Ruta ${i.no_urut_ruta}` : ""}
              </p>
              {i.titipan_dari && <p className="text-xs font-medium text-indigo-700">Titipan dari {i.titipan_dari}</p>}
              {i.dialihkan_ke && <p className="text-xs text-purple-700">Slot dialihkan ke cadangan milik: {i.dialihkan_ke}</p>}
              {i.bisa_batal_alih && (
                <button type="button" disabled={membatalkan} onClick={() => onBatalAlih(i)} className="ui-btn ui-btn-sekunder mt-1.5 min-h-11">
                  Batalkan pengalihan
                </button>
              )}
              {i.alasan_non_respon && <p className="text-xs text-amber-700">Alasan: {i.alasan_non_respon}</p>}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
