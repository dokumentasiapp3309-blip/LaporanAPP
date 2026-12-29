"use client";

import Link from "next/link";
import PilihCari from "@/components/PilihCari";
import { Spinner } from "@/components/umpan-balik";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { hariIniWib, INTERVAL_REFRESH_MS, petugasTertinggal, statusTempo } from "@/lib/monitoring";
import type { HasilTempo, PengawasMon, PetugasMon, RiwayatPergantian, SebaranItem } from "@/lib/monitoring";
import { useRefreshOtomatis } from "@/lib/refresh-otomatis";
import { BadgeTempo, BarPersen, BarSebaran, BarTumpukSeratus, DonutSampel, LegendaDonut } from "../MonitoringChart";
import { MemuatPanel } from "@/components/umpan-balik";
import type { ItemTumpukSeratus } from "../MonitoringChart";

const KUNCI_TANPA = "__tanpa__";
const MAKS_PER_HALAMAN = 25;
const MENIT_REFRESH = Math.round(INTERVAL_REFRESH_MS / 60000);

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
  kegiatan: {
    kegiatan_id: string;
    nama_kegiatan: string;
    status_kegiatan: string;
    mode_cadangan: string;
    tgl_mulai?: string | null;
    tgl_selesai?: string | null;
  };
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

const BADGE_STATUS_KEGIATAN: Record<string, string> = {
  DRAFT: "bg-gray-100 text-gray-700",
  AKTIF: "bg-green-100 text-green-700",
  SELESAI: "bg-blue-100 text-blue-700",
  ARSIP: "bg-amber-100 text-amber-800",
};

const NAMA_STATUS_SAMPEL: Record<string, string> = {
  BELUM: "Belum",
  BERHASIL: "Berhasil",
  NON_RESPON: "Non-respon",
  DIGANTI: "Diganti",
  TIDAK_DIGUNAKAN: "Tidak digunakan",
};

const KELAS_STATUS_SAMPEL: Record<string, string> = {
  BELUM: "bg-gray-100 text-gray-700",
  BERHASIL: "bg-green-50 text-green-700",
  NON_RESPON: "bg-amber-50 text-amber-700",
  DIGANTI: "bg-blue-50 text-blue-700",
  TIDAK_DIGUNAKAN: "bg-gray-100 text-gray-500",
};

const KETERANGAN_ARAH: Record<string, string> = {
  SENDIRI: "Diganti sendiri",
  DIALIHKAN_KELUAR: "Dialihkan ke petugas lain",
  TITIPAN_MASUK: "Titipan dari petugas lain",
};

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

function kunciPengawas(id: string | null | undefined): string {
  return id ?? KUNCI_TANPA;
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

function KartuKpi({
  judul,
  nilai,
  ket,
  tone = "biasa",
}: {
  judul: string;
  nilai: string;
  ket?: string;
  tone?: "biasa" | "bahaya";
}) {
  return (
    <div className="flex h-full flex-col justify-between rounded-lg border border-gray-200 bg-white p-3.5 shadow-sm sm:p-4">
      <p className="text-[11px] font-medium uppercase tracking-wide text-gray-500">{judul}</p>
      <p className={`mt-1.5 text-2xl font-semibold tabular-nums ${tone === "bahaya" ? "text-red-600" : "text-gray-900"}`}>
        {nilai}
      </p>
      {ket && <p className="mt-1 text-[11px] text-gray-500">{ket}</p>}
    </div>
  );
}

function BadgeStatusSampel({ status }: { status: string }) {
  return (
    <span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-medium ${KELAS_STATUS_SAMPEL[status] ?? "bg-gray-100 text-gray-700"}`}>
      {NAMA_STATUS_SAMPEL[status] ?? status}
    </span>
  );
}

function Mini({ judul, nilai }: { judul: string; nilai: number }) {
  return (
    <div className="rounded-md border border-gray-200 bg-white px-2 py-1.5 text-center">
      <p className="text-[10px] uppercase tracking-wide text-gray-500">{judul}</p>
      <p className="text-sm font-semibold tabular-nums text-gray-900">{nilai}</p>
    </div>
  );
}

function DetailPetugas({ kegiatanId, tugasId, versi }: { kegiatanId: string; tugasId: string; versi: number }) {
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

  // 280: ikut dimuat ulang tiap data induk diperbarui.
  useEffect(() => {
    void muat();
  }, [muat, versi]);

  return (
    <div className="space-y-3 border-t border-gray-100 bg-gray-50 px-3 py-3 sm:px-4">
      {memuat && !data && <MemuatPanel nama="rincian petugas" />}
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
                      <span className="font-medium">{r.utama || "-"}</span> →{" "}
                      <span className="font-medium">{r.pengganti || "-"}</span>{" "}
                      <BadgeStatusSampel status={r.status_pengganti} />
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
                        <tr key={it.sampel_id} className="transition-colors even:bg-gray-50/60 hover:bg-blue-50/40">
                          <td className="px-2 py-1.5 text-gray-600">{it.jenis_sampel === "CADANGAN" ? "Cadangan" : "Utama"}</td>
                          <td className="px-2 py-1.5">
                            <BadgeStatusSampel status={it.status_sampel} />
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
              <p className="mt-1 text-[11px] text-gray-500">
                Menampilkan {data.items.length} dari {data.total_items} sampel.
              </p>
            )}
          </div>
        </>
      )}
    </div>
  );
}

export default function MonitoringKegiatanClient({ kegiatanId }: { kegiatanId: string }) {
  const [data, setData] = useState<ResponsKegiatan | null>(null);
  const [memuat, setMemuat] = useState(true);
  const [galat, setGalat] = useState("");
  const [ditolak, setDitolak] = useState(false);
  const [diperbarui, setDiperbarui] = useState<Date | null>(null);

  const [modeGrafik, setModeGrafik] = useState<"pengawas" | "petugas">("petugas");
  const [qNama, setQNama] = useState("");
  const [pengawas, setPengawas] = useState("");
  const [hanyaTertinggal, setHanyaTertinggal] = useState(false);
  const [tertutup, setTertutup] = useState<Record<string, boolean>>({});
  const [halaman, setHalaman] = useState<Record<string, number>>({});
  const [petugasTerbuka, setPetugasTerbuka] = useState<string | null>(null);

  const [penuh, setPenuh] = useState(false);
  const [bisaPenuh, setBisaPenuh] = useState(false);
  const akar = useRef<HTMLElement>(null);
  const no = useRef(0);

  const muat = useCallback(async () => {
    const n = ++no.current;
    setMemuat(true);
    setGalat("");
    setDitolak(false);
    try {
      const r = await panggil(`/api/kegiatan/${kegiatanId}/sampel?lihat=monitoring`);
      if (n !== no.current) return;
      if (r.status === 403) {
        setDitolak(true);
        setGalat(r.j?.error ?? "Anda tidak memiliki akses untuk memantau kegiatan ini.");
        setData(null);
        setMemuat(false);
        return;
      }
      if (!r.ok || !r.j) {
        setGalat(r.j?.error ?? "Gagal memuat data monitoring kegiatan.");
        setMemuat(false);
        return;
      }
      setData(r.j as ResponsKegiatan);
      setDiperbarui(new Date());
    } catch {
      if (n !== no.current) return;
      setGalat("Gagal memuat data monitoring kegiatan. Periksa koneksi Anda.");
    }
    setMemuat(false);
  }, [kegiatanId]);

  useEffect(() => {
    void muat();
  }, [muat]);

  useRefreshOtomatis({ muat, memuat, galat: !!galat || ditolak, diperbarui, aktif: true, elemenRef: akar });

  useEffect(() => {
    setBisaPenuh(typeof document !== "undefined" && !!document.fullscreenEnabled);
    const ubah = () => setPenuh(!!akar.current && document.fullscreenElement === akar.current);
    document.addEventListener("fullscreenchange", ubah);
    return () => document.removeEventListener("fullscreenchange", ubah);
  }, []);

  async function ubahLayarPenuh() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await akar.current?.requestFullscreen();
    } catch {
      /* ditolak peramban: abaikan */
    }
  }

  const hariIni = hariIniWib();

  const tempoDari = useCallback(
    (persen: number, utama: number): HasilTempo | null => {
      if (!data || utama <= 0 || data.kegiatan.status_kegiatan === "ARSIP") return null;
      return statusTempo({
        persen,
        tglMulai: data.kegiatan.tgl_mulai,
        tglSelesai: data.kegiatan.tgl_selesai,
        hariIni,
      });
    },
    [data, hariIni],
  );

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
          .filter((p) => !hanyaTertinggal || petugasTertinggal(p, data.kegiatan, hariIni)),
      }))
      .filter((x) => x.petugas.length > 0);
  }, [data, pengawasAktif, qn, hanyaTertinggal, hariIni]);

  const dataTumpuk = useMemo<ItemTumpukSeratus[]>(() => {
    if (!data) return [];
    if (modeGrafik === "pengawas") {
      // 282: mengikuti saringan yang sama dengan daftar di bawah.
      return kelompok.map(({ g, petugas: daftar }) => {
        let selesai = 0;
        let nonRespon = 0;
        let belum = 0;
        let utama = 0;
        for (const p of daftar) {
          const t = Math.max(0, Math.min(p.ditangani_sendiri, p.utama));
          const nr = Math.max(0, Math.min(p.non_respon, t));
          selesai += Math.max(0, t - nr);
          nonRespon += nr;
          belum += Math.max(0, p.utama - t);
          utama += p.utama;
        }
        return {
          id: kunciPengawas(g.pengawas_id),
          label: g.pengawas_nama,
          sublabel: `${utama} sampel`,
          selesai,
          nonRespon,
          belum,
        };
      });
    }
    // Grafik pencacah: hanya yang memegang sampel.
    const tampil = new Set(kelompok.flatMap((x) => x.petugas.map((p) => p.tugas_id)));
    const petugasFiltered = data.per_petugas.filter((p) => p.utama > 0 && tampil.has(p.tugas_id));
    return petugasFiltered.map((p) => {
      const t = Math.max(0, Math.min(p.ditangani_sendiri, p.utama));
      const nr = Math.max(0, Math.min(p.non_respon, t));
      return {
        id: p.tugas_id,
        label: p.nama || "-",
        sublabel: `${p.utama} sampel`,
        selesai: Math.max(0, t - nr),
        nonRespon: nr,
        belum: Math.max(0, p.utama - t),
      };
    });
  }, [data, modeGrafik, kelompok]);

  if (ditolak) {
    return (
      <section className="rounded-lg border border-red-200 bg-red-50 p-6 text-center shadow-sm" role="alert">
        <h1 className="text-base font-semibold text-red-900">Akses ditolak</h1>
        <p className="mt-1.5 text-sm text-red-700">{galat}</p>
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          <Link
            href={`/kegiatan/${kegiatanId}`}
            className="rounded-lg border border-red-300 bg-white px-4 py-2 text-sm font-medium text-red-700 transition-colors hover:bg-red-100"
          >
            Kembali ke detail kegiatan
          </Link>
          <Link
            href="/kegiatan"
            className="rounded-lg bg-red-700 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-red-800"
          >
            Daftar kegiatan
          </Link>
        </div>
      </section>
    );
  }

  const g0 = data?.global;
  const tempoGlobal = g0 ? tempoDari(g0.persen, g0.utama) : null;
  const rasioNonRespon = g0 && g0.utama > 0 ? Math.round((g0.non_respon / g0.utama) * 100) : 0;
  const petugasPerluPerhatian = data
    ? data.per_petugas.filter((p) => petugasTertinggal(p, data.kegiatan, hariIni)).length
    : 0;

  return (
    <section ref={akar} className={`space-y-4 ${penuh ? "overflow-y-auto bg-gray-50 p-4 sm:p-6" : ""}`}>
      {/* Header kegiatan */}
      <header className="rounded-lg border border-gray-200 bg-white p-4 shadow-sm sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1 basis-64">
            <div className="flex flex-wrap items-center gap-2">
              {data && (
                <span
                  className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                    BADGE_STATUS_KEGIATAN[data.kegiatan.status_kegiatan] ?? "bg-gray-100 text-gray-700"
                  }`}
                >
                  {data.kegiatan.status_kegiatan}
                </span>
              )}
              <BadgeTempo tempo={tempoGlobal} />
              {data?.hanya_lihat && (
                <span className="inline-flex items-center rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-medium text-indigo-700 ring-1 ring-inset ring-indigo-200">
                  Hanya-lihat
                </span>
              )}
            </div>
            <h1 className="mt-2 break-words text-lg font-semibold text-gray-900 sm:text-xl">
              {data ? data.kegiatan.nama_kegiatan : "Monitoring Kegiatan"}
            </h1>
            <p className="mt-0.5 text-xs text-gray-500 sm:text-sm">
              {data ? `Periode ${rentang(data.kegiatan.tgl_mulai, data.kegiatan.tgl_selesai)}` : "Memuat data kegiatan…"}
              {data?.kegiatan.mode_cadangan === "GLOBAL_KAB" ? " · Target kabupaten" : data ? " · Cadangan per petugas" : ""}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs text-gray-500">
            {diperbarui && (
              <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-gray-50 px-2.5 py-1 ring-1 ring-inset ring-gray-200">
                <span className={`h-1.5 w-1.5 rounded-full ${galat ? "bg-red-500" : "bg-emerald-500"}`} aria-hidden="true" />
                {fmtJam(diperbarui)} WIB · {galat ? "otomatis berhenti" : `tiap ${MENIT_REFRESH} mnt`}
              </span>
            )}
            {bisaPenuh && (
              <button
                type="button"
                onClick={() => void ubahLayarPenuh()}
                aria-pressed={penuh}
                className="rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 transition-colors hover:bg-gray-50 sm:text-sm"
              >
                {penuh ? "Keluar layar penuh" : "Layar penuh"}
              </button>
            )}
            <button
              type="button"
              onClick={() => void muat()}
              disabled={memuat}
              className="rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 transition-colors hover:bg-gray-50 disabled:opacity-40 sm:text-sm"
            >
              {memuat && <span className="mr-1.5 inline-block align-middle"><Spinner /></span>}
              Segarkan
            </button>
          </div>
        </div>
      </header>

      {galat && (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">
          <span>{galat}</span>
          <button type="button" onClick={() => void muat()} className="font-medium underline">
            Coba lagi
          </button>
        </div>
      )}

      {!data && memuat && (
        <div className="space-y-4" aria-busy="true">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="h-24 animate-pulse rounded-lg bg-slate-200" />
            ))}
          </div>
          <div className="h-48 animate-pulse rounded-lg bg-slate-200" />
        </div>
      )}

      {data && g0 && (
        <>
          {/* 5 KPI */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <KartuKpi
              judul="Total sampel utama"
              nilai={g0.utama.toLocaleString("id-ID")}
              ket={`${g0.belum.toLocaleString("id-ID")} belum selesai`}
            />
            <KartuKpi
              judul="Selesai"
              nilai={g0.utama > 0 ? `${g0.persen}%` : "—"}
              ket={g0.utama > 0 ? `${g0.ditangani.toLocaleString("id-ID")} dari ${g0.utama.toLocaleString("id-ID")} · Termasuk non-respon` : "Belum ada sampel"}
            />
            <KartuKpi
              judul="Non-respon"
              nilai={g0.utama > 0 ? `${rasioNonRespon}%` : "—"}
              ket={`${g0.non_respon.toLocaleString("id-ID")} sampel`}
            />
            <button type="button" onClick={() => setHanyaTertinggal((v) => !v)} aria-pressed={hanyaTertinggal} title="Tampilkan hanya yang tertinggal" className={`rounded-lg text-left hover:ring-2 hover:ring-blue-300 ${hanyaTertinggal ? "ring-2 ring-blue-500" : ""}`}>
            <KartuKpi
              judul="Perlu perhatian"
              nilai={`${petugasPerluPerhatian} petugas`}
              ket={`dari ${data.per_petugas.length} petugas`}
              tone={petugasPerluPerhatian > 0 ? "bahaya" : "biasa"}
            />
            </button>
          </div>


          {/* Donut + Sebaran */}
          <div className="grid gap-4 rounded-lg border border-gray-200 bg-white p-4 shadow-sm lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            <div className="flex flex-wrap items-center gap-5">
              <DonutSampel
                utama={g0.utama}
                ditangani={g0.ditangani}
                nonRespon={g0.non_respon}
                persen={g0.persen}
                ukuran={120}
                tebal={13}
                judul={data.kegiatan.nama_kegiatan}
              />
              <div className="min-w-[12rem] flex-1 space-y-2">
                <LegendaDonut />
                <p className="text-xs tabular-nums text-gray-600">
                  {g0.utama > 0 ? `${g0.ditangani}/${g0.utama} sampel selesai (termasuk non-respon)` : "Belum ada sampel"} · Non-respon {g0.non_respon} · Dialihkan {g0.dialihkan} · Diganti {g0.diganti}
                </p>
                <p className="text-[11px] text-gray-500">
                  Bar pengawas dan petugas memakai selesai sendiri (tanpa yang dialihkan), sehingga angkanya bisa berbeda dari donut.
                </p>
              </div>
            </div>
            <div className="border-t border-gray-100 pt-4 lg:border-l lg:border-t-0 lg:pl-5 lg:pt-0">
              <BarSebaran
                sebaran={data.sebaran}
                keterangan="Termasuk non-respon. Klik batang untuk melihat petugas."
                petugas={data.per_petugas
                  .filter((p) => p.utama > 0)
                  .map((p) => ({ id: p.tugas_id, nama: p.nama, pengawas: p.pengawas_nama, persen: p.persen, selesai: p.ditangani_sendiri, total: p.utama }))}
              />
            </div>
          </div>

          <div className="space-y-3 rounded-lg border border-gray-200 bg-white p-4 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">Perbandingan proporsi (100%)</p>
              <div className="inline-flex rounded-full bg-gray-100 p-0.5 text-xs" role="tablist" aria-label="Pengelompokan grafik proporsi">
                {(["petugas", "pengawas"] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    role="tab"
                    aria-selected={modeGrafik === m}
                    onClick={() => setModeGrafik(m)}
                    className={`rounded-full px-3 py-1 font-medium transition-colors ${
                      modeGrafik === m ? "bg-white text-blue-700 shadow-sm" : "text-gray-600 hover:text-gray-900"
                    }`}
                  >
                    {m === "pengawas" ? "Pengawas" : "Pencacah"}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input type="search" value={qNama} onChange={(e) => setQNama(e.target.value)} placeholder="Cari nama petugas" aria-label="Cari nama petugas" className="min-h-11 w-full rounded-lg border border-gray-300 px-3 text-sm sm:min-h-9 sm:w-48" />
              <div className="w-full sm:w-52">
                <PilihCari
                    label="Filter pengawas"
                    value={pengawasAktif}
                    onChange={setPengawas}
                    kosong="Semua pengawas"
                    opsi={data.per_pengawas.map((x) => ({ value: kunciPengawas(x.pengawas_id), label: x.pengawas_nama }))}
                    className="min-h-11 w-full rounded-lg border border-gray-300 bg-white px-3 text-sm sm:min-h-9"
                  />
              </div>
              <label className="flex min-h-11 items-center gap-2 text-sm text-gray-700 sm:min-h-9">
                  <input type="checkbox" checked={hanyaTertinggal} onChange={(e) => setHanyaTertinggal(e.target.checked)} />
                  Hanya yang tertinggal
                </label>
            </div>
            {dataTumpuk.length > 0 ? (
              <BarTumpukSeratus
                items={dataTumpuk}
                judul={
                  modeGrafik === "pengawas"
                    ? "Proporsi sampel per pengawas (selesai sendiri, termasuk non-respon)"
                    : "Proporsi sampel per pencacah (selesai sendiri, termasuk non-respon)"
                }
              />
            ) : (
              <p className="py-4 text-center text-xs text-gray-500">Belum ada data untuk ditampilkan.</p>
            )}
          </div>

          {/* Daftar Pengawas / Petugas */}
          {kelompok.length === 0 && (
            <p className="rounded-lg border border-gray-200 bg-white px-4 py-6 text-center text-sm text-gray-500 shadow-sm">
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
            const jmlTertinggal = data.per_petugas.filter((p) => (p.pengawas_id ?? null) === g.pengawas_id && petugasTertinggal(p, data.kegiatan, hariIni)).length;
            return (
              <section key={kunci} className={`overflow-hidden rounded-lg border border-gray-200 bg-white shadow-sm ${!lipat ? "border-l-4 border-l-blue-500" : ""}`}>
                <button
                  type="button"
                  onClick={() => setTertutup((p) => ({ ...p, [kunci]: !lipat }))}
                  aria-expanded={!lipat}
                  className={`block w-full px-4 py-3 text-left transition-colors ${!lipat ? "bg-slate-50/70 hover:bg-slate-50" : "hover:bg-gray-50"}`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0 flex-1 basis-48">
                      <h2 className="break-words text-sm font-semibold text-gray-900">{g.pengawas_nama}</h2>
                      <p className="text-xs tabular-nums text-gray-500">
                        {g.jumlah_petugas} petugas · {g.utama > 0 ? `${g.ditangani_sendiri}/${g.utama} sampel selesai sendiri` : "Belum ada sampel"}
                        {jmlTertinggal > 0 && <span className="font-medium text-amber-700"> · {jmlTertinggal} tertinggal</span>}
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
                    <BarPersen persen={g.persen} target={tg?.target ?? null} tempo={tg?.status ?? null} label={`Progres tim ${g.pengawas_nama}`} />
                  </div>
                </button>

                {!lipat && (
                  <div className="border-t border-gray-200">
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
                              className={`block w-full px-4 py-2.5 text-left transition-colors ${buka ? "bg-blue-50/40" : "hover:bg-blue-50/30"}`}
                            >
                              <div className="grid grid-cols-1 items-center gap-2 sm:grid-cols-[minmax(0,12rem)_minmax(0,1fr)]">
                                <p className="break-words text-sm text-gray-900">{p.nama || "-"}</p>
                                <BarPersen persen={p.persen} target={tp?.target ?? null} tempo={tp?.status ?? null} label={`Progres ${p.nama}`} />
                              </div>
                              <p className="mt-1 text-xs tabular-nums text-gray-500">
                                {p.utama > 0 ? `${p.ditangani_sendiri}/${p.utama} sendiri` : "Belum ada sampel"} · Non-respon {p.non_respon} · Dialihkan {p.dialihkan} · Diganti {p.diganti}
                                <span className="text-gray-400"> · {buka ? "▾ Tutup rincian" : "▸ Rincian"}</span>
                              </p>
                            </button>
                            {buka && <DetailPetugas kegiatanId={kegiatanId} tugasId={p.tugas_id} versi={diperbarui?.getTime() ?? 0} />}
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
    </section>
  );
}
