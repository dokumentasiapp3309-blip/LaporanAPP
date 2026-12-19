"use client";

import { useCallback, useEffect, useState } from "react";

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

  const [pesan, setPesan] = useState<{ tipe: "ok" | "err"; teks: string } | null>(null);

  const [file, setFile] = useState<File | null>(null);
  const [perbarui, setPerbarui] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importHasil, setImportHasil] = useState<ImportResult | null>(null);
  const [fileKey, setFileKey] = useState(0);

  const totalHalaman = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const muat = useCallback(async () => {
    setLoading(true);
    try {
      const sp = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
      if (q) sp.set("q", q);
      if (kecId) sp.set("kec_id", kecId);
      if (aktif) sp.set("aktif", aktif);
      const d = await callApi<{ items: SlsRow[]; total: number; kecamatan: KecOpsi[] }>(`/api/admin/sub-sls?${sp.toString()}`);
      setItems(d.items);
      setTotal(d.total);
      setKecOpsi(d.kecamatan);
    } catch (e) {
      setPesan({ tipe: "err", teks: (e as Error).message });
    } finally {
      setLoading(false);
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
    if (!window.confirm(`Yakin ${aksi} Sub SLS ${r.id_sub_sls}?`)) return;
    setPesan(null);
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
        setPage(1);
        await muat();
      }
    } catch (err) {
      setImportHasil({ ok: false, error: (err as Error).message });
    } finally {
      setImporting(false);
    }
  }

  return (
    <main className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6">
      <header>
        <h1 className="text-xl font-semibold">Master Sub SLS</h1>
        <p className="text-sm text-gray-600">
          Wilayah 16 digit (Prov + Kab + Kec + Desa + SLS + Sub SLS). Kecamatan dan desa terbentuk otomatis dari import.
        </p>
      </header>

      {pesan && (
        <div
          role="status"
          className={`rounded-lg border p-3 text-sm ${
            pesan.tipe === "ok" ? "border-green-200 bg-green-50 text-green-800" : "border-red-200 bg-red-50 text-red-700"
          }`}
        >
          {pesan.teks}
        </div>
      )}

      <section className="space-y-3 rounded-lg border border-gray-200 bg-white p-4 shadow-sm">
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
            {importing ? "Mengimpor..." : "Import"}
          </button>
        </form>

        {importHasil && importHasil.ok && (
          <div className="rounded border border-green-200 bg-green-50 p-3 text-sm text-green-800">
            Import selesai dari {importHasil.totalBaris} baris: {importHasil.subSlsBaru} Sub SLS baru, {importHasil.diperbarui} diperbarui,{" "}
            {importHasil.dilewati} dilewati (sudah ada); {importHasil.kecamatanBaru} kecamatan baru, {importHasil.desaBaru} desa baru.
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
            className="w-64 rounded border border-gray-300 px-3 py-2 text-sm"
            placeholder="Cari 16 digit ID atau nama SLS..."
            value={qInput}
            onChange={(e) => setQInput(e.target.value)}
          />
          <select
            className="rounded border border-gray-300 px-2 py-2 text-sm"
            value={kecId}
            onChange={(e) => {
              setPage(1);
              setKecId(e.target.value);
            }}
          >
            <option value="">Semua kecamatan</option>
            {kecOpsi.map((k) => (
              <option key={k.kec_id} value={k.kec_id}>
                {k.kode_kec} - {k.nama_kec}
              </option>
            ))}
          </select>
          <select
            className="rounded border border-gray-300 px-2 py-2 text-sm"
            value={aktif}
            onChange={(e) => {
              setPage(1);
              setAktif(e.target.value);
            }}
          >
            <option value="true">Aktif</option>
            <option value="false">Nonaktif</option>
            <option value="">Semua</option>
          </select>
          <button type="submit" className="rounded border border-gray-300 px-3 py-2 text-sm hover:bg-gray-50">
            Cari
          </button>
          <span className="ml-auto text-sm text-gray-600">{total} Sub SLS</span>
        </form>

        <div className="overflow-x-auto rounded-lg border border-gray-200 bg-white">
          <table className="min-w-full text-left text-sm">
            <thead className="bg-gray-50 text-xs uppercase text-gray-600">
              <tr>
                <th className="px-3 py-2">ID Sub SLS</th>
                <th className="px-3 py-2">Kecamatan</th>
                <th className="px-3 py-2">Desa</th>
                <th className="px-3 py-2">Nama SLS</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {loading && items.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-3 py-6 text-center text-gray-500">
                    Memuat...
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
                  <td className="px-3 py-2">{r.nama_kec}</td>
                  <td className="px-3 py-2">{r.nama_desa}</td>
                  <td className="px-3 py-2">{r.nama_sls ?? "-"}</td>
                  <td className="px-3 py-2">{r.is_aktif ? "Aktif" : "Nonaktif"}</td>
                  <td className="px-3 py-2 text-right">
                    <button
                      onClick={() => ubahAktif(r)}
                      className={`rounded border px-3 py-1.5 text-xs font-medium ${
                        r.is_aktif ? "border-red-300 text-red-700 hover:bg-red-50" : "border-green-300 text-green-700 hover:bg-green-50"
                      }`}
                    >
                      {r.is_aktif ? "Nonaktifkan" : "Aktifkan"}
                    </button>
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
