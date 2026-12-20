"use client";

import { useCallback, useEffect, useState } from "react";

/** P2.4 — Tab "Anggaran" (CRUD + import Excel) dan "Tarif Transport" (per kecamatan asal). */

interface Anggaran {
  anggaran_id: string;
  program: string;
  kegiatan_anggaran: string;
  output: string;
  komponen: string;
  akun: string;
  label_ringkas: string;
  is_aktif: boolean;
}
interface Kecamatan {
  kec_id: string;
  kode_kec: string;
  nama_kec: string;
}
interface TarifItem {
  tarif_id: string;
  kec_tujuan_id: string;
  nama_tujuan: string;
  tarif_rp: number;
  berlaku_mulai: string | null;
  is_aktif: boolean;
}
interface TarifData {
  kecamatan: Kecamatan[];
  default_kec_asal_id: string | null;
  /** P6.1d: default menunjuk kecamatan aktif (opsional agar tahan terhadap respons lama). */
  default_valid?: boolean;
  /** P6.1d: jumlah tarif aktif dari kecamatan default. */
  default_jumlah_tarif?: number;
  kec_asal_id: string | null;
  items: TarifItem[];
}
interface ErrBaris {
  baris: number;
  kolom: string | null;
  pesan: string;
}

const FIELDS: { key: keyof Omit<Anggaran, "anggaran_id" | "is_aktif">; label: string }[] = [
  { key: "label_ringkas", label: "Label ringkas" },
  { key: "program", label: "Program" },
  { key: "kegiatan_anggaran", label: "Kegiatan (anggaran)" },
  { key: "output", label: "Output" },
  { key: "komponen", label: "Komponen" },
  { key: "akun", label: "Akun / mata anggaran" },
];

const rp = (n: number) => new Intl.NumberFormat("id-ID").format(n);

async function panggil<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const data = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!res.ok || !data) throw new Error(data?.error ?? "Permintaan gagal.");
  return data;
}

const btn =
  "rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-50 disabled:opacity-50";
const btnPrimary =
  "rounded-lg bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50";
const input = "w-full rounded-lg border border-gray-300 px-3 py-1.5 text-sm focus:border-blue-500 focus:outline-none";

export default function AnggaranClient() {
  const [tab, setTab] = useState<"anggaran" | "tarif">("anggaran");
  return (
    <div>
      <div className="mb-4 flex gap-1 border-b border-gray-200">
        {(
          [
            ["anggaran", "Anggaran"],
            ["tarif", "Tarif Transport"],
          ] as const
        ).map(([k, l]) => (
          <button
            key={k}
            onClick={() => setTab(k)}
            className={`-mb-px border-b-2 px-4 py-2 text-sm ${
              tab === k ? "border-blue-600 font-medium text-blue-700" : "border-transparent text-gray-500 hover:text-gray-700"
            }`}
          >
            {l}
          </button>
        ))}
      </div>
      {tab === "anggaran" ? <PanelAnggaran /> : <PanelTarif />}
    </div>
  );
}

/* ------------------------------ ANGGARAN ------------------------------ */

function PanelAnggaran() {
  const [items, setItems] = useState<Anggaran[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [q, setQ] = useState("");
  const [qInput, setQInput] = useState("");
  const [aktif, setAktif] = useState("true");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [form, setForm] = useState<{ id: string | null; v: Record<string, string> } | null>(null);
  const [formErr, setFormErr] = useState("");
  const [saving, setSaving] = useState(false);

  const [berkas, setBerkas] = useState<File | null>(null);
  const [perbarui, setPerbarui] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importErr, setImportErr] = useState<ErrBaris[]>([]);
  const [importMsg, setImportMsg] = useState("");

  const pageSize = 20;
  const maxPage = Math.max(1, Math.ceil(total / pageSize));

  const muat = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const p = new URLSearchParams({ page: String(page), pageSize: String(pageSize), q });
      if (aktif !== "semua") p.set("aktif", aktif);
      const d = await panggil<{ items: Anggaran[]; total: number }>(`/api/admin/anggaran?${p}`);
      setItems(d.items);
      setTotal(d.total);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [page, q, aktif]);

  useEffect(() => {
    muat();
  }, [muat]);

  function buka(a?: Anggaran) {
    setFormErr("");
    setForm({
      id: a?.anggaran_id ?? null,
      v: Object.fromEntries(FIELDS.map((f) => [f.key, a ? String(a[f.key]) : ""])),
    });
  }

  async function simpan() {
    if (!form) return;
    setSaving(true);
    setFormErr("");
    try {
      await panggil(`/api/admin/anggaran`, {
        method: form.id ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form.id ? { anggaran_id: form.id, ...form.v } : form.v),
      });
      setForm(null);
      setInfo(form.id ? "Anggaran diperbarui." : "Anggaran ditambahkan.");
      await muat();
    } catch (e) {
      setFormErr((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function ubahAktif(a: Anggaran) {
    setInfo("");
    setError("");
    try {
      await panggil(`/api/admin/anggaran`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ anggaran_id: a.anggaran_id, is_aktif: !a.is_aktif }),
      });
      await muat();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function unggah() {
    if (!berkas) return;
    setImporting(true);
    setImportErr([]);
    setImportMsg("");
    try {
      const fd = new FormData();
      fd.append("file", berkas);
      fd.append("perbarui", String(perbarui));
      const res = await fetch("/api/admin/anggaran/import", { method: "POST", body: fd });
      const d = await res.json().catch(() => null);
      if (!res.ok || !d?.ok) {
        setImportMsg(d?.error ?? "Import gagal.");
        setImportErr(d?.errors ?? []);
        return;
      }
      setImportMsg(
        `Selesai: ${d.totalBaris} baris dibaca, ${d.dibuat} baru, ${d.diperbarui} diperbarui, ${d.dilewati} dilewati.`
      );
      setBerkas(null);
      await muat();
    } catch {
      setImportMsg("Import gagal.");
    } finally {
      setImporting(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-gray-200 bg-white p-4 shadow-sm">
        <h2 className="text-sm font-semibold text-gray-900">Import dari Excel</h2>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <a href="/api/admin/anggaran/template" className={btn}>
            Unduh template
          </a>
          <input
            type="file"
            accept=".xlsx"
            onChange={(e) => setBerkas(e.target.files?.[0] ?? null)}
            className="text-sm"
          />
          <label className="flex items-center gap-2 text-sm text-gray-700">
            <input type="checkbox" checked={perbarui} onChange={(e) => setPerbarui(e.target.checked)} />
            Perbarui label bila kombinasi sudah ada
          </label>
          <button onClick={unggah} disabled={!berkas || importing} className={btnPrimary}>
            {importing ? "Mengunggah..." : "Unggah"}
          </button>
        </div>
        {importMsg && <p className="mt-3 text-sm text-gray-700">{importMsg}</p>}
        {importErr.length > 0 && (
          <ul className="mt-2 max-h-48 list-disc overflow-y-auto pl-5 text-xs text-red-700">
            {importErr.map((e, i) => (
              <li key={i}>
                {e.baris > 0 ? `Baris ${e.baris}` : "File"}
                {e.kolom ? ` (${e.kolom})` : ""}: {e.pesan}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="rounded-lg border border-gray-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center gap-3 border-b border-gray-200 p-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setPage(1);
              setQ(qInput);
            }}
            className="flex gap-2"
          >
            <input
              value={qInput}
              onChange={(e) => setQInput(e.target.value)}
              placeholder="Cari label, program, akun..."
              className={`${input} w-64`}
            />
            <button className={btn}>Cari</button>
          </form>
          <select
            value={aktif}
            onChange={(e) => {
              setPage(1);
              setAktif(e.target.value);
            }}
            className="rounded-lg border border-gray-300 px-3 py-1.5 text-sm"
          >
            <option value="true">Aktif</option>
            <option value="false">Nonaktif</option>
            <option value="semua">Semua</option>
          </select>
          <button onClick={() => buka()} className={`${btnPrimary} ml-auto`}>
            + Tambah anggaran
          </button>
        </div>

        {info && <p className="px-4 pt-3 text-sm text-green-700">{info}</p>}
        {error && <p className="px-4 pt-3 text-sm text-red-700">{error}</p>}

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-gray-50 text-xs uppercase text-gray-500">
              <tr>
                <th className="px-4 py-2">Label</th>
                <th className="px-4 py-2">Program</th>
                <th className="px-4 py-2">Kegiatan</th>
                <th className="px-4 py-2">Output</th>
                <th className="px-4 py-2">Komponen</th>
                <th className="px-4 py-2">Akun</th>
                <th className="px-4 py-2">Status</th>
                <th className="px-4 py-2" />
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {loading ? (
                <tr>
                  <td colSpan={8} className="px-4 py-6 text-center text-gray-500">
                    Memuat...
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-6 text-center text-gray-500">
                    Belum ada data.
                  </td>
                </tr>
              ) : (
                items.map((a) => (
                  <tr key={a.anggaran_id} className={a.is_aktif ? "" : "text-gray-400"}>
                    <td className="px-4 py-2 font-medium">{a.label_ringkas}</td>
                    <td className="px-4 py-2">{a.program}</td>
                    <td className="px-4 py-2">{a.kegiatan_anggaran}</td>
                    <td className="px-4 py-2">{a.output}</td>
                    <td className="px-4 py-2">{a.komponen}</td>
                    <td className="px-4 py-2">{a.akun}</td>
                    <td className="px-4 py-2">{a.is_aktif ? "Aktif" : "Nonaktif"}</td>
                    <td className="space-x-2 whitespace-nowrap px-4 py-2 text-right">
                      <button onClick={() => buka(a)} className="text-blue-600 hover:underline">
                        Ubah
                      </button>
                      <button onClick={() => ubahAktif(a)} className="text-gray-600 hover:underline">
                        {a.is_aktif ? "Nonaktifkan" : "Aktifkan"}
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="flex items-center justify-between border-t border-gray-200 p-3 text-sm text-gray-600">
          <span>{total} data</span>
          <div className="flex items-center gap-2">
            <button className={btn} disabled={page <= 1} onClick={() => setPage(page - 1)}>
              Sebelumnya
            </button>
            <span>
              {page} / {maxPage}
            </span>
            <button className={btn} disabled={page >= maxPage} onClick={() => setPage(page + 1)}>
              Berikutnya
            </button>
          </div>
        </div>
      </div>

      {form && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-lg bg-white p-5 shadow-xl">
            <h3 className="text-base font-semibold text-gray-900">{form.id ? "Ubah anggaran" : "Tambah anggaran"}</h3>
            <div className="mt-4 space-y-3">
              {FIELDS.map((f) => (
                <label key={f.key} className="block text-sm text-gray-700">
                  {f.label}
                  <input
                    className={`${input} mt-1`}
                    value={form.v[f.key] ?? ""}
                    onChange={(e) => setForm({ ...form, v: { ...form.v, [f.key]: e.target.value } })}
                  />
                </label>
              ))}
            </div>
            {formErr && <p className="mt-3 text-sm text-red-700">{formErr}</p>}
            <div className="mt-5 flex justify-end gap-2">
              <button className={btn} onClick={() => setForm(null)} disabled={saving}>
                Batal
              </button>
              <button className={btnPrimary} onClick={simpan} disabled={saving}>
                {saving ? "Menyimpan..." : "Simpan"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ------------------------------- TARIF -------------------------------- */

function PanelTarif() {
  const [data, setData] = useState<TarifData | null>(null);
  const [asal, setAsal] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [edit, setEdit] = useState<Record<string, string>>({});
  const [nominal, setNominal] = useState("100000");
  const [bekerja, setBekerja] = useState(false);

  const muat = useCallback(async (kec?: string) => {
    setLoading(true);
    setError("");
    try {
      const d = await panggil<TarifData>(`/api/admin/tarif${kec ? `?kec_asal_id=${kec}` : ""}`);
      setData(d);
      setAsal(d.kec_asal_id ?? "");
      setEdit({});
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    muat();
  }, [muat]);

  async function kirim(method: "POST" | "PUT", body: Record<string, unknown>, sukses: (d: Record<string, number>) => string) {
    setBekerja(true);
    setInfo("");
    setError("");
    try {
      const d = await panggil<Record<string, number>>("/api/admin/tarif", {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      setInfo(sukses(d));
      await muat(asal);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBekerja(false);
    }
  }

  const nominalAngka = Number(nominal);
  const nominalOk = nominal.trim() !== "" && Number.isFinite(nominalAngka) && nominalAngka >= 0;

  if (loading && !data) return <p className="text-sm text-gray-500">Memuat...</p>;

  return (
    <div className="space-y-4">
      {data && !data.default_kec_asal_id && (
        <div role="alert" className="rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800">
          <p className="font-semibold">Kecamatan asal default instansi belum diatur.</p>
          <p className="mt-1">
            Selama belum diatur, petugas harus memilih sendiri kecamatan asal saat membuat laporan perjalanan dinas, dan laporan yang
            tidak memilihnya akan ditolak. Pilih kecamatan asal di bawah, lalu klik &quot;Jadikan default&quot;.
          </p>
        </div>
      )}
      {data && data.default_kec_asal_id && data.default_valid === false && (
        <div role="alert" className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Kecamatan asal default saat ini tidak ditemukan atau sudah nonaktif. Pilih kecamatan asal yang benar lalu klik &quot;Jadikan default&quot;.
        </div>
      )}
      {data && data.default_kec_asal_id && data.default_valid !== false && data.default_jumlah_tarif === 0 && (
        <div role="alert" className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Kecamatan asal default belum punya tarif aktif, sehingga laporan perjalanan dinas akan ditolak (tarif tidak ada). Pilih kecamatan
          default di bawah lalu klik &quot;Buat tarif ke semua kecamatan&quot;.
        </div>
      )}
      <div className="rounded-lg border border-gray-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-end gap-4">
          <label className="text-sm text-gray-700">
            Kecamatan asal
            <select
              value={asal}
              onChange={(e) => muat(e.target.value)}
              className="mt-1 block rounded-lg border border-gray-300 px-3 py-1.5 text-sm"
            >
              {data?.kecamatan.map((k) => (
                <option key={k.kec_id} value={k.kec_id}>
                  {k.nama_kec}
                  {k.kec_id === data.default_kec_asal_id ? " (default)" : ""}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm text-gray-700">
            Nominal (Rp)
            <input
              type="number"
              min={0}
              value={nominal}
              onChange={(e) => setNominal(e.target.value)}
              className={`${input} mt-1 w-40`}
            />
          </label>
          {asal && data && asal === data.default_kec_asal_id ? (
            <span className="pb-2 text-sm font-medium text-green-700">✓ Kecamatan asal default</span>
          ) : (
            <button
              className={btn}
              disabled={!asal || bekerja}
              onClick={() => {
                const nama = data?.kecamatan.find((k) => k.kec_id === asal)?.nama_kec ?? "kecamatan ini";
                if (!confirm(`Jadikan ${nama} sebagai kecamatan asal default instansi? Laporan perjalanan dinas baru yang tidak memilih kecamatan asal akan memakai tarif dari sini.`)) return;
                kirim("PUT", { aksi: "SET_DEFAULT_ASAL", kec_asal_id: asal }, () => `${nama} dijadikan kecamatan asal default.`);
              }}
            >
              Jadikan default
            </button>
          )}
          <button
            className={btnPrimary}
            disabled={!asal || !nominalOk || bekerja}
            onClick={() =>
              kirim("POST", { kec_asal_id: asal, tarif_rp: nominalAngka }, (d) =>
                `${d.dibuat} tarif dibuat, ${d.dilewati} sudah ada (dilewati).`
              )
            }
          >
            Buat tarif ke semua kecamatan
          </button>
          <button
            className={btn}
            disabled={!asal || !nominalOk || bekerja || !data?.items.length}
            onClick={() => {
              if (!confirm(`Ubah SEMUA tarif aktif dari kecamatan ini menjadi Rp ${rp(nominalAngka)}?`)) return;
              kirim("PUT", { kec_asal_id: asal, tarif_rp: nominalAngka }, (d) => `${d.diubah} tarif diubah.`);
            }}
          >
            Ubah semua tarif aktif
          </button>
        </div>
        <p className="mt-3 text-xs text-gray-500">
          Tarif flat awal Rp 100.000. Tombol &quot;Buat tarif&quot; hanya menambah pasangan yang belum ada; tarif lama tidak ditimpa.
        </p>
      </div>

      {info && <p className="text-sm text-green-700">{info}</p>}
      {error && <p className="text-sm text-red-700">{error}</p>}

      <div className="overflow-x-auto rounded-lg border border-gray-200 bg-white shadow-sm">
        <table className="w-full text-left text-sm">
          <thead className="bg-gray-50 text-xs uppercase text-gray-500">
            <tr>
              <th className="px-4 py-2">Kecamatan tujuan</th>
              <th className="px-4 py-2">Tarif (Rp)</th>
              <th className="px-4 py-2">Berlaku mulai</th>
              <th className="px-4 py-2">Status</th>
              <th className="px-4 py-2" />
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {!data?.items.length ? (
              <tr>
                <td colSpan={5} className="px-4 py-6 text-center text-gray-500">
                  Belum ada tarif untuk kecamatan asal ini. Gunakan tombol &quot;Buat tarif ke semua kecamatan&quot;.
                </td>
              </tr>
            ) : (
              data.items.map((t) => {
                const nilai = edit[t.tarif_id];
                const berubah = nilai !== undefined && nilai !== String(t.tarif_rp);
                return (
                  <tr key={t.tarif_id} className={t.is_aktif ? "" : "text-gray-400"}>
                    <td className="px-4 py-2 font-medium">{t.nama_tujuan}</td>
                    <td className="px-4 py-2">
                      <input
                        type="number"
                        min={0}
                        value={nilai ?? String(t.tarif_rp)}
                        onChange={(e) => setEdit({ ...edit, [t.tarif_id]: e.target.value })}
                        className={`${input} w-36`}
                      />
                    </td>
                    <td className="px-4 py-2">{t.berlaku_mulai ?? "-"}</td>
                    <td className="px-4 py-2">{t.is_aktif ? "Aktif" : "Nonaktif"}</td>
                    <td className="space-x-2 whitespace-nowrap px-4 py-2 text-right">
                      {berubah && (
                        <button
                          disabled={bekerja}
                          className="text-blue-600 hover:underline"
                          onClick={() =>
                            kirim("PUT", { tarif_id: t.tarif_id, tarif_rp: Number(nilai) }, () => "Tarif disimpan.")
                          }
                        >
                          Simpan
                        </button>
                      )}
                      <button
                        disabled={bekerja}
                        className="text-gray-600 hover:underline"
                        onClick={() =>
                          kirim("PUT", { tarif_id: t.tarif_id, is_aktif: !t.is_aktif }, () =>
                            t.is_aktif ? "Tarif dinonaktifkan." : "Tarif diaktifkan."
                          )
                        }
                      >
                        {t.is_aktif ? "Nonaktifkan" : "Aktifkan"}
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
