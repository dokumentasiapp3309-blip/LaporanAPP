"use client";

import { useCallback, useEffect, useState } from "react";
import Bintang from "../../Bintang";
import RingkasanPenilaian, { rerata } from "./RingkasanPenilaian";
import { useDesktop } from "@/app/(mobile)/useDesktop";
import {
  MAKS_CATATAN,
  NAMA_KATEGORI,
  SKOR_MAKS,
  rataRata,
  type DataPenilaian,
  type IndikatorNilai,
  type KategoriNilai,
  type TargetNilai,
} from "@/lib/penilaian";

/** P7.1 — Daftar orang + formulir bintang 1–10. Dipakai tab Tahap 5 (desktop) dan /pengawas/penilaian. */
export default function PenilaianPanel({
  kegiatanId,
  judul,
  onUbah,
  lapangan,
  lebar = false,
  ringkas = false,
}: {
  kegiatanId: string;
  judul?: string;
  onUbah?: () => void;
  /** UI.7: baris bergaya tabel (halaman Pengawas di desktop). Tab Tahap 5 tidak memakainya. */
  lebar?: boolean;
  lapangan?: boolean;
  /** PN.3: tab Penilaian kegiatan, dengan ringkasan, progres PML, rata-rata, dan filter. */
  ringkas?: boolean;
}) {
  const desktop = useDesktop();
  const tabel = lebar || (ringkas && !!desktop);
  const [cari, setCari] = useState("");
  const [pml, setPml] = useState("");
  const [kec, setKec] = useState("");
  const [hanyaBelum, setHanyaBelum] = useState(false);
  const [data, setData] = useState<DataPenilaian | null>(null);
  const [galat, setGalat] = useState<string | null>(null);
  const [buka, setBuka] = useState<string | null>(null);
  const [tanpaAkses, setTanpaAkses] = useState(false);
  const url = `/api/kegiatan/${kegiatanId}/penilaian`;

  const muat = useCallback(async () => {
    try {
      const res = await fetch(lapangan ? `${url}?lapangan=1` : url, { cache: "no-store" });
      const json = (await res.json().catch(() => null)) as (DataPenilaian & { error?: string }) | null;
      if (res.status === 403) return setTanpaAkses(true);
      if (!res.ok || !json) return setGalat(json?.error ?? "Gagal memuat penilaian.");
      setData(json);
      setGalat(null);
    } catch {
      setGalat("Gagal terhubung ke server.");
    }
  }, [url, lapangan]);

  useEffect(() => {
    void muat();
  }, [muat]);

  // Petugas biasa di halaman detail desktop: panel tidak ditampilkan.
  if (tanpaAkses) return null;

  return (
    <div className="rounded-xl border border-gray-200 bg-white p-3.5 shadow-sm sm:p-5">
      <h2 className="text-base font-semibold text-gray-900">{judul ?? "Penilaian & supervisi"}</h2>
      {galat && (
        <p className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">
          {galat}{" "}
          <button type="button" onClick={() => void muat()} className="font-semibold underline">
            Coba lagi
          </button>
        </p>
      )}
      {ringkas && data && data.target.length > 0 && <RingkasanPenilaian target={data.target} pml={pml} onPilih={setPml} />}
      {tabel && data && data.target.length > 0 && (
        <label className="mt-2 flex items-center gap-2 text-sm text-gray-700">
          <input type="checkbox" checked={hanyaBelum} onChange={(e) => setHanyaBelum(e.target.checked)} />
          Tampilkan yang belum saya nilai saja
        </label>
      )}
      {!data && !galat && <p className="mt-2 text-sm text-gray-500">Memuat…</p>}
      {data?.arsip && <p className="mt-2 text-xs text-gray-500">Kegiatan diarsipkan, nilai hanya bisa dilihat.</p>}
      {data && data.target.length === 0 && (
        <p className="mt-2 text-sm text-gray-600">Belum ada orang yang bisa dinilai. Buat penugasan dan tentukan pengawasnya di Tahap 2.</p>
      )}

      {data && (ringkas ? data.target.length > 0 : data.target.some((t) => t.cari)) && (
        <div className="mt-3 space-y-2 rounded-lg bg-slate-50 p-3 text-sm">
          {data.target.some((t) => t.cari) && <p className="text-gray-700">Cari orang untuk disupervisi. Yang sudah Anda nilai selalu tampil.</p>}
          <div className="flex flex-wrap gap-2">
            <input type="search" value={cari} onChange={(e) => setCari(e.target.value)} placeholder="Nama" aria-label="Cari nama" className="min-w-40 flex-1 rounded-lg border border-gray-300 px-3 py-2" />
            {([["Semua PML", pml, setPml, "pml"], ["Semua kecamatan", kec, setKec, "kec"]] as const).map(([label, nilai, set, f]) => (
              <select key={f} value={nilai} onChange={(e) => set(e.target.value)} aria-label={label} className="rounded-lg border border-gray-300 px-3 py-2">
                <option value="">{label}</option>
                {[...new Set(data.target.map((t) => t[f]).filter((x): x is string => !!x))].sort().map((x) => <option key={x}>{x}</option>)}
              </select>
            ))}
          </div>
        </div>
      )}

      {data &&
        (["PENILAIAN", "SUPERVISI"] as KategoriNilai[]).map((kategori) => {
          const q = cari.trim().toLowerCase();
          const mencari = !!(q || pml || kec);
          const daftar = data.target.filter(
            (t) =>
              t.kategori === kategori &&
              (!ringkas || (t.nama.toLowerCase().includes(q) && (!pml || t.pml === pml) && (!kec || t.kec === kec))) &&
              (!t.cari || t.saya || buka === `${t.kategori}:${t.dinilai_id}` || (mencari && t.nama.toLowerCase().includes(q) && (!pml || t.pml === pml) && (!kec || t.kec === kec))),
          );
          if (daftar.length === 0) return null;
          const indikator = data.indikator[kategori];
          const sudah = daftar.filter((t) => t.saya || t.lainnya.length > 0).length;
          return (
            <section key={kategori} className="mt-4">
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="text-sm font-semibold text-gray-900">{NAMA_KATEGORI[kategori]}</h3>
                <span className="text-xs text-gray-500">
                  {sudah} dari {daftar.length} sudah dinilai
                </span>
              </div>
              {indikator.length === 0 && (
                <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
                  Admin belum mengaktifkan indikator untuk bagian ini (menu Indikator Nilai).
                </p>
              )}
              <ul className="mt-2 divide-y divide-gray-100 rounded-lg border border-gray-200">
                {tabel && (
                  <li className={`${KOLOM} bg-slate-50 px-3 py-2 text-xs font-semibold uppercase tracking-wide text-slate-500`}>
                    <span>Nama</span>
                    <span>Nilai Anda</span>
                    <span>Penilai lain</span>
                    <span className="text-right">Aksi</span>
                  </li>
                )}
                {daftar.filter((t) => !(tabel && hanyaBelum && t.saya && buka !== `${kategori}:${t.dinilai_id}`)).map((t) => {
                  const kunci = `${kategori}:${t.dinilai_id}`;
                  return (
                    <li key={kunci} className="px-3 py-2.5">
                      <div className={tabel ? KOLOM : "flex items-center justify-between gap-3"}>
                        <div className={tabel ? "contents" : "min-w-0"}>
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium text-gray-900">{t.nama}</p>
                            {ringkas && (
                              <>
                                <p className="truncate text-xs text-gray-500">{t.pml ? `PML: ${t.pml}` : "Tanpa PML"}</p>
                                <Bintang nilai={rerata(t)} />
                              </>
                            )}
                          </div>
                          <p className={tabel ? `text-sm ${t.saya ? "font-semibold text-gray-900" : "text-amber-700"}` : "text-xs text-gray-500"}>
                            {t.saya ? `${tabel ? "★" : "Nilai Anda"} ${t.saya.skor_rata_rata.toFixed(2)}` : "Belum Anda nilai"}
                          </p>
                          <div className={tabel ? undefined : "contents"}>
                          {t.lainnya.map((l, i) => (
                            <p key={i} className="text-xs text-gray-500">
                              {l.penilai_nama} ({l.peran_penilai === "KETUA_TIM" ? "Ketua Tim" : l.peran_penilai === "SUPERVISI" ? "Supervisor" : "Pengawas"}): {l.skor_rata_rata.toFixed(2)}
                            </p>
                          ))}
                          </div>
                        </div>
                        {t.boleh && indikator.length > 0 && (
                          <button
                            type="button"
                            aria-expanded={buka === kunci}
                            onClick={() => setBuka(buka === kunci ? null : kunci)}
                            className="col-start-4 min-h-9 shrink-0 justify-self-end rounded-lg border border-blue-200 px-3 text-sm font-medium text-blue-700 hover:bg-blue-50"
                          >
                            {buka === kunci ? "Tutup" : t.saya ? "Ubah nilai" : "Beri nilai"}
                          </button>
                        )}
                      </div>
                      {buka === kunci && (
                        <div className={tabel ? "max-w-3xl" : undefined}>
                        <Formulir
                          url={url}
                          target={t}
                          indikator={indikator}
                          onSimpan={async () => {
                            await muat();
                            setBuka(null);
                            onUbah?.();
                          }}
                        />
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
    </div>
  );
}

const KOLOM = "grid grid-cols-[minmax(0,1.2fr)_180px_minmax(0,1.5fr)_130px] items-center gap-4";

function Formulir({
  url,
  target,
  indikator,
  onSimpan,
}: {
  url: string;
  target: TargetNilai;
  indikator: IndikatorNilai[];
  onSimpan: () => Promise<void>;
}) {
  const [skor, setSkor] = useState<Record<string, number>>(target.saya?.skor ?? {});
  const [catatan, setCatatan] = useState(target.saya?.catatan_umum ?? "");
  const [proses, setProses] = useState(false);
  const [galat, setGalat] = useState<string | null>(null);
  const terisi = indikator.filter((i) => skor[i.indikator_id]);
  const lengkap = terisi.length === indikator.length;

  async function simpan() {
    setProses(true);
    setGalat(null);
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          dinilai_id: target.dinilai_id,
          kategori: target.kategori,
          skor: indikator.map((i) => ({ indikator_id: i.indikator_id, skor: skor[i.indikator_id] })),
          catatan_umum: catatan,
        }),
      });
      const json = (await res.json().catch(() => null)) as { error?: string } | null;
      if (!res.ok) setGalat(json?.error ?? "Gagal menyimpan nilai.");
      else await onSimpan();
    } catch {
      setGalat("Gagal terhubung ke server.");
    } finally {
      setProses(false);
    }
  }

  return (
    <div className="mt-3 space-y-4 border-t border-gray-100 pt-3">
      {indikator.map((i, n) => (
        <fieldset key={i.indikator_id}>
          <legend className="text-sm text-gray-800">
            {n + 1}. {i.pertanyaan}
          </legend>
          <div className="mt-1.5 grid max-w-md grid-cols-5 gap-1 sm:grid-cols-10">
            {Array.from({ length: SKOR_MAKS }, (_, x) => x + 1).map((b) => {
              const dipilih = skor[i.indikator_id] ?? 0;
              return (
                <button
                  key={b}
                  type="button"
                  disabled={proses}
                  aria-label={`${b} dari ${SKOR_MAKS} bintang`}
                  aria-pressed={dipilih === b}
                  onClick={() => setSkor((s) => ({ ...s, [i.indikator_id]: b }))}
                  className={`flex min-h-11 flex-col items-center justify-center rounded-lg focus-visible:outline-2 focus-visible:outline-blue-600 ${dipilih === b ? "bg-amber-100" : "hover:bg-gray-100"}`}
                >
                  <span className={`text-xl leading-none ${b <= dipilih ? "text-amber-500" : "text-gray-300"}`} aria-hidden="true">
                    ★
                  </span>
                  <span className="text-[11px] text-gray-600">{b}</span>
                </button>
              );
            })}
          </div>
        </fieldset>
      ))}
      <label className="block text-xs font-medium text-gray-700">
        Catatan (opsional)
        <textarea
          value={catatan}
          maxLength={MAKS_CATATAN}
          rows={3}
          onChange={(e) => setCatatan(e.target.value)}
          className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm font-normal text-gray-900"
        />
      </label>
      {galat && <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">{galat}</p>}
      <div className="flex items-center justify-between gap-3">
        <span className="text-xs text-gray-600">
          {lengkap ? `Rata-rata ${rataRata(indikator.map((i) => skor[i.indikator_id])).toFixed(2)}` : `${terisi.length} dari ${indikator.length} pertanyaan diisi`}
        </span>
        <button
          type="button"
          disabled={!lengkap || proses}
          onClick={() => void simpan()}
          className="min-h-11 rounded-lg bg-blue-600 px-4 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
        >
          {proses ? "Menyimpan…" : "Simpan nilai"}
        </button>
      </div>
    </div>
  );
}
