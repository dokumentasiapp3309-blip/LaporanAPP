"use client";

import { Status, IkonStatus, KeadaanKosong } from "@/components/ui";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { LABEL_STATUS_UPDATING, MAKS_SLS_SEKALI, STATUS_UPDATING, type StatusUpdating } from "@/lib/updating";
import { namaKembar } from "@/lib/domisili";
import { IkonSegarkan } from "@/components/ikon";
import { konfirmasi, Skeleton, TombolProses, toast, MemuatPanel } from "@/components/umpan-balik";
import { labelWilayah, urutKode } from "@/lib/wilayah";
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
interface Hasil {
  dibagi?: number;
  terkunci?: number;
  dihapus?: number;
  dipertahankan?: number;
  bersampel?: number;
}
interface Pilihan {
  id: string;
  nama: string;
  kode?: string;
}

const INPUT = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 disabled:bg-slate-50";
const WARNA: Record<StatusUpdating, string> = {
  BELUM: "bg-amber-100 text-amber-900",
  SEDANG: "bg-blue-100 text-blue-800",
  SELESAI: "bg-green-100 text-green-800",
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
  const [proses, setProses] = useState(false);

  // Saringan & pilihan daftar monitoring
  const [fStatus, setFStatus] = useState<StatusUpdating | "">("");
  const [fPetugas, setFPetugas] = useState("");
  const [centang, setCentang] = useState<string[]>([]);
  const [tujuanPindah, setTujuanPindah] = useState("");

  // Form pembagian dari master
  const [formBuka, setFormBuka] = useState<boolean | null>(null);
  const [tujuan, setTujuan] = useState("");
  const [kec, setKec] = useState<Pilihan[] | null>(null);
  const [desa, setDesa] = useState<Pilihan[]>([]);
  const [sls, setSls] = useState<Pilihan[] | null>(null);
  const [kecId, setKecId] = useState("");
  const [desaId, setDesaId] = useState("");
  const [baru, setBaru] = useState<string[]>([]);

  const muat = useCallback(async () => {
    const r = await minta<Data>(url);
    if ([403, 404, 409].includes(r.status)) return setSembunyi(true);
    if (!r.ok || !r.j) return setGalat(r.j?.error ?? "Gagal memuat updating SLS.");
    setData(r.j);
    const kosong = r.j.items.length === 0;
    setFormBuka((b) => b ?? kosong);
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
    setSls(null);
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

  /** Pemilik tiap SLS seperti yang tampil di layar, untuk dicocokkan server. */
  const dilihat = (ids: string[]) => Object.fromEntries(ids.map((id) => [id, data?.items.find((i) => i.id_sub_sls === id)?.tugas_id ?? null]));

  async function tulis(method: "POST" | "DELETE", body: unknown, sukses: (j: Hasil) => string, ids: string[] = []) {
    // Nama diambil sebelum daftar dimuat ulang.
    const rinci = ids.map((id) => {
      const x = data?.items.find((i) => i.id_sub_sls === id);
      return x ? [x.nama_sls || id, x.nama_desa].filter(Boolean).join(", ") : (sls?.find((i) => i.id === id)?.nama || id);
    });
    setProses(true);
    setGalat("");
    const r = await minta<Hasil>(url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (r.ok && r.j) {
      toast(sukses(r.j), { daftar: r.j.dipertahankan || r.j.terkunci ? [] : rinci });
      setCentang([]);
      setBaru([]);
      await muat();
    } else {
      toast(r.j?.error ?? "Gagal menyimpan.", { gagal: true });
      if (r.status === 409) await muat();
    }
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
      <Skeleton />
    );
  }

  const jumlah: Record<StatusUpdating, number> = { BELUM: 0, SEDANG: 0, SELESAI: 0 };
  for (const x of data.items) jumlah[x.status]++;
  const total = data.items.length;
  const pemilik = new Map(data.items.map((x) => [x.id_sub_sls, x.nama_petugas || "tanpa petugas"]));
  const petugasDipakai = new Map<string, string>();
  for (const x of data.items) petugasDipakai.set(x.tugas_id ?? TANPA, x.tugas_id ? x.nama_petugas : "Tanpa petugas");

  // Saringan petugas diabaikan bila petugasnya sudah tidak ada di daftar.
  const saringPetugas = petugasDipakai.has(fPetugas) ? fPetugas : "";
  const tampil = data.items
    .filter((x) => (!fStatus || x.status === fStatus) && (!saringPetugas || (x.tugas_id ?? TANPA) === saringPetugas))
    .sort(
      (a, b) =>
        a.nama_petugas.localeCompare(b.nama_petugas, "id") ||
        a.nama_kec.localeCompare(b.nama_kec, "id") ||
        a.nama_desa.localeCompare(b.nama_desa, "id") ||
        a.id_sub_sls.localeCompare(b.id_sub_sls),
    );
  // Aksi massal hanya untuk baris yang sedang terlihat.
  const dipilih = tampil.filter((x) => centang.includes(x.id_sub_sls)).map((x) => x.id_sub_sls);
  const belumDibagi = (sls ?? []).filter((x) => !pemilik.has(x.id)).map((x) => x.id);
  const balik = (daftar: string[], id: string) => (daftar.includes(id) ? daftar.filter((x) => x !== id) : [...daftar, id]);

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-base font-semibold text-slate-900">{mode === "bagi" ? "SLS untuk Updating" : "Updating SLS"}</h3>
        {mode === "pantau" ? (
          <button type="button" onClick={() => void muat()} className="ui-btn ui-btn-sekunder">
            Muat ulang
          </button>
        ) : (
          <div className="flex gap-2">
            <button type="button" onClick={() => void muat()} aria-label="Muat ulang" title="Muat ulang" className="ui-btn ui-btn-sekunder">
              <IkonSegarkan />
            </button>
            <button type="button" aria-expanded={!!formBuka} onClick={() => setFormBuka(!formBuka)} className="ui-btn ui-btn-sekunder">
              {formBuka ? "Tutup" : "Bagi SLS"}
            </button>
          </div>
        )}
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
              <span className="flex items-center justify-center gap-1 text-xs">
                <IkonStatus jenis={s === "SELESAI" ? "selesai" : s === "SEDANG" ? "menunggu" : "belum"} />
                {LABEL_STATUS_UPDATING[s]}
              </span>
            </button>
          ))}
        </div>
        {total > 0 && (
          <p className="mt-2 text-xs text-slate-500">
            {jumlah.SELESAI} dari {total} SLS selesai ({Math.floor((jumlah.SELESAI / total) * 100)}%).
          </p>
        )}
          <p className="mt-1 text-xs text-slate-500">
            Pembagian SLS dilakukan di tab Alokasi.{" "}
            <Link href={`/kegiatan/${kegiatanId}/monitoring?tab=updating`} className="font-medium text-blue-700 hover:underline">
              Buka halaman monitoring →
            </Link>
          </p>
        </>
      )}

      {galat && <p className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{galat}</p>}

      {bisaKelola && (
        <div className={`mt-3 rounded-lg border border-slate-200 p-3 ${formBuka ? "" : "hidden"}`}>
          {data.petugas.length === 0 ? (
            <p className="text-xs text-amber-800">Belum ada Pencacah. Tambahkan dulu penugasannya di atas.</p>
          ) : (
            <>
              <p className="mb-1 text-xs font-medium text-slate-700">Pencacah</p>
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
              <details className="mt-3 border-t border-slate-100 pt-3">
                <summary className="cursor-pointer text-sm font-medium text-slate-800">Tidak tahu ID-nya? Cari lewat wilayah</summary>
                <div className="mt-2 space-y-2">
                  <div className="grid gap-2 sm:grid-cols-2">
                <select aria-label="Kecamatan" className={INPUT} value={kecId} disabled={!kec} onChange={(e) => setKecId(e.target.value)}>
                  <option value="">{kec ? "Pilih kecamatan…" : "Memuat…"}</option>
                  {urutKode(kec ?? [], (x) => x.kode ?? "").map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.kode ? labelWilayah(x.kode, x.nama) : x.nama}
                    </option>
                  ))}
                </select>
                <select aria-label="Desa" className={INPUT} value={desaId} disabled={!desa.length} onChange={(e) => setDesaId(e.target.value)}>
                  <option value="">Pilih desa…</option>
                  {urutKode(desa, (x) => x.kode ?? "").map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.kode ? labelWilayah(x.kode, x.nama) : x.nama}
                    </option>
                  ))}
                </select>
                  </div>
              {desaId && (
                <>
                  {belumDibagi.length > 0 && (
                    <button type="button" onClick={() => setBaru(belumDibagi.slice(0, MAKS_SLS_SEKALI))} className="text-xs font-medium text-blue-700 hover:underline inline-flex min-h-11 items-center sm:min-h-8">
                      {belumDibagi.length > MAKS_SLS_SEKALI ? `Pilih ${MAKS_SLS_SEKALI} pertama dari ${belumDibagi.length} yang belum dibagi` : `Pilih semua yang belum dibagi (${belumDibagi.length})`}
                    </button>
                  )}
                  <div className="max-h-52 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200">
                    {(sls ?? []).map((x) => (
                      <label key={x.id} className="flex cursor-pointer items-center gap-2.5 px-3 py-2 text-sm hover:bg-slate-50">
                        <input type="checkbox" checked={baru.includes(x.id)} disabled={pemilik.has(x.id)} onChange={() => setBaru((b) => balik(b, x.id))} />
                        <span className="min-w-0 flex-1 text-slate-900">
                          {x.nama || "(tanpa nama)"} <span className="text-xs text-slate-400">{x.id}</span>
                        </span>
                        {pemilik.has(x.id) && <span className="text-xs text-slate-500">{pemilik.get(x.id)}</span>}
                      </label>
                    ))}
                    {!sls && <MemuatPanel nama="SLS" />}
                    {sls?.length === 0 && <p className="px-3 py-3 text-xs text-slate-500">Tidak ada SLS aktif di desa ini.</p>}
                  </div>
                </>
              )}
              <TombolProses sibuk={proses}
                                disabled={!tujuan || baru.length === 0 || baru.length > MAKS_SLS_SEKALI}
                onClick={() => void tulis("POST", { tugas_id: tujuan, id_sub_sls: baru, dilihat: dilihat(baru) }, (j) => `${j.dibagi} SLS dibagikan ke ${data.petugas.find((p) => p.tugas_id === tujuan)?.nama ?? "-"}`, baru)}
                className="ui-btn ui-btn-utama"
              >
                Bagi {baru.length || ""} SLS
              </TombolProses>
                </div>
              </details>
            </>
          )}
        </div>
      )}

      {total === 0 ? (
        <div className="mt-3"><KeadaanKosong>Belum ada SLS yang dibagi.</KeadaanKosong></div>
      ) : (
        <div className="mt-3 space-y-2">
          <select aria-label="Saring petugas" className={`${INPUT} sm:max-w-xs`} value={saringPetugas} onChange={(e) => setFPetugas(e.target.value)}>
            <option value="">Semua petugas</option>
            {Array.from(petugasDipakai, ([id, nama]) => (
              <option key={id} value={id}>
                {nama}
              </option>
            ))}
          </select>

          {bisaKelola && dipilih.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 rounded-lg border border-blue-200 bg-blue-50 p-2 text-xs">
              <span className="font-medium text-slate-700">{dipilih.length} dipilih</span>
              {dipilih.length > MAKS_SLS_SEKALI && <span className="w-full text-amber-800">Maksimal {MAKS_SLS_SEKALI} SLS sekali proses. Kurangi pilihan.</span>}
              <div className="min-w-0 flex-1 basis-56">
                <PilihOrang
                  daftar={data.petugas.map((p) => ({ user_id: p.tugas_id, nama_lengkap: p.nama, status_pegawai: p.status_pegawai, domisili: p.domisili }))}
                  kembar={namaKembar(data.petugas.map((p) => ({ user_id: p.tugas_id, nama_lengkap: p.nama })))}
                  nilai={tujuanPindah}
                  onPilih={setTujuanPindah}
                  placeholder="Pindahkan ke…"
                />
              </div>
              <TombolProses sibuk={proses}
                                disabled={!tujuanPindah || dipilih.length > MAKS_SLS_SEKALI}
                onClick={async () => {
                  const berjalan = tampil.filter((x) => dipilih.includes(x.id_sub_sls) && x.tugas_id !== tujuanPindah && x.status !== "BELUM").length;
                  if (berjalan && !(await konfirmasi({ judul: `Pindahkan ${dipilih.length} SLS?`, pesan: `${berjalan} di antaranya berstatus Sedang atau Selesai; statusnya ikut pindah. SLS yang sudah ada sampel tidak dipindahkan.`, labelYa: "Pindahkan" }))) return;
                  void tulis("POST", { tugas_id: tujuanPindah, id_sub_sls: dipilih, dilihat: dilihat(dipilih) }, (j) =>
                    `${j.dibagi} SLS dipindahkan ke ${data.petugas.find((p) => p.tugas_id === tujuanPindah)?.nama ?? "-"}${j.terkunci ? `; ${j.terkunci} tidak dipindah karena sudah ada sampel.` : ""}`,
                  dipilih);
                }}
                className="ui-btn ui-btn-sekunder"
              >
                Pindahkan
              </TombolProses>
              <button
                type="button"
                disabled={proses || dipilih.length > MAKS_SLS_SEKALI}
                onClick={async () => {
                  if (!(await konfirmasi({ judul: `Batalkan pembagian ${dipilih.length} SLS?`, pesan: "Hanya yang berstatus Belum dan belum ada sampel yang dibatalkan.", labelYa: "Batalkan pembagian", bahaya: true }))) return;
                  void tulis("DELETE", { id_sub_sls: dipilih }, (j) =>
                    j.dipertahankan ? `${j.dihapus} dibatalkan; ${j.dipertahankan} dipertahankan (bukan Belum atau sudah ada sampel).` : `${j.dihapus} pembagian dibatalkan.`,
                  dipilih);
                }}
                className="ui-btn ui-btn-bahaya"
              >
                Batalkan pembagian
              </button>
            </div>
          )}

          <div className="max-h-96 overflow-auto rounded-lg border border-slate-200">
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
              <tbody className="divide-y divide-slate-100">
                {tampil.map((x) => (
                  <tr key={x.id_sub_sls}>
                    {bisaKelola && (
                      <td className="p-2 align-top">
                        <input type="checkbox" aria-label={`Pilih ${x.id_sub_sls}`} checked={centang.includes(x.id_sub_sls)} onChange={() => setCentang((c) => balik(c, x.id_sub_sls))} />
                      </td>
                    )}
                    <td className="p-2 align-top">
                      <span className="block font-medium text-slate-900">{x.nama_sls || x.id_sub_sls}</span>
                      <span className="block text-slate-500">{[x.nama_desa, x.nama_kec].filter(Boolean).join(", ")}</span>
                      <span className="block text-slate-400">{x.id_sub_sls}</span>
                    </td>
                    <td className="p-2 align-top text-slate-800">{x.nama_petugas || <span className="text-amber-800">Tanpa petugas</span>}</td>
                    <td className="p-2 align-top">
                      <Status jenis={x.status === "SELESAI" ? "selesai" : x.status === "SEDANG" ? "menunggu" : "belum"}>{LABEL_STATUS_UPDATING[x.status]}</Status>
                      {x.status_at && <span className="mt-0.5 block text-xs text-slate-400">{waktu(x.status_at)}</span>}
                    </td>
                  </tr>
                ))}
                {tampil.length === 0 && (
                  <tr>
                    <td colSpan={bisaKelola ? 4 : 3} className="p-3 text-center text-slate-500">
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
