"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { LABEL_STATUS_UPDATING, MAKS_SLS_SEKALI, STATUS_UPDATING, type StatusUpdating } from "@/lib/updating";
import { namaKembar } from "@/lib/domisili";
import BagiSlsMassal from "./BagiSlsMassal";
import PilihOrang from "./PilihOrang";

/**
 * 12.2/12.2b — Updating SLS. mode "bagi" (tab Alokasi): pengelola membagi, memindah, membatalkan.
 * mode "pantau" (tab Persiapan): status Belum/Sedang/Selesai, hanya-lihat. Panel menyembunyikan diri (render null) bila API menolak akses / updating tidak aktif.
 */

interface ItemSls {
  id_sub_sls: string;
  nama_sls: string;
  nama_desa: string;
  nama_kec: string;
  tugas_id: string | null;
  nama_petugas: string;
  status: StatusUpdating;
  status_at: string | null;
}
interface Data {
  arsip: boolean;
  pengelola: boolean;
  items: ItemSls[];
  petugas: { tugas_id: string; nama: string; status_pegawai: string; domisili: string }[];
}
interface Pilihan {
  id: string;
  nama: string;
}

const INPUT = "w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 disabled:bg-gray-50";
const WARNA: Record<StatusUpdating, string> = {
  BELUM: "bg-gray-100 text-gray-700",
  SEDANG: "bg-amber-100 text-amber-800",
  SELESAI: "bg-green-100 text-green-700",
};
const TANPA = "tanpa";

function waktu(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleString("id-ID", { timeZone: "Asia/Jakarta", dateStyle: "medium", timeStyle: "short" });
}

async function minta<T>(url: string, init?: RequestInit): Promise<{ ok: boolean; status: number; j: (T & { error?: string }) | null }> {
  try {
    const res = await fetch(url, { cache: "no-store", ...init });
    return { ok: res.ok, status: res.status, j: (await res.json().catch(() => null)) as (T & { error?: string }) | null };
  } catch {
    return { ok: false, status: 0, j: null };
  }
}

interface Props {
  kegiatanId: string;
  bisaUbah: boolean;
  mode: "bagi" | "pantau";
  /** Naik setelah penugasan berubah agar daftar Pencacah dimuat ulang. */
  versi?: number;
}

export default function UpdatingPanel({ kegiatanId, bisaUbah, mode, versi = 0 }: Props) {
  const url = `/api/kegiatan/${kegiatanId}/updating`;
  const [data, setData] = useState<Data | null>(null);
  const [sembunyi, setSembunyi] = useState(false);
  const [galat, setGalat] = useState("");
  const [pesan, setPesan] = useState("");
  const [proses, setProses] = useState(false);

  // Saringan & pilihan daftar monitoring
  const [fStatus, setFStatus] = useState<StatusUpdating | "">("");
  const [fPetugas, setFPetugas] = useState("");
  const [centang, setCentang] = useState<string[]>([]);
  const [tujuanPindah, setTujuanPindah] = useState("");

  // Form pembagian dari master
  const [tujuan, setTujuan] = useState("");
  const [kec, setKec] = useState<Pilihan[] | null>(null);
  const [desa, setDesa] = useState<Pilihan[]>([]);
  const [sls, setSls] = useState<Pilihan[]>([]);
  const [kecId, setKecId] = useState("");
  const [desaId, setDesaId] = useState("");
  const [baru, setBaru] = useState<string[]>([]);

  const muat = useCallback(async () => {
    const r = await minta<Data>(url);
    if ([403, 404, 409].includes(r.status)) return setSembunyi(true);
    if (!r.ok || !r.j) return setGalat(r.j?.error ?? "Gagal memuat updating SLS.");
    setData(r.j);
    setGalat("");
    const ada = new Set(r.j.items.map((x) => x.id_sub_sls));
    setCentang((c) => c.filter((x) => ada.has(x)));
  }, [url]);

  useEffect(() => {
    void muat();
  }, [muat, versi]);

  const bisaKelola = Boolean(mode === "bagi" && data?.pengelola && !data.arsip && bisaUbah);

  useEffect(() => {
    if (!bisaKelola) return;
    void minta<{ pilihan: Pilihan[] }>(`${url}?master=kec`).then((r) => {
      if (r.ok && r.j) setKec(r.j.pilihan);
      else setGalat(r.j?.error ?? "Gagal memuat daftar kecamatan.");
    });
  }, [bisaKelola, url]);

  useEffect(() => {
    setDesa([]);
    setDesaId("");
    if (!kecId) return;
    let batal = false;
    void minta<{ pilihan: Pilihan[] }>(`${url}?master=desa&kec_id=${encodeURIComponent(kecId)}`).then((r) => {
      if (batal) return;
      if (r.ok && r.j) setDesa(r.j.pilihan);
      else setGalat(r.j?.error ?? "Gagal memuat daftar desa.");
    });
    return () => {
      batal = true;
    };
  }, [kecId, url]);

  useEffect(() => {
    setSls([]);
    setBaru([]);
    if (!desaId) return;
    let batal = false;
    void minta<{ pilihan: Pilihan[] }>(`${url}?master=sls&desa_id=${encodeURIComponent(desaId)}`).then((r) => {
      if (batal) return;
      if (r.ok && r.j) setSls(r.j.pilihan);
      else setGalat(r.j?.error ?? "Gagal memuat daftar SLS.");
    });
    return () => {
      batal = true;
    };
  }, [desaId, url]);

  async function tulis(method: "POST" | "DELETE", body: unknown, sukses: (j: { dibagi?: number; dihapus?: number; dipertahankan?: number }) => string) {
    setProses(true);
    setGalat("");
    setPesan("");
    const r = await minta<{ dibagi?: number; dihapus?: number; dipertahankan?: number }>(url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (r.ok && r.j) {
      setPesan(sukses(r.j));
      setCentang([]);
      setBaru([]);
      await muat();
    } else setGalat(r.j?.error ?? "Gagal menyimpan.");
    setProses(false);
  }

  if (sembunyi || (mode === "bagi" && data && !bisaKelola)) return null;
  if (!data) {
    return galat ? (
      <p className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
        {galat}{" "}
        <button type="button" onClick={() => void muat()} className="font-semibold underline">
          Coba lagi
        </button>
      </p>
    ) : (
      <div className="h-24 animate-pulse rounded-xl border border-gray-200 bg-white shadow-sm" />
    );
  }

  const jumlah: Record<StatusUpdating, number> = { BELUM: 0, SEDANG: 0, SELESAI: 0 };
  for (const x of data.items) jumlah[x.status]++;
  const total = data.items.length;
  const pemilik = new Map(data.items.map((x) => [x.id_sub_sls, x.nama_petugas || "tanpa petugas"]));
  const petugasDipakai = new Map<string, string>();
  for (const x of data.items) petugasDipakai.set(x.tugas_id ?? TANPA, x.tugas_id ? x.nama_petugas : "Tanpa petugas");

  const tampil = data.items
    .filter((x) => (!fStatus || x.status === fStatus) && (!fPetugas || (x.tugas_id ?? TANPA) === fPetugas))
    .sort(
      (a, b) =>
        a.nama_petugas.localeCompare(b.nama_petugas, "id") ||
        a.nama_kec.localeCompare(b.nama_kec, "id") ||
        a.nama_desa.localeCompare(b.nama_desa, "id") ||
        a.id_sub_sls.localeCompare(b.id_sub_sls),
    );
  // Aksi massal hanya untuk baris yang sedang terlihat.
  const dipilih = tampil.filter((x) => centang.includes(x.id_sub_sls)).map((x) => x.id_sub_sls);
  const belumDibagi = sls.filter((x) => !pemilik.has(x.id)).map((x) => x.id);
  const balik = (daftar: string[], id: string) => (daftar.includes(id) ? daftar.filter((x) => x !== id) : [...daftar, id]);

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-base font-semibold text-slate-800">{mode === "bagi" ? "SLS untuk Updating" : "Updating SLS"}</h3>
        <button type="button" onClick={() => void muat()} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50">
          Muat ulang
        </button>
      </div>

      {mode === "pantau" && (
        <>
        <div className="mt-3 grid grid-cols-3 gap-2">
          {STATUS_UPDATING.map((s) => (
            <button
              key={s}
              type="button"
              aria-pressed={fStatus === s}
              onClick={() => setFStatus(fStatus === s ? "" : s)}
              className={`rounded-lg p-2 text-center ${WARNA[s]} ${fStatus === s ? "ring-2 ring-blue-500" : ""}`}
            >
              <span className="block text-lg font-semibold">{jumlah[s]}</span>
              <span className="block text-[11px]">{LABEL_STATUS_UPDATING[s]}</span>
            </button>
          ))}
        </div>
        {total > 0 && (
          <p className="mt-2 text-xs text-gray-500">
            {jumlah.SELESAI} dari {total} SLS selesai ({Math.floor((jumlah.SELESAI / total) * 100)}%).
          </p>
        )}
          <p className="mt-1 text-xs text-gray-500">
            Pembagian SLS dilakukan di tab Alokasi.{" "}
            <Link href={`/kegiatan/${kegiatanId}/monitoring?tab=updating`} className="font-medium text-blue-700 hover:underline">
              Buka halaman monitoring →
            </Link>
          </p>
        </>
      )}

      {galat && <p className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{galat}</p>}
      {pesan && <p className="mt-3 rounded-lg border border-green-200 bg-green-50 px-3 py-2 text-xs text-green-800">{pesan}</p>}

      {bisaKelola && (
        <div className="mt-3 rounded-lg border border-gray-200 p-3">
          {data.petugas.length === 0 ? (
            <p className="text-xs text-amber-800">Belum ada Pencacah. Tambahkan dulu penugasannya di atas.</p>
          ) : (
            <>
              <p className="mb-1 text-xs font-medium text-gray-700">Pencacah</p>
              <PilihOrang
                daftar={data.petugas.map((p) => ({ user_id: p.tugas_id, nama_lengkap: p.nama, status_pegawai: p.status_pegawai, domisili: p.domisili }))}
                kembar={namaKembar(data.petugas.map((p) => ({ user_id: p.tugas_id, nama_lengkap: p.nama })))}
                nilai={tujuan}
                onPilih={setTujuan}
                placeholder="Cari nama Pencacah…"
              />
              <BagiSlsMassal
                kegiatanId={kegiatanId}
                tugasId={tujuan}
                namaPetugas={new Map(data.petugas.map((p) => [p.tugas_id, p.nama]))}
                onSimpan={muat}
              />
              <details className="mt-3 border-t border-gray-100 pt-3">
                <summary className="cursor-pointer text-sm font-medium text-gray-800">Tidak tahu ID-nya? Cari lewat wilayah</summary>
                <div className="mt-2 space-y-2">
                  <div className="grid gap-2 sm:grid-cols-2">
                <select aria-label="Kecamatan" className={INPUT} value={kecId} disabled={!kec} onChange={(e) => setKecId(e.target.value)}>
                  <option value="">{kec ? "Pilih kecamatan…" : "Memuat…"}</option>
                  {(kec ?? []).map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.nama}
                    </option>
                  ))}
                </select>
                <select aria-label="Desa" className={INPUT} value={desaId} disabled={!desa.length} onChange={(e) => setDesaId(e.target.value)}>
                  <option value="">Pilih desa…</option>
                  {desa.map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.nama}
                    </option>
                  ))}
                </select>
                  </div>
              {desaId && (
                <>
                  {belumDibagi.length > 0 && (
                    <button type="button" onClick={() => setBaru(belumDibagi.slice(0, MAKS_SLS_SEKALI))} className="text-xs font-medium text-blue-700 hover:underline">
                      Pilih semua yang belum dibagi ({belumDibagi.length})
                    </button>
                  )}
                  <div className="max-h-52 divide-y divide-gray-100 overflow-y-auto rounded-lg border border-gray-200">
                    {sls.map((x) => (
                      <label key={x.id} className="flex cursor-pointer items-center gap-2.5 px-3 py-2 text-sm hover:bg-gray-50">
                        <input type="checkbox" checked={baru.includes(x.id)} disabled={pemilik.has(x.id)} onChange={() => setBaru((b) => balik(b, x.id))} />
                        <span className="min-w-0 flex-1 text-gray-900">
                          {x.nama || "(tanpa nama)"} <span className="text-xs text-gray-400">{x.id}</span>
                        </span>
                        {pemilik.has(x.id) && <span className="text-xs text-gray-500">{pemilik.get(x.id)}</span>}
                      </label>
                    ))}
                    {sls.length === 0 && <p className="px-3 py-3 text-xs text-gray-500">Memuat, atau tidak ada SLS aktif di desa ini.</p>}
                  </div>
                </>
              )}
              <button
                type="button"
                disabled={proses || !tujuan || baru.length === 0}
                onClick={() => void tulis("POST", { tugas_id: tujuan, id_sub_sls: baru }, (j) => `${j.dibagi} SLS dibagikan.`)}
                className="rounded-lg bg-blue-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
              >
                Bagi {baru.length || ""} SLS
              </button>
                </div>
              </details>
            </>
          )}
        </div>
      )}

      {total === 0 ? (
        <p className="mt-3 text-sm text-gray-500">Belum ada SLS yang dibagi.</p>
      ) : (
        <div className="mt-3 space-y-2">
          <select aria-label="Saring petugas" className={`${INPUT} sm:max-w-xs`} value={fPetugas} onChange={(e) => setFPetugas(e.target.value)}>
            <option value="">Semua petugas</option>
            {Array.from(petugasDipakai, ([id, nama]) => (
              <option key={id} value={id}>
                {nama}
              </option>
            ))}
          </select>

          {bisaKelola && dipilih.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 rounded-lg border border-blue-200 bg-blue-50 p-2 text-xs">
              <span className="font-medium text-gray-700">{dipilih.length} dipilih</span>
              <select aria-label="Pindahkan ke" className="rounded-lg border border-gray-300 bg-white px-2 py-1" value={tujuanPindah} onChange={(e) => setTujuanPindah(e.target.value)}>
                <option value="">Pindahkan ke…</option>
                {data.petugas.map((p) => (
                  <option key={p.tugas_id} value={p.tugas_id}>
                    {p.nama}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={proses || !tujuanPindah || dipilih.length > MAKS_SLS_SEKALI}
                onClick={() => void tulis("POST", { tugas_id: tujuanPindah, id_sub_sls: dipilih }, (j) => `${j.dibagi} SLS dipindahkan.`)}
                className="rounded-md bg-blue-600 px-3 py-1 font-medium text-white disabled:opacity-50"
              >
                Pindahkan
              </button>
              <button
                type="button"
                disabled={proses || dipilih.length > MAKS_SLS_SEKALI}
                onClick={() => {
                  if (!window.confirm(`Batalkan pembagian ${dipilih.length} SLS? Hanya yang berstatus Belum yang dibatalkan.`)) return;
                  void tulis("DELETE", { id_sub_sls: dipilih }, (j) =>
                    j.dipertahankan ? `${j.dihapus} dibatalkan; ${j.dipertahankan} dipertahankan karena statusnya bukan Belum.` : `${j.dihapus} pembagian dibatalkan.`,
                  );
                }}
                className="rounded-md border border-red-300 bg-white px-3 py-1 font-medium text-red-700 disabled:opacity-50"
              >
                Batalkan pembagian
              </button>
            </div>
          )}

          <div className="max-h-96 overflow-auto rounded-lg border border-gray-200">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 bg-slate-50 text-slate-600">
                <tr>
                  {bisaKelola && (
                    <th className="w-8 p-2">
                      <input
                        type="checkbox"
                        aria-label="Pilih semua baris"
                        checked={tampil.length > 0 && dipilih.length === tampil.length}
                        onChange={(e) => setCentang(e.target.checked ? tampil.map((x) => x.id_sub_sls) : [])}
                      />
                    </th>
                  )}
                  <th className="p-2">SLS</th>
                  <th className="p-2">Petugas</th>
                  <th className="p-2">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {tampil.map((x) => (
                  <tr key={x.id_sub_sls}>
                    {bisaKelola && (
                      <td className="p-2 align-top">
                        <input type="checkbox" aria-label={`Pilih ${x.id_sub_sls}`} checked={centang.includes(x.id_sub_sls)} onChange={() => setCentang((c) => balik(c, x.id_sub_sls))} />
                      </td>
                    )}
                    <td className="p-2 align-top">
                      <span className="block font-medium text-gray-900">{x.nama_sls || x.id_sub_sls}</span>
                      <span className="block text-gray-500">{[x.nama_desa, x.nama_kec].filter(Boolean).join(", ")}</span>
                      <span className="block text-gray-400">{x.id_sub_sls}</span>
                    </td>
                    <td className="p-2 align-top text-gray-800">{x.nama_petugas || <span className="text-amber-800">Tanpa petugas</span>}</td>
                    <td className="p-2 align-top">
                      <span className={`inline-block rounded px-1.5 py-0.5 font-medium ${WARNA[x.status]}`}>{LABEL_STATUS_UPDATING[x.status]}</span>
                      {x.status_at && <span className="mt-0.5 block text-[11px] text-gray-400">{waktu(x.status_at)}</span>}
                    </td>
                  </tr>
                ))}
                {tampil.length === 0 && (
                  <tr>
                    <td colSpan={bisaKelola ? 4 : 3} className="p-3 text-center text-gray-500">
                      Tidak ada SLS yang cocok dengan saringan.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}
