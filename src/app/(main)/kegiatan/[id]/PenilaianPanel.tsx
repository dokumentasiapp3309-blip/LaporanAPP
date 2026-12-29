"use client";

import { Status } from "@/components/ui";

import { useCallback, useEffect, useRef, useState } from "react";
import { PERISTIWA_RINGKASAN } from "@/app/(mobile)/usePerluAlih";
import { useLapis } from "@/components/tombolKembali";
import PilihCari from "@/components/PilihCari";
import { klikBaris } from "@/components/MenuAksi";
import { Skeleton, TombolProses, konfirmasi, toast } from "@/components/umpan-balik";
import Bintang from "../../Bintang";
import RingkasanPenilaian from "./RingkasanPenilaian";
import NilaiSemua from "./NilaiSemua";
import BintangPilih from "./BintangPilih";
import {
  MAKS_CATATAN,
  labelPml,
  NAMA_KATEGORI,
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
  ringkas = false,
  lipatSelesai = false,
}: {
  kegiatanId: string;
  judul?: string;
  onUbah?: () => void;
  /** Dipakai halaman Pengawas di desktop; tata letak daftar kini menyesuaikan sendiri. */
  lebar?: boolean;
  lapangan?: boolean;
  /** PN.3: tab Penilaian kegiatan, dengan ringkasan, progres PML, rata-rata, dan filter. */
  ringkas?: boolean;
  /** Halaman Pengawas: yang sudah dinilai dilipat, pengawas yang harus disupervisi langsung tampil. */
  lipatSelesai?: boolean;
}) {
  const [cari, setCari] = useState("");
  const [pml, setPml] = useState("");
  const [hanyaBelum, setHanyaBelum] = useState(false);
  const [tampilSudah, setTampilSudah] = useState(false);
  const [data, setData] = useState<DataPenilaian | null>(null);
  const [galat, setGalat] = useState<string | null>(null);
  const [buka, setBuka] = useState<string | null>(null);
  const [massal, setMassal] = useState<KategoriNilai | null>(null);
  const [tersimpan, setTersimpan] = useState("");
  const [tanpaAkses, setTanpaAkses] = useState(false);
  const url = `/api/kegiatan/${kegiatanId}/penilaian`;
  const kotor = useRef(false); // formulir terbuka punya isian belum disimpan

  async function tutup() {
    if (kotor.current && !(await konfirmasi({ judul: "Buang nilai yang belum disimpan?", labelYa: "Buang", bahaya: true }))) return;
    kotor.current = false;
    setTersimpan("");
    setBuka(null);
  }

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

  useLapis(!!buka, () => void tutup());

  // Satu aturan untuk daftar dan untuk "Simpan & berikutnya".
  const q = cari.trim().toLowerCase();
  const tampak = (t: TargetNilai) => {
    const cocok = t.nama.toLowerCase().includes(q) && (!pml || t.pml_id === pml);
    if (ringkas && !cocok) return false;
    return !t.cari || (lipatSelesai && t.kategori === "SUPERVISI") || !!t.saya || (!!(q || pml) && cocok);
  };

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
      {ringkas && data?.pantau && data.target.length > 0 && <RingkasanPenilaian target={data.target} />}
      {!lipatSelesai && data && data.target.length > 0 && (
        <label className="mt-2 flex min-h-11 items-center gap-2 text-sm text-gray-700 sm:min-h-9">
          <input type="checkbox" checked={hanyaBelum} onChange={(e) => setHanyaBelum(e.target.checked)} />
          Tampilkan yang belum saya nilai saja
        </label>
      )}
      {!data && !galat && <Skeleton baris={4} />}
      {data?.arsip && <p className="mt-2 text-xs text-gray-500">Kegiatan diarsipkan, nilai hanya bisa dilihat.</p>}
      {data && data.target.length === 0 && (
        <p className="mt-2 text-sm text-gray-600">Belum ada orang yang bisa dinilai. Buat penugasan dan tentukan pengawasnya di Tahap 2.</p>
      )}

      {data && (ringkas ? data.target.length > 0 : data.target.some((t) => t.cari)) && (
        <div className="mt-3 space-y-2 rounded-lg bg-slate-50 p-3 text-sm">
          {data.target.some((t) => t.cari) && <p className="text-gray-700">Cari orang untuk disupervisi. Yang sudah Anda nilai selalu tampil.</p>}
          <div className="flex flex-wrap gap-2">
            <input type="search" value={cari} onChange={(e) => setCari(e.target.value)} placeholder="Nama" aria-label="Cari nama" className="min-h-11 min-w-40 flex-1 rounded-lg border border-gray-300 bg-white px-3 sm:min-h-9" />
            <div className="w-full sm:w-64">
              <PilihCari
                label="Saring PML"
                value={pml}
                onChange={setPml}
                kosong="Semua PML"
                opsi={[...labelPml(data.target)].map(([value, label]) => ({ value, label }))}
                className="min-h-11 w-full rounded-lg border border-gray-300 bg-white px-3 sm:min-h-9"
              />
            </div>
          </div>
        </div>
      )}

      {data &&
        (["PENILAIAN", "SUPERVISI"] as KategoriNilai[]).map((kategori) => {
          const sekategori = data.target.filter((t) => t.kategori === kategori);
          const daftar = sekategori.filter((t) => buka === `${t.kategori}:${t.dinilai_id}` || tampak(t));
          // Bila ada yang tersembunyi, hitungan "x dari y" dan "Semua sudah dinilai" menyesatkan.
          const utuh = daftar.length === sekategori.length;
          if (daftar.length === 0) return null;
          const indikator = data.indikator[kategori];
          const sudah = daftar.filter((t) => t.saya).length;
          // Hanya orang yang memang boleh Anda nilai (atau sudah) yang dihitung.
          const jatah = daftar.filter((t) => t.boleh || t.saya).length;
          return (
            <section key={kategori} className="mt-4">
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="text-sm font-semibold text-gray-900">{NAMA_KATEGORI[kategori]}</h3>
                {jatah > 0 && (
                  <span className="text-xs text-gray-500">
                    Anda sudah menilai {sudah}
                    {utuh ? ` dari ${jatah}` : " orang"}
                  </span>
                )}
              </div>
              {indikator.length === 0 && (
                <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
                  Admin belum mengaktifkan indikator untuk bagian ini (menu Indikator Nilai).
                </p>
              )}
              {data.ketua && indikator.length > 0 && data.target.some((t) => t.kategori === kategori && t.boleh && !t.saya) && (
                <button type="button" onClick={() => setMassal(kategori)} className="ui-btn ui-btn-sekunder mt-2 min-h-11 sm:min-h-9">
                  Nilai semua {kategori === "PENILAIAN" ? "petugas" : "pengawas"}
                </button>
              )}
              <ul className="mt-2 divide-y divide-gray-100 rounded-lg border border-gray-200 empty:hidden">
                {daftar.filter((t) => !((hanyaBelum || (lipatSelesai && !tampilSudah)) && t.saya && buka !== `${t.kategori}:${t.dinilai_id}`)).map((t) => {
                  const kunci = `${kategori}:${t.dinilai_id}`;
                  const bisa = t.boleh && indikator.length > 0;
                  return (
                    <li
                      key={kunci}
                      {...(bisa ? klikBaris(() => setBuka(kunci)) : {})}
                      className={`flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-3 py-2.5 ${bisa ? "cursor-pointer hover:bg-blue-50 hover:shadow-[inset_4px_0_0_var(--color-blue-600)]" : ""}`}
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-gray-900">{t.nama}</p>
                        {ringkas && <p className="truncate text-xs text-gray-500">{t.pml ? `Pengawas: ${t.pml}` : "Tanpa pengawas"}</p>}
                        {(t.saya || (t.boleh && indikator.length > 0)) && (
                          <p className="mt-1">
                            <Status jenis={t.saya ? "selesai" : "belum"}>{t.saya ? `Nilai Anda ${t.saya.skor_rata_rata.toFixed(2)}` : "Belum Anda nilai"}</Status>
                          </p>
                        )}
                      </div>
                      {data.pantau && (
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="text-gray-500">Rata-rata</span>
                          <Bintang nilai={t.rata} />
                          {kategori === "PENILAIAN" && t.pml && <Tanda nama="Pengawas" sudah={t.dinilai_pml} />}
                          <Tanda nama="Ketua Tim" sudah={t.dinilai_ketua} />
                        </div>
                      )}
                      {bisa && (
                        <button type="button" onClick={() => setBuka(kunci)} className="ui-btn ui-btn-sekunder min-h-11 shrink-0 sm:min-h-9">
                          {t.saya ? "Ubah nilai" : "Beri nilai"}
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
              {lipatSelesai && sudah > 0 && (
                <button type="button" aria-expanded={tampilSudah} onClick={() => setTampilSudah(!tampilSudah)} className="flex min-h-11 items-center text-sm font-semibold text-blue-700">
                  {tampilSudah ? "Sembunyikan yang sudah dinilai" : `Sudah dinilai (${sudah})`}
                </button>
              )}
              {lipatSelesai && utuh && sudah === daftar.length && !tampilSudah && <p className="rounded-lg bg-green-50 px-3 py-2 text-sm text-green-800">Semua sudah dinilai.</p>}
            </section>
          );
        })}

      {data &&
        buka &&
        (() => {
          const t = data.target.find((x) => `${x.kategori}:${x.dinilai_id}` === buka);
          if (!t) return null;
          // Berikutnya: orang dalam kategori yang sama yang belum saya nilai, mulai setelah yang sedang dibuka.
          const sekelompok = data.target.filter((x) => x.kategori === t.kategori);
          const i = sekelompok.indexOf(t);
          const lanjut = [...sekelompok.slice(i + 1), ...sekelompok.slice(0, i)].find((x) => x.boleh && !x.saya && tampak(x));
          return (
            <Modal penuh judul={`${NAMA_KATEGORI[t.kategori]}: ${t.nama}`} onTutup={() => void tutup()}>
              {tersimpan && <p role="status" className="rounded-lg bg-green-50 px-3 py-2 text-sm text-green-800">{tersimpan}</p>}
              <Formulir
                key={buka}
                url={url}
                target={t}
                indikator={data.indikator[t.kategori]}
                adaBerikutnya={!!lanjut}
                onBasi={() => void muat()}
                onKotor={(k) => {
                  kotor.current = k;
                }}
                onSimpan={async (terus) => {
                  kotor.current = false;
                  window.dispatchEvent(new Event(PERISTIWA_RINGKASAN));
                  await muat();
                  onUbah?.();
                  if (terus && lanjut) {
                    setTersimpan(`Nilai ${t.nama} disimpan.`);
                    setBuka(`${lanjut.kategori}:${lanjut.dinilai_id}`);
                  } else {
                    toast(`Nilai ${t.nama} disimpan`);
                    setTersimpan("");
                    setBuka(null);
                  }
                }}
              />
            </Modal>
          );
        })()}

      {data && massal && (
        <NilaiSemua
          url={url}
          judul={`Nilai semua ${massal === "PENILAIAN" ? "petugas" : "pengawas"}`}
          kategori={massal}
          indikator={data.indikator[massal]}
          orang={data.target.filter((t) => t.kategori === massal && t.boleh && !t.saya)}
          onTutup={() => setMassal(null)}
          onSelesai={async () => {
            setMassal(null);
            window.dispatchEvent(new Event(PERISTIWA_RINGKASAN));
            await muat();
            onUbah?.();
          }}
        />
      )}
    </div>
  );
}

function Tanda({ nama, sudah }: { nama: string; sudah: boolean }) {
  return (
    <span className={`rounded-full border px-2 py-0.5 ${sudah ? "border-green-300 bg-green-50 text-green-800" : "border-gray-300 text-gray-600"}`}>
      {nama} {sudah ? "✓" : "belum"}
    </span>
  );
}

/** Dialog bawaan browser; Escape melewati onTutup agar isian tidak hilang diam-diam. */
/** `penuh`: di HP memenuhi layar. */
export function Modal({ judul, onTutup, children, penuh }: { judul: string; onTutup: () => void; children: React.ReactNode; penuh?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (ref.current && !ref.current.open) ref.current.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={judul}
      onCancel={(e) => {
        e.preventDefault();
        onTutup();
      }}
      className={`m-auto max-h-[90dvh] w-[calc(100%-1rem)] max-w-xl overflow-y-auto rounded-2xl bg-white p-4 text-slate-900 shadow-xl backdrop:bg-black/40 sm:p-5 ${penuh ? "open:flex open:flex-col max-sm:m-0 max-sm:h-dvh max-sm:max-h-dvh max-sm:w-screen max-sm:max-w-none max-sm:rounded-none" : ""}`}
    >
      <div className="mb-2 flex items-start justify-between gap-3">
        <h2 className="text-base font-semibold">{judul}</h2>
        <button type="button" onClick={onTutup} aria-label="Tutup" className="flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-lg hover:bg-gray-100">
          ✕
        </button>
      </div>
      {children}
    </dialog>
  );
}

function Formulir({
  url,
  target,
  indikator,
  onSimpan,
  onKotor,
  adaBerikutnya,
  onBasi,
}: {
  adaBerikutnya: boolean;
  /** Server menolak karena data berubah (409): muat ulang indikator. */
  onBasi: () => void;
  onKotor: (kotor: boolean) => void;
  url: string;
  target: TargetNilai;
  indikator: IndikatorNilai[];
  onSimpan: (terus: boolean) => Promise<void>;
}) {
  const [skor, setSkor] = useState<Record<string, number>>(target.saya?.skor ?? {});
  const [catatan, setCatatan] = useState(target.saya?.catatan_umum ?? "");
  const [proses, setProses] = useState(false);
  const [galat, setGalat] = useState<string | null>(null);
  const terisi = indikator.filter((i) => skor[i.indikator_id]);
  const lengkap = terisi.length === indikator.length;
  const berubah =
    catatan !== (target.saya?.catatan_umum ?? "") || indikator.some((i) => skor[i.indikator_id] !== target.saya?.skor[i.indikator_id]);
  useEffect(() => {
    onKotor(berubah);
  }, [berubah, onKotor]);

  async function simpan(terus: boolean) {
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
      if (!res.ok) {
        setGalat(json?.error ?? "Gagal menyimpan nilai.");
        if (res.status === 409) onBasi();
      }
      else await onSimpan(terus);
    } catch {
      setGalat("Gagal terhubung ke server.");
    } finally {
      setProses(false);
    }
  }

  return (
    <div className="mt-3 flex flex-[1_0_auto] flex-col gap-4 border-t border-gray-100 pt-3">
      {indikator.map((i, n) => (
        <fieldset key={i.indikator_id}>
          <legend className="text-sm text-gray-800">
            {n + 1}. {i.pertanyaan}
          </legend>
          <BintangPilih nilai={skor[i.indikator_id] ?? 0} mati={proses} onPilih={(b) => setSkor((x) => ({ ...x, [i.indikator_id]: b }))} />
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
      <div className="sticky -bottom-4 -mx-4 -mb-4 mt-auto flex flex-col gap-2 border-t border-gray-200 bg-white px-4 py-3 sm:-bottom-5 sm:-mx-5 sm:-mb-5 sm:flex-row sm:items-center sm:justify-between sm:px-5">
        <span className="text-sm font-medium text-gray-700">
          {lengkap ? `Rata-rata ${rataRata(indikator.map((i) => skor[i.indikator_id])).toFixed(2)}` : `${terisi.length} dari ${indikator.length} pertanyaan diisi`}
        </span>
        <div className="flex gap-2 [&>*]:flex-1">
          <TombolProses sibuk={proses} teksSibuk="Menyimpan…" disabled={!lengkap} onClick={() => void simpan(false)} className={`ui-btn min-h-11 ${adaBerikutnya ? "ui-btn-sekunder" : "ui-btn-utama"}`}>
            Simpan nilai
          </TombolProses>
          {adaBerikutnya && (
            <button type="button" disabled={!lengkap || proses} onClick={() => void simpan(true)} className="ui-btn ui-btn-utama min-h-11">
              Simpan &amp; berikutnya
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
