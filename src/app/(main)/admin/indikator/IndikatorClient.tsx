"use client";

import { Sibuk, Skeleton, toast } from "@/components/umpan-balik";
import { useCallback, useEffect, useState } from "react";
import MenuAksi, { klikBaris } from "@/components/MenuAksi";
import { IkonFilter, IkonTambah } from "@/components/ikon";
import { KATEGORI_NILAI, SKALA_MAX, SKALA_MIN, TARGET_PERAN } from "@/lib/validators";

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, init);
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((j as { error?: string })?.error ?? "Terjadi kesalahan.");
  return j as T;
}

function kirim(method: string, body: unknown): RequestInit {
  return { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) };
}

const INPUT = "w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500";
const BTN_UTAMA = "rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50";
const BTN_SEKUNDER = "rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-50 disabled:opacity-50";

interface Indikator {
  indikator_id: string;
  target_peran: string;
  kategori: string;
  pertanyaan: string;
  skala_min: number;
  skala_max: number;
  urutan: number | null;
  is_aktif: boolean;
}

interface FormIndikator {
  indikator_id?: string;
  target_peran: string;
  kategori: string;
  pertanyaan: string;
  urutan: string;
  is_aktif: boolean;
}

const FORM_KOSONG: FormIndikator = { target_peran: "PETUGAS", kategori: "PENILAIAN", pertanyaan: "", urutan: "", is_aktif: true };

export default function IndikatorClient() {
  const [items, setItems] = useState<Indikator[]>([]);
  const [memuat, setMemuat] = useState(true);
  const [galat, setGalat] = useState("");
  const [fPeran, setFPeran] = useState("");
  const [fKategori, setFKategori] = useState("");
  const [fAktif, setFAktif] = useState("");
  const [form, setForm] = useState<FormIndikator | null>(null);
  const [menyimpan, setMenyimpan] = useState(false);
  const [galatForm, setGalatForm] = useState("");
  const [bukaFilter, setBukaFilter] = useState(false);
  const [prosesId, setProsesId] = useState<string | null>(null);

  const muat = useCallback(async () => {
    setMemuat(true);
    setGalat("");
    try {
      const p = new URLSearchParams();
      if (fPeran) p.set("target_peran", fPeran);
      if (fKategori) p.set("kategori", fKategori);
      if (fAktif) p.set("aktif", fAktif);
      const r = await api<{ items: Indikator[] }>(`/api/admin/indikator?${p.toString()}`);
      setItems(r.items);
    } catch (e) {
      setGalat(e instanceof Error ? e.message : "Gagal memuat.");
    } finally {
      setMemuat(false);
    }
  }, [fPeran, fKategori, fAktif]);

  useEffect(() => {
    muat();
  }, [muat]);

  function bukaUbah(i: Indikator) {
    setGalatForm("");
    setForm({
      indikator_id: i.indikator_id,
      target_peran: i.target_peran,
      kategori: i.kategori,
      pertanyaan: i.pertanyaan,
      urutan: i.urutan === null ? "" : String(i.urutan),
      is_aktif: i.is_aktif,
    });
  }

  async function simpan() {
    if (!form) return;
    setMenyimpan(true);
    setGalatForm("");
    try {
      const isi = {
        target_peran: form.target_peran,
        kategori: form.kategori,
        pertanyaan: form.pertanyaan,
        urutan: form.urutan.trim() === "" ? null : form.urutan.trim(),
        is_aktif: form.is_aktif,
      };
      if (form.indikator_id) await api("/api/admin/indikator", kirim("PUT", { indikator_id: form.indikator_id, ...isi }));
      else await api("/api/admin/indikator", kirim("POST", isi));
      setForm(null);
      toast("Indikator tersimpan", { daftar: [form.pertanyaan] });
      await muat();
    } catch (e) {
      setGalatForm(e instanceof Error ? e.message : "Gagal menyimpan.");
    } finally {
      setMenyimpan(false);
    }
  }

  async function toggleAktif(i: Indikator) {
    setProsesId(i.indikator_id);
    setGalat("");
    try {
      await api("/api/admin/indikator", kirim("PUT", { indikator_id: i.indikator_id, is_aktif: !i.is_aktif }));
      toast(i.is_aktif ? "Indikator dinonaktifkan" : "Indikator diaktifkan", { daftar: [i.pertanyaan] });
      await muat();
    } catch (e) {
      toast(e instanceof Error ? e.message : "Gagal mengubah status.", { gagal: true });
    } finally {
      setProsesId(null);
    }
  }

  return (
    <main className="mx-auto max-w-6xl p-4 sm:p-6">
      <h1 className="text-xl font-semibold text-gray-900">Indikator Nilai</h1>
      <p className="mt-1 text-sm text-gray-500">
        Pertanyaan penilaian &amp; supervisi bersifat global. Skala bintang {SKALA_MIN}–{SKALA_MAX}, bobot sama.
      </p>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
        <button type="button" aria-label="Filter" title="Filter" aria-expanded={bukaFilter} onClick={() => setBukaFilter(!bukaFilter)} className="relative inline-flex min-h-11 min-w-11 items-center justify-center rounded border border-gray-300 bg-white hover:bg-gray-50 sm:min-h-9 sm:min-w-9">
          <IkonFilter />
          {(fPeran || fKategori || fAktif) && <span className="absolute right-1 top-1 h-2 w-2 rounded-full bg-blue-600" />}
        </button>
        <div className={`order-last w-full flex-wrap gap-2 ${bukaFilter ? "flex" : "hidden"}`}>
          <select value={fPeran} onChange={(e) => setFPeran(e.target.value)} className={`${INPUT} w-auto`} aria-label="Filter target peran">
            <option value="">Semua peran</option>
            {TARGET_PERAN.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
          <select value={fKategori} onChange={(e) => setFKategori(e.target.value)} className={`${INPUT} w-auto`} aria-label="Filter kategori">
            <option value="">Semua kategori</option>
            {KATEGORI_NILAI.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
          <select value={fAktif} onChange={(e) => setFAktif(e.target.value)} className={`${INPUT} w-auto`} aria-label="Filter status">
            <option value="">Semua status</option>
            <option value="true">Aktif</option>
            <option value="false">Nonaktif</option>
          </select>
        </div>
        <button
          onClick={() => {
            setGalatForm("");
            setForm({ ...FORM_KOSONG, target_peran: fPeran || "PETUGAS", kategori: fKategori || "PENILAIAN" });
          }}
          className={`${BTN_UTAMA} inline-flex min-h-11 items-center gap-2 sm:min-h-9`}
        >
          <IkonTambah /> Tambah indikator
        </button>
      </div>

      {galat && <div className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{galat}</div>}

      <div className="mt-4 rounded-lg border border-gray-200 bg-white shadow-sm">
        <table className="ui-daftar min-w-full text-sm">
          <thead className="bg-gray-50 text-left text-xs font-semibold text-gray-600">
            <tr>
              <th className="px-4 py-3">Peran yang dinilai</th>
              <th className="px-4 py-3">Kategori</th>
              <th className="px-4 py-3">Urutan</th>
              <th className="px-4 py-3">Pertanyaan</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3"><span className="sr-only">Aksi</span></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {memuat && (
              <tr>
                <td colSpan={6} className="px-4 py-6 text-center text-gray-500">
                  <Skeleton />
                </td>
              </tr>
            )}
            {!memuat && items.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-6 text-center text-gray-500">
                  Belum ada indikator.
                </td>
              </tr>
            )}
            {items.map((i) => (
              <tr key={i.indikator_id} {...klikBaris(() => bukaUbah(i))} className={i.is_aktif ? "" : "bg-gray-50 text-gray-500"}>
                <td data-label="Peran" className="px-4 py-3">{i.target_peran}</td>
                <td data-label="Kategori" className="px-4 py-3">{i.kategori}</td>
                <td data-label="Urutan" className="px-4 py-3">{i.urutan ?? "-"}</td>
                <td className="max-w-md px-4 py-3">
                  <button type="button" onClick={() => bukaUbah(i)} className="text-left font-medium">
                    {i.pertanyaan}
                  </button>
                </td>
                <td className="px-4 py-3">
                  <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium ${i.is_aktif ? "bg-green-100 text-green-700" : "bg-gray-100 text-gray-600"}`}>
                    {i.is_aktif ? "Aktif" : "Nonaktif"}
                  </span>
                </td>
                <td data-aksi className="px-4 py-3 text-right">
                  <MenuAksi
                    label={`Lainnya untuk ${i.pertanyaan}`}
                    sibuk={prosesId === i.indikator_id}
                    aksi={[{ teks: i.is_aktif ? "Nonaktifkan" : "Aktifkan", nada: i.is_aktif ? "bahaya" : "baik", jalan: () => void toggleAktif(i) }]}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {form && (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-4">
          <div className="my-8 w-full max-w-xl rounded-lg bg-white shadow-xl" role="dialog" aria-modal="true" aria-label="Form indikator">
            <div className="flex items-center justify-between border-b border-gray-200 px-5 py-3">
              <h2 className="text-base font-semibold text-gray-900">{form.indikator_id ? "Ubah indikator" : "Tambah indikator"}</h2>
              <button onClick={() => setForm(null)} aria-label="Tutup" className="rounded p-1 text-gray-500 hover:bg-gray-100">
                ✕
              </button>
            </div>
            <div className="space-y-4 p-5">
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block">
                  <span className="mb-1 block text-sm font-medium text-gray-700">Peran yang dinilai</span>
                  <select value={form.target_peran} onChange={(e) => setForm({ ...form, target_peran: e.target.value })} className={INPUT}>
                    {TARGET_PERAN.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="mb-1 block text-sm font-medium text-gray-700">Kategori</span>
                  <select value={form.kategori} onChange={(e) => setForm({ ...form, kategori: e.target.value })} className={INPUT}>
                    {KATEGORI_NILAI.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <label className="block">
                <span className="mb-1 block text-sm font-medium text-gray-700">Pertanyaan</span>
                <textarea value={form.pertanyaan} onChange={(e) => setForm({ ...form, pertanyaan: e.target.value })} rows={3} maxLength={300} className={INPUT} placeholder="mis. Ketepatan waktu penyelesaian pencacahan" />
                <span className="mt-1 block text-xs text-gray-500">{form.pertanyaan.length}/300. Dinilai dengan bintang {SKALA_MIN}–{SKALA_MAX}.</span>
              </label>
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block">
                  <span className="mb-1 block text-sm font-medium text-gray-700">Urutan (opsional)</span>
                  <input value={form.urutan} onChange={(e) => setForm({ ...form, urutan: e.target.value })} inputMode="numeric" placeholder="otomatis" className={INPUT} />
                </label>
                <label className="flex items-end gap-2 pb-2 text-sm text-gray-700">
                  <input type="checkbox" checked={form.is_aktif} onChange={(e) => setForm({ ...form, is_aktif: e.target.checked })} />
                  Aktif
                </label>
              </div>

              {galatForm && <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{galatForm}</div>}

              <div className="flex justify-end gap-2">
                <button onClick={() => setForm(null)} className={BTN_SEKUNDER}>
                  Batal
                </button>
                <button onClick={simpan} disabled={menyimpan} className={BTN_UTAMA}>
                  {menyimpan ? <Sibuk>Menyimpan...</Sibuk> : "Simpan"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
