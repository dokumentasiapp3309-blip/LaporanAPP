"use client";

import { useCallback, useEffect, useState } from "react";
import { NAMA_STATUS_SAMPEL, bisaBatalGanti, bisaDiganti, periksaUbahStatus } from "@/lib/sampel-status";
import { periksaBerhasilButuhFoto } from "@/lib/sampel-foto";
import SampelFotoPanel from "./SampelFotoPanel";
import AntreanPengalihanPanel from "./AntreanPengalihanPanel";
import { hapusPenandaHabis, labelTitipan, punyaPenandaHabis } from "@/lib/sampel-alih";

/**
 * P5.1 — Panel "Sampel Saya" di tab Tahap 3 (hanya Lapangan).
 * Petugas memperbarui status sampel (Berhasil / Non-respon / Belum) dan mengganti UTAMA dengan CADANGAN.
 * Pengelola melihat & dapat mengubah semua sampel; Pengawas hanya melihat binaannya.
 * `onUbah` dipanggil setelah perubahan agar progres dimuat ulang. Render null bila tidak berhak (403/404/409).
 * P5.2: bila kegiatan wajib_foto_sampel, ada tombol "Foto" per sampel (panel unggah `SampelFotoPanel`) dan Berhasil baru bisa disimpan setelah >= 1 foto.
 * P5.4c: mode GLOBAL_KAB: antrean "Perlu pengalihan" (`AntreanPengalihanPanel`, pengelola/Pengawas), label "Titipan dari ...", slot dialihkan; penanda `[CADANGAN HABIS]` disembunyikan dari catatan.
 */

interface Item {
  sampel_id: string;
  jenis_sampel: string;
  status_sampel: string;
  menggantikan_sampel_id: string | null;
  nama_responden: string;
  alamat: string | null;
  keterangan: string | null;
  nks: string | null;
  no_urut_ruta: string | null;
  nama_kec: string;
  nama_desa: string;
  alasan_non_respon: string | null;
  catatan_petugas: string | null;
  petugas_nama: string;
  bisa_ubah: boolean;
  diganti_oleh: string | null;
  pengganti_untuk: string | null;
  /** P5.4b: nama petugas asal (cadangan titipan) / nama pemilik pengganti (utama yang slotnya dialihkan). */
  titipan_dari?: string | null;
  dialihkan_ke?: string | null;
  /** P5.2: hanya terisi bila kegiatan wajib_foto_sampel. */
  jumlah_foto: number;
}
interface DataDaftar {
  kegiatan: { wajib_foto_sampel: boolean };
  peran: { pengelola: boolean; petugas: boolean; pengawas: boolean; viewer?: boolean; supervisi?: boolean };
  arsip: boolean;
  ringkasan: { total: number; utama: number; ditangani: number; persen_ditangani: number; per_status: Record<string, number> };
  items: Item[];
  total: number;
  page: number;
  pageSize: number;
}
interface Cadangan {
  sampel_id: string;
  nama_responden: string;
  alamat: string | null;
  nks: string | null;
  no_urut_ruta: string | null;
  nama_kec: string;
  nama_desa: string;
  sama_desa: boolean;
  sama_kec: boolean;
}
type JenisForm = "BERHASIL" | "NON_RESPON" | "GANTI" | "FOTO";
interface Form {
  id: string;
  jenis: JenisForm;
  alasan: string;
  catatan: string;
  cadId: string;
  cadangan: Cadangan[] | null;
  muatCad: boolean;
  galat: string | null;
}

const CARD = "rounded-xl border border-gray-200 bg-white p-4 sm:p-5 shadow-sm";
const INPUT =
  "rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-sm text-gray-900 placeholder:text-gray-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20";

const WARNA_STATUS: Record<string, string> = {
  BELUM: "bg-slate-100 text-slate-700",
  BERHASIL: "bg-emerald-100 text-emerald-800",
  NON_RESPON: "bg-amber-100 text-amber-800",
  DIGANTI: "bg-purple-100 text-purple-800",
  TIDAK_DIGUNAKAN: "bg-slate-100 text-slate-500",
};

export default function SampelTugasPanel({ kegiatanId, onUbah }: { kegiatanId: string; onUbah?: () => void }) {
  const base = `/api/kegiatan/${kegiatanId}/sampel`;
  const [data, setData] = useState<DataDaftar | null>(null);
  const [sembunyi, setSembunyi] = useState(false);
  const [muat, setMuat] = useState(true);
  const [pesanGalat, setPesanGalat] = useState<string | null>(null);
  const [pesanOk, setPesanOk] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const [jenis, setJenis] = useState("");
  const [qInput, setQInput] = useState("");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [form, setForm] = useState<Form | null>(null);
  const [kirim, setKirim] = useState(false);
  const [jmlFoto, setJmlFoto] = useState<Record<string, number>>({});
  const [versi, setVersi] = useState(0);

  const muatData = useCallback(async () => {
    setMuat(true);
    try {
      const p = new URLSearchParams({ lihat: "tugas", page: String(page) });
      if (status) p.set("status", status);
      if (jenis) p.set("jenis", jenis);
      if (q) p.set("q", q);
      const res = await fetch(`${base}?${p.toString()}`, { cache: "no-store" });
      if (res.status === 403 || res.status === 404 || res.status === 409) {
        setSembunyi(true);
        return;
      }
      const j = await res.json().catch(() => null);
      if (!res.ok) {
        setPesanGalat(j?.error ?? "Gagal memuat daftar sampel.");
        return;
      }
      setData(j as DataDaftar);
      setPesanGalat(null);
    } catch {
      setPesanGalat("Gagal memuat daftar sampel.");
    } finally {
      setMuat(false);
    }
  }, [base, page, status, jenis, q]);

  useEffect(() => {
    void muatData();
  }, [muatData]);

  async function patch(body: Record<string, unknown>): Promise<string | null> {
    try {
      const res = await fetch(base, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const j = await res.json().catch(() => null);
      if (!res.ok || !j?.ok) return j?.error ?? "Perubahan gagal disimpan.";
      return null;
    } catch {
      return "Perubahan gagal. Periksa koneksi lalu coba lagi.";
    }
  }

  async function selesai(pesan: string) {
    setForm(null);
    setPesanGalat(null);
    setPesanOk(pesan);
    setVersi((v) => v + 1);
    await muatData();
    onUbah?.();
  }

  async function aksiLangsung(i: Item, target: "BELUM") {
    if (!window.confirm(`Kembalikan "${i.nama_responden}" ke status Belum?`)) return;
    setKirim(true);
    setPesanOk(null);
    const err = await patch({ aksi: "STATUS", sampel_id: i.sampel_id, status: target });
    setKirim(false);
    if (err) setPesanGalat(err);
    else await selesai("Status dikembalikan ke Belum.");
  }

  async function batalGanti(i: Item) {
    if (!window.confirm(`Batalkan penggantian "${i.nama_responden}"? Sampel cadangan dikembalikan ke daftar cadangan.`)) return;
    setKirim(true);
    setPesanOk(null);
    const err = await patch({ aksi: "BATAL_GANTI", utama_id: i.sampel_id });
    setKirim(false);
    if (err) setPesanGalat(err);
    else await selesai("Penggantian dibatalkan.");
  }

  function bukaForm(i: Item, jenisForm: JenisForm) {
    setPesanOk(null);
    setPesanGalat(null);
    setForm({
      id: i.sampel_id,
      jenis: jenisForm,
      alasan: jenisForm === "NON_RESPON" ? i.alasan_non_respon ?? "" : "",
      catatan: hapusPenandaHabis(i.catatan_petugas) ?? "",
      cadId: "",
      cadangan: null,
      muatCad: jenisForm === "GANTI",
      galat: null,
    });
    if (jenisForm === "GANTI") void muatCadangan(i.sampel_id);
  }

  async function muatCadangan(utamaId: string) {
    try {
      const res = await fetch(`${base}?lihat=cadangan&utama=${utamaId}`, { cache: "no-store" });
      const j = await res.json().catch(() => null);
      setForm((f) =>
        f && f.id === utamaId
          ? { ...f, muatCad: false, cadangan: res.ok ? (j?.items as Cadangan[]) ?? [] : [], galat: res.ok ? null : j?.error ?? "Gagal memuat cadangan." }
          : f,
      );
    } catch {
      setForm((f) => (f && f.id === utamaId ? { ...f, muatCad: false, cadangan: [], galat: "Gagal memuat cadangan." } : f));
    }
  }

  async function simpanForm() {
    if (!form) return;
    const f = form;
    if (f.jenis === "FOTO") return;
    let body: Record<string, unknown>;
    if (f.jenis === "GANTI") {
      if (!f.cadId) return setForm({ ...f, galat: "Pilih sampel cadangan pengganti." });
      if (!f.alasan.trim()) return setForm({ ...f, galat: "Alasan penggantian wajib diisi." });
      body = { aksi: "GANTI", utama_id: f.id, cadangan_id: f.cadId, alasan: f.alasan };
    } else {
      if (f.jenis === "NON_RESPON" && !f.alasan.trim()) return setForm({ ...f, galat: "Alasan non-respon wajib diisi." });
      if (f.jenis === "BERHASIL") {
        const salahFoto = periksaBerhasilButuhFoto(!!data?.kegiatan.wajib_foto_sampel, jmlFoto[f.id] ?? data?.items.find((x) => x.sampel_id === f.id)?.jumlah_foto ?? 0);
        if (salahFoto) return setForm({ ...f, galat: salahFoto });
      }
      body = { aksi: "STATUS", sampel_id: f.id, status: f.jenis, alasan_non_respon: f.alasan, catatan_petugas: f.catatan };
    }
    setKirim(true);
    setForm({ ...f, galat: null });
    const err = await patch(body);
    setKirim(false);
    if (err) setForm((x) => (x ? { ...x, galat: err } : x));
    else await selesai(f.jenis === "GANTI" ? "Sampel berhasil diganti dengan cadangan." : "Status sampel disimpan.");
  }

  if (sembunyi) return null;
  const r = data?.ringkasan;
  const totalHalaman = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  const lihatPetugas = !!data && (data.peran.pengelola || data.peran.pengawas);
  const hanyaLihat = !!data && !data.peran.pengelola && !data.peran.petugas;

  return (
    <section className={CARD}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-gray-900">{data?.peran.pengelola ? "Sampel Lapangan" : "Sampel Saya"}</h2>
        {(hanyaLihat || data?.arsip) && (
          <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
            {data?.arsip ? "Diarsipkan · Hanya-lihat" : "Hanya-lihat"}
          </span>
        )}
      </div>
      <p className="mt-1 text-xs leading-relaxed text-gray-500">
        {hanyaLihat
          ? data?.peran.pengawas
            ? "Daftar sampel petugas binaan Anda (hanya-lihat)."
            : "Daftar sampel kegiatan (hanya-lihat)."
          : "Perbarui hasil pendataan tiap sampel. Bila sampel utama tidak dapat didata, ganti dengan sampel cadangan."}
      </p>

      {data && (data.peran.pengelola || data.peran.pengawas) && (
        <div className="mt-3">
          <AntreanPengalihanPanel
            kegiatanId={kegiatanId}
            versi={versi}
            hanyaLihat={data.peran.viewer === true}
            onUbah={() => {
              void muatData();
              onUbah?.();
            }}
          />
        </div>
      )}

      {r && (
        <div className="mt-3 rounded-lg border border-gray-200 bg-gray-50/70 p-3">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-medium text-gray-700">
              Sampel utama ditangani {r.ditangani} / {r.utama}
            </span>
            <span className={`font-semibold ${r.persen_ditangani === 100 ? "text-emerald-700" : "text-gray-900"}`}>{r.persen_ditangani}%</span>
          </div>
          <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-gray-200/80">
            <div
              className={`h-full rounded-full transition-all duration-300 ${r.persen_ditangani === 100 ? "bg-emerald-500" : "bg-blue-600"}`}
              style={{ width: `${r.persen_ditangani}%` }}
            />
          </div>
          <div className="mt-2.5 flex flex-wrap gap-1.5 text-xs">
            {Object.entries(r.per_status).map(([s, n]) => (
              <span key={s} className={`rounded-full px-2 py-0.5 font-medium ${WARNA_STATUS[s] ?? "bg-slate-100 text-slate-700"}`}>
                {NAMA_STATUS_SAMPEL[s] ?? s}: {n}
              </span>
            ))}
          </div>
        </div>
      )}

      {data?.kegiatan.wajib_foto_sampel && (
        <p className="mt-3 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-800">
          Kegiatan ini mewajibkan foto sampel: unggah minimal 1 foto sebelum menandai sampel Berhasil.
        </p>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <select
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            setPage(1);
          }}
          className={INPUT}
          aria-label="Filter status"
        >
          <option value="">Semua status</option>
          {Object.entries(NAMA_STATUS_SAMPEL).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        <select
          value={jenis}
          onChange={(e) => {
            setJenis(e.target.value);
            setPage(1);
          }}
          className={INPUT}
          aria-label="Filter jenis"
        >
          <option value="">Utama &amp; cadangan</option>
          <option value="UTAMA">Utama</option>
          <option value="CADANGAN">Cadangan</option>
        </select>
        <input
          value={qInput}
          onChange={(e) => setQInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              setQ(qInput.trim());
              setPage(1);
            }
          }}
          placeholder="Cari nama / alamat / NKS"
          className={`${INPUT} min-w-[10rem] flex-1`}
        />
        <button
          type="button"
          onClick={() => {
            setQ(qInput.trim());
            setPage(1);
          }}
          className="rounded-lg border border-gray-300 bg-white px-3.5 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-50"
        >
          Cari
        </button>
      </div>

      {muat && !data && <div className="mt-3 h-24 animate-pulse rounded-lg border border-gray-200 bg-gray-50" />}
      {pesanGalat && <p className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{pesanGalat}</p>}
      {pesanOk && <p className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">{pesanOk}</p>}

      {data && data.items.length === 0 && !muat && (
        <p className="mt-3 rounded-lg border border-dashed border-gray-300 bg-gray-50 p-6 text-center text-sm text-gray-500">
          Tidak ada sampel yang cocok.
        </p>
      )}

      <ul className="mt-3 space-y-2.5">
        {data?.items.map((i) => {
          const bisaStatus = i.bisa_ubah && periksaUbahStatus(i) === null;
          const aktif = form?.id === i.sampel_id ? form : null;
          const wajibFoto = !!data?.kegiatan.wajib_foto_sampel;
          const nFoto = jmlFoto[i.sampel_id] ?? i.jumlah_foto ?? 0;
          return (
            <li key={i.sampel_id} className="rounded-lg border border-gray-200 bg-gray-50/40 p-3.5">
              <div className="flex flex-wrap items-start justify-between gap-2.5">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-sm font-semibold text-gray-900">{i.nama_responden}</span>
                    <span
                      className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${
                        i.jenis_sampel === "UTAMA" ? "bg-blue-100 text-blue-800" : "bg-slate-200 text-slate-700"
                      }`}
                    >
                      {i.jenis_sampel === "UTAMA" ? "Utama" : "Cadangan"}
                    </span>
                    <span className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${WARNA_STATUS[i.status_sampel] ?? "bg-slate-100 text-slate-700"}`}>
                      {NAMA_STATUS_SAMPEL[i.status_sampel] ?? i.status_sampel}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-gray-500">
                    {[i.alamat, i.nama_desa, i.nama_kec].filter(Boolean).join(", ") || "-"}
                    {i.nks ? ` · NKS ${i.nks}` : ""}
                    {i.no_urut_ruta ? ` · Ruta ${i.no_urut_ruta}` : ""}
                  </p>
                  {lihatPetugas && <p className="mt-0.5 text-xs text-gray-500">Petugas: {i.petugas_nama || "belum dikaitkan"}</p>}
                  {i.diganti_oleh && <p className="mt-0.5 text-xs text-purple-700">Diganti oleh cadangan: {i.diganti_oleh}</p>}
                  {i.pengganti_untuk && <p className="mt-0.5 text-xs text-purple-700">Pengganti untuk: {i.pengganti_untuk}</p>}
                  {i.alasan_non_respon && <p className="mt-0.5 text-xs text-amber-700">Alasan: {i.alasan_non_respon}</p>}
                  {i.titipan_dari && <p className="mt-0.5 text-xs font-medium text-indigo-700">{labelTitipan(i.titipan_dari)}</p>}
                  {i.dialihkan_ke && <p className="mt-0.5 text-xs text-purple-700">Slot dialihkan ke cadangan milik: {i.dialihkan_ke}</p>}
                  {punyaPenandaHabis(i.catatan_petugas) && <p className="mt-0.5 text-xs font-medium text-red-700">Petugas menandai cadangannya habis.</p>}
                  {hapusPenandaHabis(i.catatan_petugas) && <p className="mt-0.5 text-xs text-gray-600">Catatan: {hapusPenandaHabis(i.catatan_petugas)}</p>}
                  {i.keterangan && <p className="mt-0.5 text-xs text-gray-400">{i.keterangan}</p>}
                  {wajibFoto && !aktif && (nFoto > 0 || (i.bisa_ubah && !hanyaLihat && bisaStatus)) && (
                    <button type="button" onClick={() => bukaForm(i, "FOTO")} className="mt-1.5 text-xs font-medium text-blue-700 hover:underline">
                      {nFoto > 0 ? `Foto (${nFoto})` : "Tambah foto"}
                    </button>
                  )}
                  {i.jenis_sampel === "CADANGAN" && !i.menggantikan_sampel_id && i.status_sampel === "BELUM" && (
                    <p className="mt-0.5 text-xs text-gray-400">Cadangan belum dipakai.</p>
                  )}
                </div>

                {i.bisa_ubah && !hanyaLihat && !aktif && (
                  <div className="flex flex-wrap gap-1.5">
                    {bisaStatus && (
                      <>
                        {i.status_sampel !== "NON_RESPON" && (
                          <button
                            type="button"
                            disabled={kirim}
                            onClick={() => bukaForm(i, "BERHASIL")}
                            className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50"
                          >
                            {i.status_sampel === "BERHASIL" ? "Ubah catatan" : "Berhasil"}
                          </button>
                        )}
                        {i.status_sampel !== "BERHASIL" && (
                          <button
                            type="button"
                            disabled={kirim}
                            onClick={() => bukaForm(i, "NON_RESPON")}
                            className="rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-medium text-white shadow-sm hover:bg-amber-600 disabled:opacity-50"
                          >
                            {i.status_sampel === "NON_RESPON" ? "Ubah alasan" : "Non-respon"}
                          </button>
                        )}
                        {i.status_sampel !== "BELUM" && (
                          <button
                            type="button"
                            disabled={kirim}
                            onClick={() => void aksiLangsung(i, "BELUM")}
                            className="rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
                          >
                            Reset
                          </button>
                        )}
                      </>
                    )}
                    {bisaDiganti(i) && (
                      <button
                        type="button"
                        disabled={kirim}
                        onClick={() => bukaForm(i, "GANTI")}
                        className="rounded-lg border border-purple-300 bg-white px-2.5 py-1.5 text-xs font-medium text-purple-700 hover:bg-purple-50 disabled:opacity-50"
                      >
                        Ganti cadangan
                      </button>
                    )}
                    {bisaBatalGanti(i) && (
                      <button
                        type="button"
                        disabled={kirim}
                        onClick={() => void batalGanti(i)}
                        className="rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
                      >
                        Batalkan ganti
                      </button>
                    )}
                  </div>
                )}
              </div>

              {aktif && (
                <div className="mt-3 space-y-2.5 rounded-lg border border-gray-200 bg-white p-3">
                  {aktif.jenis === "GANTI" && (
                    <div>
                      <p className="mb-1.5 text-xs font-medium text-gray-700">Pilih sampel cadangan pengganti</p>
                      {aktif.muatCad && <p className="text-xs text-gray-500">Memuat cadangan…</p>}
                      {aktif.cadangan && aktif.cadangan.length === 0 && <p className="text-xs text-gray-500">Tidak ada sampel cadangan yang tersedia.</p>}
                      <div className="max-h-48 space-y-1.5 overflow-y-auto">
                        {aktif.cadangan?.map((c) => (
                          <label
                            key={c.sampel_id}
                            className={`flex cursor-pointer items-start gap-2 rounded-lg border p-2.5 text-xs transition-colors ${
                              aktif.cadId === c.sampel_id ? "border-purple-400 bg-purple-50/40" : "border-gray-200 hover:bg-gray-50"
                            }`}
                          >
                            <input
                              type="radio"
                              name={`cad-${i.sampel_id}`}
                              checked={aktif.cadId === c.sampel_id}
                              onChange={() => setForm({ ...aktif, cadId: c.sampel_id })}
                              className="mt-0.5"
                            />
                            <span>
                              <span className="font-medium text-gray-900">{c.nama_responden}</span>
                              {c.sama_desa ? (
                                <span className="ml-1 text-emerald-700">(satu desa)</span>
                              ) : c.sama_kec ? (
                                <span className="ml-1 text-blue-700">(satu kecamatan)</span>
                              ) : null}
                              <br />
                              <span className="text-gray-500">
                                {[c.alamat, c.nama_desa, c.nama_kec].filter(Boolean).join(", ") || "-"}
                                {c.nks ? ` · NKS ${c.nks}` : ""}
                              </span>
                            </span>
                          </label>
                        ))}
                      </div>
                    </div>
                  )}
                  {wajibFoto && (aktif.jenis === "BERHASIL" || aktif.jenis === "FOTO") && (
                    <SampelFotoPanel
                      kegiatanId={kegiatanId}
                      sampelId={i.sampel_id}
                      bisaUbah={i.bisa_ubah && !hanyaLihat}
                      onJumlah={(n) => setJmlFoto((p) => (p[i.sampel_id] === n ? p : { ...p, [i.sampel_id]: n }))}
                    />
                  )}
                  {(aktif.jenis === "NON_RESPON" || aktif.jenis === "GANTI") && (
                    <input
                      value={aktif.alasan}
                      onChange={(e) => setForm({ ...aktif, alasan: e.target.value })}
                      maxLength={300}
                      placeholder={aktif.jenis === "GANTI" ? "Alasan penggantian (wajib)" : "Alasan non-respon (wajib)"}
                      className={`${INPUT} w-full`}
                    />
                  )}
                  {(aktif.jenis === "BERHASIL" || aktif.jenis === "NON_RESPON") && (
                    <textarea
                      value={aktif.catatan}
                      onChange={(e) => setForm({ ...aktif, catatan: e.target.value })}
                      maxLength={500}
                      rows={2}
                      placeholder="Catatan petugas (opsional)"
                      className={`${INPUT} w-full`}
                    />
                  )}
                  {aktif.jenis === "BERHASIL" && wajibFoto && nFoto < 1 && (
                    <p className="rounded-md bg-amber-50 px-2.5 py-1.5 text-xs text-amber-800">
                      Unggah minimal 1 foto untuk dapat menyimpan status Berhasil.
                    </p>
                  )}
                  {aktif.galat && <p className="rounded-md border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs text-red-700">{aktif.galat}</p>}
                  <div className="flex flex-wrap gap-2 pt-0.5">
                    {aktif.jenis !== "FOTO" && (
                      <button
                        type="button"
                        disabled={kirim || (aktif.jenis === "BERHASIL" && wajibFoto && nFoto < 1)}
                        onClick={() => void simpanForm()}
                        className="rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white shadow-sm hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {kirim ? "Menyimpan…" : aktif.jenis === "GANTI" ? "Ganti sampel" : "Simpan"}
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={kirim}
                      onClick={() => setForm(null)}
                      className="rounded-lg border border-gray-300 bg-white px-3.5 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
                    >
                      {aktif.jenis === "FOTO" ? "Tutup" : "Batal"}
                    </button>
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>

      {data && data.total > data.pageSize && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-gray-600">
          <span>
            Halaman {data.page} / {totalHalaman} ({data.total.toLocaleString("id-ID")} sampel)
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={page <= 1 || muat}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="rounded-lg border border-gray-300 bg-white px-3 py-1.5 font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
            >
              Sebelumnya
            </button>
            <button
              type="button"
              disabled={page >= totalHalaman || muat}
              onClick={() => setPage((p) => p + 1)}
              className="rounded-lg border border-gray-300 bg-white px-3 py-1.5 font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
            >
              Berikutnya
            </button>
          </div>
        </div>
      )}
    </section>
  );
}