"use client";

import { useEffect, useState } from "react";
import { JudulHalaman, KeadaanGagal, KeadaanKosong } from "@/components/ui";
import Bintang from "../Bintang";
import MitraModal from "./MitraModal";
import { PENDIDIKAN, type NilaiMitra, type Pendidikan } from "@/lib/mitra";

interface Baris {
  user_id: string;
  id_pegawai?: string; // hanya Admin
  nama: string;
  umur: number | null;
  jenis_kelamin: string | null;
  pendidikan: Pendidikan | null;
  kab_nama: string | null;
  kec_nama: string | null;
  desa_nama: string | null;
  sedang_bertugas: number;
  nilai: NilaiMitra;
}
interface Wilayah {
  kode: string;
  nama: string;
}

const AWAL = { q: "", dalam: "", kec: "", desa: "", jk: "", umur_min: "", umur_max: "", bebas: "", urut: "nama", pendidikan: "", nilai: "" };
const UKURAN = 25;
const KOTAK = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400";

async function ambilWilayah(query: string): Promise<Wilayah[]> {
  const res = await fetch(`/api/mitra/wilayah${query}`);
  const j = await res.json();
  if (!res.ok) throw new Error(j.error);
  return j.items;
}

export default function MitraClient({ admin }: { admin: boolean }) {
  const [f, setF] = useState(AWAL);
  const [page, setPage] = useState(1);
  const [data, setData] = useState<{ items: Baris[]; total: number } | null>(null);
  const [memuat, setMemuat] = useState(true);
  const [galat, setGalat] = useState("");
  const [ulang, setUlang] = useState(0);
  const [filter, setFilter] = useState(false);
  const [buka, setBuka] = useState<string | null>(null);
  const [kec, setKec] = useState<Wilayah[]>([]);
  const [desa, setDesa] = useState<Wilayah[]>([]);
  const kecKode = kec.find((k) => k.nama.toUpperCase() === f.kec)?.kode;

  const ubah = (baru: Partial<typeof AWAL>) => {
    setF((lama) => ({ ...lama, ...baru }));
    setPage(1);
  };

  useEffect(() => {
    ambilWilayah("").then(setKec).catch(() => setKec([]));
  }, []);

  useEffect(() => {
    let batal = false;
    setDesa([]);
    if (kecKode) ambilWilayah(`?kec=${kecKode}`).then((d) => !batal && setDesa(d)).catch(() => {});
    return () => {
      batal = true;
    };
  }, [kecKode]);

  useEffect(() => {
    const ac = new AbortController();
    setMemuat(true);
    const timer = setTimeout(async () => {
      const sp = new URLSearchParams({ page: String(page), pageSize: String(UKURAN) });
      for (const [k, v] of Object.entries(f)) if (v) sp.set(k, v);
      try {
        const res = await fetch(`/api/mitra?${sp}`, { signal: ac.signal, cache: "no-store" });
        const j = await res.json();
        if (!res.ok) throw new Error(j.error);
        setData(j);
        setGalat("");
      } catch (e) {
        if (ac.signal.aborted) return;
        setGalat(e instanceof Error ? e.message : "Gagal memuat daftar mitra.");
      }
      setMemuat(false);
    }, 350);
    return () => {
      clearTimeout(timer);
      ac.abort();
    };
  }, [f, page, ulang]);

  const didik = f.pendidikan ? f.pendidikan.split(",") : [];
  const halaman = Math.max(1, Math.ceil((data?.total ?? 0) / UKURAN));

  const pilih = (label: string, k: keyof typeof AWAL, opsi: [string, string][], lain?: Partial<typeof AWAL>, mati = false) => (
    <label className="text-xs text-slate-600">
      {label}
      <select className={KOTAK} disabled={mati} value={f[k]} onChange={(e) => ubah({ ...lain, [k]: e.target.value })}>
        {opsi.map(([v, t]) => (
          <option key={v} value={v}>{t}</option>
        ))}
      </select>
    </label>
  );
  const angka = (label: string, k: "umur_min" | "umur_max") => (
    <label className="text-xs text-slate-600">
      {label}
      <input type="number" min={15} max={90} className={KOTAK} value={f[k]} onChange={(e) => ubah({ [k]: e.target.value })} />
    </label>
  );

  const namaDidik = PENDIDIKAN as Record<string, string>;
  const aktif: [string, Partial<typeof AWAL>][] = [];
  if (f.dalam) aktif.push([f.dalam === "ya" ? "Dalam Boyolali" : "Luar Boyolali", { dalam: "", kec: "", desa: "" }]);
  if (f.kec) aktif.push([`Kec. ${f.kec}`, { kec: "", desa: "" }]);
  if (f.desa) aktif.push([`Desa ${f.desa}`, { desa: "" }]);
  if (f.jk) aktif.push([f.jk === "L" ? "Laki-laki" : "Perempuan", { jk: "" }]);
  if (f.umur_min) aktif.push([`Umur minimal ${f.umur_min}`, { umur_min: "" }]);
  if (f.umur_max) aktif.push([`Umur maksimal ${f.umur_max}`, { umur_max: "" }]);
  if (f.nilai) aktif.push([f.nilai === "belum" ? "Belum dinilai" : `Nilai ${f.nilai} ke atas`, { nilai: "" }]);
  if (f.bebas) aktif.push(["Tidak sedang bertugas", { bebas: "" }]);
  for (const k of didik) aktif.push([namaDidik[k] ?? k, { pendidikan: didik.filter((x) => x !== k).join(",") }]);

  const unduh = new URLSearchParams(Object.entries(f).filter(([, v]) => v));

  return (
    <main className="mx-auto max-w-[90rem] space-y-4 p-4 sm:p-6">
      <JudulHalaman
        judul="Cari Mitra"
        keterangan="Temukan mitra berdasarkan domisili, nilai rata-rata, dan ketersediaan tugas."
        aksi={
          admin && !!data?.total ? (
            <a href={`/api/mitra/unduh?${unduh}`} download className="ui-btn ui-btn-sekunder shrink-0 whitespace-nowrap">
              Unduh Excel
            </a>
          ) : undefined
        }
      />

      <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap gap-2">
          <div className="relative min-w-0 basis-full sm:flex-1 sm:basis-0">
            <input
              className={`${KOTAK} min-h-11 pr-11`}
              placeholder={admin ? "Cari nama atau SOBAT ID" : "Cari nama"}
              aria-label="Cari mitra"
              value={f.q}
              onChange={(e) => ubah({ q: e.target.value })}
            />
            {f.q && (
              <button
                type="button"
                onClick={() => ubah({ q: "" })}
                aria-label="Hapus pencarian"
                className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-slate-400 transition-colors hover:text-slate-700"
              >
                ×
              </button>
            )}
          </div>
          <select aria-label="Urutkan" className={`${KOTAK} min-h-11 !w-auto flex-1 sm:flex-none`} value={f.urut} onChange={(e) => ubah({ urut: e.target.value })}>
            <option value="nama">Urut nama</option>
            <option value="nilai">Nilai tertinggi</option>
          </select>
          <button type="button" aria-expanded={filter} onClick={() => setFilter((v) => !v)} className="ui-btn ui-btn-sekunder min-h-11">
            Filter{aktif.length ? ` (${aktif.length})` : ""}
          </button>
        </div>
        {aktif.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            {aktif.map(([label, hapus]) => (
              <button key={label} type="button" aria-label={`Hapus filter ${label}`} onClick={() => ubah(hapus)} className="min-h-11 rounded-full bg-blue-50 px-3 text-xs font-medium text-blue-800 sm:min-h-8">
                {label} ×
              </button>
            ))}
            <button type="button" className="min-h-11 text-sm text-blue-700 hover:underline sm:min-h-8" onClick={() => ubah({ ...AWAL, q: f.q, urut: f.urut })}>
              Hapus semua
            </button>
          </div>
        )}
        {filter && (
          <div className="space-y-3 border-t border-slate-100 pt-3">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {pilih("Domisili", "dalam", [["", "Semua"], ["ya", "Dalam Boyolali"], ["tidak", "Luar Boyolali"]], { kec: "", desa: "" })}
          {pilih("Kecamatan", "kec", [["", "Semua"], ...kec.map((k): [string, string] => [k.nama.toUpperCase(), `(${k.kode}) ${k.nama}`])], { desa: "", dalam: "ya" }, f.dalam === "tidak")}
          {pilih("Desa", "desa", [["", "Semua"], ...desa.map((d): [string, string] => [d.nama.toUpperCase(), `(${d.kode}) ${d.nama}`])], {}, !f.kec)}
          {pilih("Jenis kelamin", "jk", [["", "Semua"], ["L", "Laki-laki"], ["P", "Perempuan"]])}
          {angka("Umur minimal", "umur_min")}
          {angka("Umur maksimal", "umur_max")}
          {pilih("Nilai minimal", "nilai", [["", "Semua"], ["5", "5 ke atas"], ["7", "7 ke atas"], ["8", "8 ke atas"], ["9", "9 ke atas"], ["belum", "Belum dinilai"]])}
          {pilih("Penugasan hari ini", "bebas", [["", "Semua"], ["1", "Tidak sedang bertugas"]])}
        </div>
        <fieldset className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
          <legend className="text-xs text-slate-600">Pendidikan</legend>
          {Object.entries(PENDIDIKAN).map(([k, t]) => (
            <label key={k} className="flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={didik.includes(k)}
                onChange={(e) => ubah({ pendidikan: (e.target.checked ? [...didik, k] : didik.filter((x) => x !== k)).join(",") })}
              />
              {t}
            </label>
          ))}
        </fieldset>
          </div>
        )}
      </div>

      {galat && <KeadaanGagal pesan={galat} onCobaLagi={() => setUlang((n) => n + 1)} />}

      <p className="text-sm text-slate-600" aria-live="polite">
        {memuat ? "Memuat..." : galat ? "" : `${data?.total ?? 0} mitra`}
      </p>

      <ul className={`divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white shadow-sm md:hidden ${memuat ? "opacity-50" : ""}`}>
        {data?.items.map((m) => (
          <li key={m.user_id}>
            <button type="button" onClick={() => setBuka(m.user_id)} className="flex w-full items-start justify-between gap-3 p-3 text-left transition-colors hover:bg-blue-50">
              <span className="min-w-0">
                <span className="block break-words font-medium text-slate-900">{m.nama}</span>
                <span className="block text-xs text-slate-600">
                  {[m.umur != null && `${m.umur} th`, m.jenis_kelamin, m.desa_nama, m.kec_nama].filter(Boolean).join(", ")}
                </span>
                <span className="block text-xs text-slate-500">{m.sedang_bertugas ? `Bertugas di ${m.sedang_bertugas} kegiatan` : "Tidak sedang bertugas"}</span>
              </span>
              <span className="shrink-0 text-right">
                <Bintang nilai={m.nilai.gabungan?.rata ?? null} />
                {m.nilai.gabungan && <span className="block text-xs text-slate-500">dari {m.nilai.gabungan.jumlah_kegiatan} kegiatan</span>}
              </span>
            </button>
          </li>
        ))}
        {data && !data.items.length && (
          <li className="p-3">
            <KeadaanKosong>Tidak ada mitra yang cocok. Longgarkan filter.</KeadaanKosong>
          </li>
        )}
      </ul>

      <div className="hidden overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm md:block">
        <table className="ui-daftar w-full min-w-[720px] text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-100 text-slate-700">
            <tr>
              {["Nama", "Umur", "JK", "Pendidikan", "Domisili", "Nilai rata-rata", "Tugas berjalan"].map((t) => (
                <th key={t} className="px-3 py-2 font-semibold">{t}</th>
              ))}
            </tr>
          </thead>
          <tbody className={`divide-y divide-slate-100 ${memuat ? "opacity-50" : ""}`}>
            {data?.items.map((m) => (
              <tr key={m.user_id} data-klik className="align-top transition-colors" onClick={() => setBuka(m.user_id)}>
                <td className="px-3 py-2">
                  <button
                    type="button"
                    className="text-left font-medium text-blue-700 hover:underline"
                    onClick={(e) => {
                      e.stopPropagation();
                      setBuka(m.user_id);
                    }}
                  >
                    {m.nama}
                  </button>
                  {admin && <p className="text-xs text-slate-500">{m.id_pegawai}</p>}
                </td>
                <td className="px-3 py-2">{m.umur ?? "-"}</td>
                <td className="px-3 py-2">{m.jenis_kelamin ?? "-"}</td>
                <td className="px-3 py-2">{m.pendidikan ? PENDIDIKAN[m.pendidikan] : "-"}</td>
                <td className="px-3 py-2">{[m.desa_nama, m.kec_nama, m.kab_nama].filter(Boolean).join(", ") || "-"}</td>
                <td className="px-3 py-2">
                  {m.nilai.gabungan ? (
                    <>
                      <Bintang nilai={m.nilai.gabungan.rata} />
                      <p className="text-xs text-slate-500">dari {m.nilai.gabungan.jumlah_kegiatan} kegiatan</p>
                    </>
                  ) : (
                    <Bintang nilai={null} />
                  )}
                </td>
                <td className="px-3 py-2">{m.sedang_bertugas ? `${m.sedang_bertugas} kegiatan` : "Tidak ada"}</td>
              </tr>
            ))}
            {data && !data.items.length && (
              <tr>
                <td colSpan={7} className="p-4">
                  <KeadaanKosong>Tidak ada mitra yang cocok. Longgarkan filter.</KeadaanKosong>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap items-center justify-end gap-2 text-sm text-slate-700 sm:gap-3">
        <button type="button" className="ui-btn ui-btn-sekunder" disabled={page <= 1} onClick={() => setPage(page - 1)}>
          Sebelumnya
        </button>
        <span className="tabular-nums">Halaman {page} dari {halaman}</span>
        <button type="button" className="ui-btn ui-btn-sekunder" disabled={page >= halaman} onClick={() => setPage(page + 1)}>
          Berikutnya
        </button>
      </div>
      {buka && <MitraModal id={buka} admin={admin} onClose={() => setBuka(null)} onUbah={() => setUlang((n) => n + 1)} />}
    </main>
  );
}
