"use client";

import { toast } from "@/components/umpan-balik";
import { useRef, useState } from "react";
import { ketGalat, LABEL_KET_BAGI, pecahSls, type EntriBagi, type KetBagi } from "@/lib/updating";

/** 12.2b — Bagi SLS lewat ketik/tempel atau template Excel; selalu lewat pratinjau sebelum disimpan. */

interface BarisPratinjau {
  id_sub_sls: string;
  tugas_id: string;
  ket: KetBagi;
  nama_sls: string;
  nama_desa: string;
  nama_kec: string;
  pemilik_id: string | null;
  pemilik_lama: string;
}
interface Pratinjau {
  entri: EntriBagi[];
  baris: BarisPratinjau[];
  galat_berkas: string[];
}

const TAMPIL = 200;
const TOMBOL = "rounded-lg bg-blue-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50";

export default function BagiSlsMassal(props: {
  kegiatanId: string;
  tugasId: string;
  namaPetugas: Map<string, string>;
  onSimpan: () => Promise<unknown>;
}) {
  const url = `/api/kegiatan/${props.kegiatanId}/updating/massal`;
  const [teks, setTeks] = useState("");
  const [pratinjau, setPratinjau] = useState<Pratinjau | null>(null);
  const [asalKetik, setAsalKetik] = useState(false);
  const [pindahkan, setPindahkan] = useState(false);
  const [proses, setProses] = useState(false);
  const setGalat = (teks: string | null) => {
    if (teks) toast(teks, { gagal: true });
  };
  const berkasRef = useRef<HTMLInputElement>(null);

  async function kirim<T>(body: BodyInit, json: boolean): Promise<T | null> {
    setProses(true);
    setGalat("");
    try {
      const res = await fetch(url, { method: "POST", body, headers: json ? { "Content-Type": "application/json" } : undefined });
      const j = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
      if (res.ok && j) return j;
      setGalat(j?.error ?? "Gagal memproses.");
    } catch {
      setGalat("Gagal terhubung ke server.");
    } finally {
      setProses(false);
    }
    return null;
  }

  async function periksa(body: BodyInit, json: boolean, dariKetik: boolean) {
    setPratinjau(null);
    setPindahkan(false);
    const j = await kirim<Pratinjau>(body, json);
    if (!j) return;
    setAsalKetik(dariKetik);
    setPratinjau(j);
  }

  async function periksaBerkas(f: File | undefined) {
    if (!f) return;
    const fd = new FormData();
    fd.append("file", f);
    await periksa(fd, false, false);
    if (berkasRef.current) berkasRef.current.value = "";
  }

  async function simpan() {
    if (!pratinjau) return;
    const dilihat = Object.fromEntries(pratinjau.baris.map((b) => [b.id_sub_sls, b.pemilik_id]));
    const j = await kirim<{ disimpan: number; dilewati: number; terkunci: number }>(JSON.stringify({ entri: pratinjau.entri, simpan: true, pindahkan, dilihat }), true);
    if (!j) return;
    setPratinjau(null);
    if (asalKetik) setTeks("");
    toast(`${j.disimpan} SLS disimpan`, {
      daftar: [...new Set(pratinjau.baris.filter((b) => b.ket === "BARU" || (pindahkan && b.ket === "PINDAH")).map((b) => props.namaPetugas.get(b.tugas_id) ?? "-"))]
        .map((n) => `Untuk ${n}`)
        .concat(j.dilewati ? [`${j.dilewati} milik petugas lain tidak dipindahkan`] : [])
        .concat(j.terkunci ? [`${j.terkunci} sudah ada sampel, tidak dipindahkan`] : []),
    });
    await props.onSimpan();
  }

  const hitung = (k: KetBagi) => pratinjau?.baris.filter((b) => b.ket === k).length ?? 0;
  const adaGalat = Boolean(pratinjau && (pratinjau.galat_berkas.length || pratinjau.baris.some((b) => ketGalat(b.ket))));
  const akanDisimpan = hitung("BARU") + (pindahkan ? hitung("PINDAH") : 0);
  // Bermasalah di atas agar langsung terlihat.
  const urut = pratinjau ? [...pratinjau.baris].sort((a, b) => Number(ketGalat(b.ket)) - Number(ketGalat(a.ket)) || Number(b.ket === "TERKUNCI") - Number(a.ket === "TERKUNCI") || Number(b.ket === "PINDAH") - Number(a.ket === "PINDAH")) : [];
  const jumlahKetik = pecahSls(teks).length;

  return (
    <div className="mt-2 space-y-2">
      <textarea
        aria-label="Daftar ID SLS"
        rows={4}
        value={teks}
        onChange={(e) => {
          setTeks(e.target.value);
          if (asalKetik) setPratinjau(null);
        }}
        placeholder={"Ketik atau tempel ID SLS 16 digit, satu per baris atau dipisah koma\n3309010001000400\n3309010001000500"}
        className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 font-mono text-sm text-gray-900 focus:border-blue-500 focus:outline-none"
      />
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          className={TOMBOL}
          disabled={proses || !props.tugasId || !jumlahKetik}
          onClick={() => void periksa(JSON.stringify({ entri: [{ tugas_id: props.tugasId, teks }] }), true, true)}
        >
          Periksa {jumlahKetik || ""} ID
        </button>
        {!props.tugasId && jumlahKetik > 0 && <span className="text-xs text-amber-800">Pilih Pencacah dulu.</span>}
      </div>

      <div className="flex flex-wrap items-center gap-2 border-t border-gray-100 pt-2 text-sm">
        <span className="text-gray-700">Banyak petugas sekaligus:</span>
        <a href={url} className="rounded-lg border border-slate-300 px-3 py-1.5 text-slate-700 hover:bg-slate-50">
          Unduh template
        </a>
        <button type="button" disabled={proses} onClick={() => berkasRef.current?.click()} className="rounded-lg border border-slate-300 px-3 py-1.5 text-slate-700 hover:bg-slate-50 disabled:opacity-50">
          Unggah template
        </button>
        <input ref={berkasRef} type="file" accept=".xlsx" className="hidden" onChange={(e) => void periksaBerkas(e.target.files?.[0])} />
      </div>

      {proses && <p className="text-xs text-gray-500">Memproses…</p>}

      {pratinjau && (
        <div className="space-y-2 rounded-lg border border-blue-200 bg-blue-50 p-2">
          <p className="text-xs font-medium text-gray-800">
            Pratinjau (belum disimpan):{" "}
            {(Object.keys(LABEL_KET_BAGI) as KetBagi[])
              .filter((k) => hitung(k))
              .map((k) => `${hitung(k)} ${LABEL_KET_BAGI[k].toLowerCase()}`)
              .join(", ") || "tidak ada ID"}
          </p>
          {pratinjau.galat_berkas.map((g) => (
            <p key={g} className="text-xs text-red-700">
              {g}
            </p>
          ))}
          <ul className="max-h-60 divide-y divide-gray-100 overflow-y-auto rounded-lg border border-gray-200 bg-white text-xs">
            {urut.slice(0, TAMPIL).map((b) => (
              <li key={`${b.id_sub_sls}|${b.tugas_id}`} className="flex flex-wrap items-center justify-between gap-1 px-3 py-1.5">
                <span className="min-w-0">
                  <span className="block font-medium text-gray-900">{[b.nama_sls, b.nama_desa, b.nama_kec].filter(Boolean).join(", ") || b.id_sub_sls}</span>
                  <span className="block text-gray-500">
                    {b.id_sub_sls} → {props.namaPetugas.get(b.tugas_id) ?? ""}
                  </span>
                </span>
                <span className={`rounded px-1.5 py-0.5 font-medium ${ketGalat(b.ket) ? "bg-red-100 text-red-700" : b.ket === "PINDAH" || b.ket === "TERKUNCI" ? "bg-amber-100 text-amber-800" : "bg-gray-100 text-gray-700"}`}>
                  {LABEL_KET_BAGI[b.ket]}
                  {(b.ket === "PINDAH" || b.ket === "TERKUNCI") && b.pemilik_lama ? `: ${b.pemilik_lama}` : ""}
                </span>
              </li>
            ))}
          </ul>
          {urut.length > TAMPIL && <p className="text-xs text-gray-500">{urut.length - TAMPIL} baris lain tidak ditampilkan.</p>}
          {hitung("PINDAH") > 0 && (
            <label className="flex items-center gap-2 text-xs text-gray-800">
              <input type="checkbox" checked={pindahkan} onChange={(e) => setPindahkan(e.target.checked)} />
              Pindahkan {hitung("PINDAH")} SLS yang dipegang orang lain
            </label>
          )}
          {adaGalat && <p className="text-xs text-red-700">Perbaiki yang bermasalah, lalu periksa ulang. Belum ada yang disimpan.</p>}
          <div className="flex gap-2">
            <button type="button" className={TOMBOL} disabled={proses || adaGalat || !akanDisimpan} onClick={() => void simpan()}>
              Simpan {akanDisimpan || ""} SLS
            </button>
            <button type="button" onClick={() => setPratinjau(null)} className="rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-sm text-gray-700">
              Batal
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
