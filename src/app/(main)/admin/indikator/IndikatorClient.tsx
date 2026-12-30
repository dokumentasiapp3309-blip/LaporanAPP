"use client";

import { Sibuk, Skeleton, toast } from "@/components/umpan-balik";
import { useCallback, useEffect, useState } from "react";
import { Dialog, JudulHalaman, KeadaanGagal, KeadaanKosong, Status } from "@/components/ui";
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

const INPUT = "min-h-11 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500 sm:min-h-9";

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
    <main className="mx-auto max-w-[90rem] space-y-4 p-4 sm:p-6">
      <JudulHalaman
        judul="Indikator Nilai"
        keterangan={<>Pertanyaan penilaian &amp; supervisi bersifat global. Skala bintang {SKALA_MIN}–{SKALA_MAX}, bobot sama.</>}
        aksi={
          <button
            type="button"
            onClick={() => {
              setGalatForm("");
              setForm({ ...FORM_KOSONG, target_peran: fPeran || "PETUGAS", kategori: fKategori || "PENILAIAN" });
            }}
            className="ui-btn ui-btn-utama"
          >
            <IkonTambah /> Tambah indikator
          </button>
        }
      />

      <div className="flex flex-wrap items-center gap-2">
        <button type="button" aria-label="Filter" title="Filter" aria-expanded={bukaFilter} onClick={() => setBukaFilter(!bukaFilter)} className="ui-btn ui-btn-sekunder relative min-w-11 !px-2.5 sm:min-w-9">
          <IkonFilter />
          {(fPeran || fKategori || fAktif) && <span className="absolute right-1 top-1 h-2 w-2 rounded-full bg-blue-600" />}
        </button>
        <div className={`order-last w-full flex-wrap gap-2 ${bukaFilter ? "flex" : "hidden"}`}>
          <select value={fPeran} onChange={(e) => setFPeran(e.target.value)} className={INPUT} aria-label="Filter target peran">
            <option value="">Semua peran</option>
            {TARGET_PERAN.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
          <select value={fKategori} onChange={(e) => setFKategori(e.target.value)} className={INPUT} aria-label="Filter kategori">
            <option value="">Semua kategori</option>
            {KATEGORI_NILAI.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
          <select value={fAktif} onChange={(e) => setFAktif(e.target.value)} className={INPUT} aria-label="Filter status">
            <option value="">Semua status</option>
            <option value="true">Aktif</option>
            <option value="false">Nonaktif</option>
          </select>
        </div>
      </div>

      {galat && <KeadaanGagal pesan={galat} onCobaLagi={() => void muat()} />}

      <div className="rounded-xl border border-slate-200 bg-white shadow-sm">
        <table className="ui-daftar min-w-full text-sm">
          <thead className="bg-slate-50 text-left text-xs font-semibold text-slate-600">
            <tr>
              <th className="px-4 py-3">Peran yang dinilai</th>
              <th className="px-4 py-3">Kategori</th>
              <th className="px-4 py-3">Urutan</th>
              <th className="px-4 py-3">Pertanyaan</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3"><span className="sr-only">Aksi</span></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {memuat && (
              <tr>
                <td colSpan={6} className="px-4 py-6 text-center text-slate-500">
                  <Skeleton />
                </td>
              </tr>
            )}
            {!memuat && items.length === 0 && (
              <tr>
                <td colSpan={6} className="p-4">
                  <KeadaanKosong>Belum ada indikator.</KeadaanKosong>
                </td>
              </tr>
            )}
            {items.map((i) => (
              <tr key={i.indikator_id} {...klikBaris(() => bukaUbah(i))} className={i.is_aktif ? "" : "bg-slate-50 text-slate-500"}>
                <td data-label="Peran" className="px-4 py-3">{i.target_peran}</td>
                <td data-label="Kategori" className="px-4 py-3">{i.kategori}</td>
                <td data-label="Urutan" className="px-4 py-3">{i.urutan ?? "-"}</td>
                <td className="max-w-md px-4 py-3">
                  <button type="button" onClick={() => bukaUbah(i)} className="text-left font-medium">
                    {i.pertanyaan}
                  </button>
                </td>
                <td className="px-4 py-3">
                  {i.is_aktif ? "Aktif" : <Status jenis="netral">Nonaktif</Status>}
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
        <Dialog
          judul={form.indikator_id ? "Ubah indikator" : "Tambah indikator"}
          maks="max-w-xl"
          onTutup={() => {
            if (!menyimpan) setForm(null);
          }}
          aksi={
            <>
              <button type="button" onClick={() => setForm(null)} disabled={menyimpan} className="ui-btn ui-btn-sekunder">
                Batal
              </button>
              <button type="button" onClick={simpan} disabled={menyimpan} className="ui-btn ui-btn-utama">
                {menyimpan ? <Sibuk>Menyimpan...</Sibuk> : "Simpan"}
              </button>
            </>
          }
        >
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1 block text-sm font-medium text-slate-700">Peran yang dinilai</span>
                <select value={form.target_peran} onChange={(e) => setForm({ ...form, target_peran: e.target.value })} className={`${INPUT} w-full`}>
                  {TARGET_PERAN.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="mb-1 block text-sm font-medium text-slate-700">Kategori</span>
                <select value={form.kategori} onChange={(e) => setForm({ ...form, kategori: e.target.value })} className={`${INPUT} w-full`}>
                  {KATEGORI_NILAI.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <label className="block">
              <span className="mb-1 block text-sm font-medium text-slate-700">Pertanyaan</span>
              <textarea value={form.pertanyaan} onChange={(e) => setForm({ ...form, pertanyaan: e.target.value })} rows={3} maxLength={300} className={`${INPUT} w-full`} placeholder="mis. Ketepatan waktu penyelesaian pencacahan" />
              <span className="mt-1 block text-xs text-slate-500">{form.pertanyaan.length}/300. Dinilai dengan bintang {SKALA_MIN}–{SKALA_MAX}.</span>
            </label>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1 block text-sm font-medium text-slate-700">Urutan (opsional)</span>
                <input value={form.urutan} onChange={(e) => setForm({ ...form, urutan: e.target.value })} inputMode="numeric" placeholder="otomatis" className={`${INPUT} w-full`} />
              </label>
              <label className="flex items-end gap-2 pb-2 text-sm text-slate-700">
                <input type="checkbox" checked={form.is_aktif} onChange={(e) => setForm({ ...form, is_aktif: e.target.checked })} />
                Aktif
              </label>
            </div>

            {galatForm && <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{galatForm}</div>}
          </div>
        </Dialog>
      )}
    </main>
  );
}
