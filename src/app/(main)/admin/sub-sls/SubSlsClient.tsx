"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import MenuAksi from "@/components/MenuAksi";
import { konfirmasi, Sibuk, Skeleton, toast } from "@/components/umpan-balik";
import { IkonBerkas, IkonCari, IkonFilter } from "@/components/ikon";
import { labelWilayah, urutKode } from "@/lib/wilayah";

interface SlsRow {
  id_sub_sls: string;
  nama_sls: string | null;
  is_aktif: boolean;
  nama_kec: string;
  nama_desa: string;
}

interface KecOpsi {
  kec_id: string;
  kode_kec: string;
  nama_kec: string;
}

interface ImportError {
  baris: number;
  kolom: string | null;
  pesan: string;
}

interface ImportResult {
  ok: boolean;
  error?: string;
  totalBaris?: number;
  kecamatanBaru?: number;
  desaBaru?: number;
  subSlsBaru?: number;
  diperbarui?: number;
  dilewati?: number;
  kecamatanDiaktifkan?: string[];
  jumlahError?: number;
  errors?: ImportError[];
}

const PAGE_SIZE = 25;

async function callApi<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  let data: unknown = null;
  try {
    data = await res.json();
  } catch {
    /* bukan JSON */
  }
  if (!res.ok) {
    throw new Error((data as { error?: string } | null)?.error ?? `Permintaan gagal (${res.status}).`);
  }
  return data as T;
}

export default function SubSlsClient() {
  const [items, setItems] = useState<SlsRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [kecOpsi, setKecOpsi] = useState<KecOpsi[]>([]);

  const [qInput, setQInput] = useState("");
  const [q, setQ] = useState("");
  const [kecId, setKecId] = useState("");
  const [aktif, setAktif] = useState("true");

  const setPesan = (p: { tipe: "ok" | "err"; teks: string } | null) => {
    if (p) toast(p.teks, { gagal: p.tipe === "err" });
  };

  const [file, setFile] = useState<File | null>(null);
  const [perbarui, setPerbarui] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importHasil, setImportHasil] = useState<ImportResult | null>(null);
  const [fileKey, setFileKey] = useState(0);

  const [bukaImpor, setBukaImpor] = useState(false);
  const [bukaFilter, setBukaFilter] = useState(false);
  const [prosesId, setProsesId] = useState<string | null>(null);

  const totalHalaman = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const urutan = useRef(0); // hanya jawaban permintaan terakhir yang dipakai
  const muat = useCallback(async () => {
    const ke = ++urutan.current;
    setLoading(true);
    try {
      const sp = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
      if (q) sp.set("q", q);
      if (kecId) sp.set("kec_id", kecId);
      if (aktif) sp.set("aktif", aktif);
      const d = await callApi<{ items: SlsRow[]; total: number; kecamatan: KecOpsi[] }>(`/api/admin/sub-sls?${sp.toString()}`);
      if (ke !== urutan.current) return;
      setItems(d.items);
      setTotal(d.total);
      setKecOpsi(d.kecamatan);
    } catch (e) {
      if (ke === urutan.current) setPesan({ tipe: "err", teks: (e as Error).message });
    } finally {
      if (ke === urutan.current) setLoading(false);
    }
  }, [page, q, kecId, aktif]);

  useEffect(() => {
    void muat();
  }, [muat]);

  function cari(e: React.FormEvent) {
    e.preventDefault();
    setPage(1);
    setQ(qInput.trim());
  }

  async function ubahAktif(r: SlsRow) {
    const aksi = r.is_aktif ? "menonaktifkan" : "mengaktifkan kembali";
    if (!(await konfirmasi({ judul: r.is_aktif ? "Nonaktifkan Sub SLS?" : "Aktifkan Sub SLS?", pesan: `Yakin ${aksi} Sub SLS ${r.id_sub_sls}?`, bahaya: r.is_aktif }))) return;
    setPesan(null);
    setProsesId(r.id_sub_sls);
    try {
      await callApi(`/api/admin/sub-sls`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id_sub_sls: r.id_sub_sls, is_aktif: !r.is_aktif }),
      });
      setPesan({ tipe: "ok", teks: `Sub SLS ${r.id_sub_sls} ${r.is_aktif ? "dinonaktifkan" : "diaktifkan kembali"}.` });
      await muat();
    } catch (err) {
      setPesan({ tipe: "err", teks: (err as Error).message });
    } finally {
      setProsesId(null);
    }
  }

  async function importExcel(e: React.FormEvent) {
    e.preventDefault();
    if (!file) return;
    setImporting(true);
    setImportHasil(null);
    setPesan(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("perbarui", perbarui ? "true" : "false");
      const res = await fetch("/api/admin/sub-sls/import", { method: "POST", body: fd });
      let data: ImportResult;
      try {
        data = (await res.json()) as ImportResult;
      } catch {
        data = { ok: false, error: `Permintaan gagal (${res.status}).` };
      }
      if (!res.ok) data.ok = false;
      setImportHasil(data);
      if (data.ok) {
        setFile(null);
        setFileKey((k) => k + 1);
        if (page === 1) await muat();
        else setPage(1); // efek memuat halaman 1
      }
    } catch (err) {
      setImportHasil({ ok: false, error: (err as Error).message });
    } finally {
      setImporting(false);
    }
  }

  return (
    <main className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-semibold">Master Sub SLS</h1>
        <button type="button" aria-expanded={bukaImpor} onClick={() => setBukaImpor(!bukaImpor)} className="inline-flex min-h-11 items-center gap-2 rounded border border-gray-300 bg-white px-3 text-sm hover:bg-gray-50 sm:min-h-9">
          <IkonBerkas /> Impor
        </button>
      </header>


      <section hidden={!bukaImpor} className="space-y-3 rounded-lg border border-gray-200 bg-white p-4 shadow-sm">
        <h2 className="font-medium">Import Excel</h2>
        <p className="text-sm text-gray-600">
          Unduh template, isi di sheet <b>Data</b>, lalu unggah. Kode provinsi dan kabupaten harus sama dengan pengaturan
          instansi. Bila ada kesalahan, tidak ada data yang disimpan.
        </p>
        <form onSubmit={importExcel} className="flex flex-wrap items-center gap-3">
          <a href="/api/admin/sub-sls/template" className="rounded border border-gray-300 px-3 py-2 text-sm hover:bg-gray-50">
            Unduh Template
          </a>
          <input key={fileKey} type="file" accept=".xlsx" onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="text-sm" />
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={perbarui} onChange={(e) => setPerbarui(e.target.checked)} />
            Perbarui data yang sudah ada (nama SLS, nama kecamatan/desa, aktifkan kembali)
          </label>
          <button
            type="submit"
            disabled={!file || importing}
            className="rounded bg-green-600 px-4 py-2 text-sm font-medium text-white hover:bg-green-700 disabled:opacity-50"
          >
            {importing ? <Sibuk>Mengimpor...</Sibuk> : "Import"}
          </button>
        </form>

        {importHasil && importHasil.ok && (
          <div className="rounded border border-green-200 bg-green-50 p-3 text-sm text-green-800">
            Import selesai dari {importHasil.totalBaris} baris: {importHasil.subSlsBaru} Sub SLS baru, {importHasil.diperbarui} diperbarui,{" "}
            {importHasil.dilewati} dilewati (sudah ada); {importHasil.kecamatanBaru} kecamatan baru, {importHasil.desaBaru} desa baru.
            {importHasil.kecamatanDiaktifkan?.length ? ` Kecamatan yang diaktifkan kembali: ${importHasil.kecamatanDiaktifkan.join(", ")}.` : ""}
          </div>
        )}
        {importHasil && !importHasil.ok && (
          <div className="rounded border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            <p className="font-medium">{importHasil.error}</p>
            {importHasil.errors && importHasil.errors.length > 0 && (
              <>
                <p className="mt-1">
                  {importHasil.jumlahError} kesalahan
                  {importHasil.jumlahError! > importHasil.errors.length ? ` (menampilkan ${importHasil.errors.length} pertama)` : ""}:
                </p>
                <ul className="mt-1 max-h-60 list-disc space-y-0.5 overflow-auto pl-5">
                  {importHasil.errors.map((er, i) => (
                    <li key={i}>
                      {er.baris > 0 ? `Baris ${er.baris}` : "File"}
                      {er.kolom ? ` · ${er.kolom}` : ""}: {er.pesan}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        )}
      </section>

      <section className="space-y-3">
        <form onSubmit={cari} className="flex flex-wrap items-center gap-2">
          <input
            className="min-h-11 min-w-0 flex-1 rounded border border-gray-300 px-3 text-sm sm:min-h-9 sm:max-w-xs"
            placeholder="Cari ID, nama SLS, atau desa..."
            value={qInput}
            onChange={(e) => setQInput(e.target.value)}
          />
          <button type="submit" aria-label="Cari" title="Cari" className="relative inline-flex min-h-11 min-w-11 items-center justify-center rounded border border-gray-300 bg-white hover:bg-gray-50 sm:min-h-9 sm:min-w-9">
            <IkonCari />
          </button>
          <button type="button" aria-label="Filter" title="Filter" aria-expanded={bukaFilter} onClick={() => setBukaFilter(!bukaFilter)} className="relative inline-flex min-h-11 min-w-11 items-center justify-center rounded border border-gray-300 bg-white hover:bg-gray-50 sm:min-h-9 sm:min-w-9">
            <IkonFilter />
            {(kecId !== "" || aktif !== "true") && <span className="absolute right-1 top-1 h-2 w-2 rounded-full bg-blue-600" />}
          </button>
          {bukaFilter && (
            <div className="order-last flex w-full flex-wrap gap-2">
          <select
            className="min-h-11 rounded border border-gray-300 px-2 sm:min-h-9 text-sm"
            value={kecId}
            onChange={(e) => {
              setPage(1);
              setKecId(e.target.value);
            }}
          >
            <option value="">Semua kecamatan</option>
            {urutKode(kecOpsi, (k) => k.kode_kec).map((k) => (
              <option key={k.kec_id} value={k.kec_id}>
                {labelWilayah(k.kode_kec, k.nama_kec)}
              </option>
            ))}
          </select>
          <select
            className="min-h-11 rounded border border-gray-300 px-2 sm:min-h-9 text-sm"
            value={aktif}
            onChange={(e) => {
              setPage(1);
              setAktif(e.target.value);
            }}
          >
            <option value="true">Aktif</option>
            <option value="false">Nonaktif</option>
            <option value="">Aktif &amp; nonaktif</option>
          </select>
            </div>
          )}
          <span className="ml-auto text-sm text-gray-600">{total} Sub SLS</span>
        </form>

        <div className="rounded-lg border border-gray-200 bg-white">
          <table className="ui-daftar min-w-full text-left text-sm">
            <thead className="bg-gray-50 text-xs uppercase text-gray-600">
              <tr>
                <th className="px-3 py-2">ID Sub SLS</th>
                <th className="px-3 py-2">Kecamatan</th>
                <th className="px-3 py-2">Desa</th>
                <th className="px-3 py-2">Nama SLS</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2"><span className="sr-only">Aksi</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {loading && items.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-3 py-6 text-center text-gray-500">
                    <Skeleton />
                  </td>
                </tr>
              )}
              {!loading && items.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-3 py-6 text-center text-gray-500">
                    Tidak ada data.
                  </td>
                </tr>
              )}
              {items.map((r) => (
                <tr key={r.id_sub_sls} className={r.is_aktif ? "" : "bg-gray-50 text-gray-500"}>
                  <td className="px-3 py-2 font-mono text-xs">{r.id_sub_sls}</td>
                  <td data-label="Kecamatan" className="px-3 py-2">{r.nama_kec}</td>
                  <td data-label="Desa" className="px-3 py-2">{r.nama_desa}</td>
                  <td data-label="SLS" className="px-3 py-2">{r.nama_sls ?? "-"}</td>
                  <td className="px-3 py-2">{r.is_aktif ? "Aktif" : "Nonaktif"}</td>
                  <td data-aksi className="px-3 py-2 text-right">
                    <MenuAksi
                      label={`Lainnya untuk ${r.id_sub_sls}`}
                      sibuk={prosesId === r.id_sub_sls}
                      aksi={[{ teks: r.is_aktif ? "Nonaktifkan" : "Aktifkan", nada: r.is_aktif ? "bahaya" : "baik", jalan: () => void ubahAktif(r) }]}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="flex items-center justify-between text-sm">
          <button disabled={page <= 1 || loading} onClick={() => setPage((p) => p - 1)} className="rounded border border-gray-300 px-3 py-1.5 disabled:opacity-40">
            ‹ Sebelumnya
          </button>
          <span>
            Halaman {page} dari {totalHalaman}
          </span>
          <button disabled={page >= totalHalaman || loading} onClick={() => setPage((p) => p + 1)} className="rounded border border-gray-300 px-3 py-1.5 disabled:opacity-40">
            Berikutnya ›
          </button>
        </div>
      </section>
    </main>
  );
}
