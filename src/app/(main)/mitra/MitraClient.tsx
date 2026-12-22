"use client";

import { useEffect, useState } from "react";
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

const AWAL = { q: "", dalam: "", kec: "", desa: "", jk: "", umur_min: "", umur_max: "", bebas: "", urut: "nama", pendidikan: "" };
const UKURAN = 25;
const KOTAK = "w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm disabled:cursor-not-allowed disabled:bg-gray-100 disabled:text-gray-400";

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
    <label className="text-xs text-gray-600">
      {label}
      <select className={KOTAK} disabled={mati} value={f[k]} onChange={(e) => ubah({ ...lain, [k]: e.target.value })}>
        {opsi.map(([v, t]) => (
          <option key={v} value={v}>{t}</option>
        ))}
      </select>
    </label>
  );
  const angka = (label: string, k: "umur_min" | "umur_max") => (
    <label className="text-xs text-gray-600">
      {label}
      <input type="number" min={15} max={90} className={KOTAK} value={f[k]} onChange={(e) => ubah({ [k]: e.target.value })} />
    </label>
  );

  const unduh = new URLSearchParams(Object.entries(f).filter(([, v]) => v));

  return (
    <main className="mx-auto max-w-6xl space-y-4 p-4 sm:p-6">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-xl font-semibold">Cari Mitra</h1>
        {admin && !!data?.total && (
          <a href={`/api/mitra/unduh?${unduh}`} download className="rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-sm">
            Unduh Excel
          </a>
        )}
      </div>

      <div className="space-y-3 rounded-xl border border-gray-200 bg-white p-4">
        <input
          className={KOTAK}
          placeholder={admin ? "Cari nama atau SOBAT ID" : "Cari nama"}
          aria-label="Cari mitra"
          value={f.q}
          onChange={(e) => ubah({ q: e.target.value })}
        />
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {pilih("Domisili", "dalam", [["", "Semua"], ["ya", "Dalam Boyolali"], ["tidak", "Luar Boyolali"]], { kec: "", desa: "" })}
          {pilih("Kecamatan", "kec", [["", "Semua"], ...kec.map((k): [string, string] => [k.nama.toUpperCase(), `(${k.kode}) ${k.nama}`])], { desa: "" }, f.dalam !== "ya")}
          {pilih("Desa", "desa", [["", "Semua"], ...desa.map((d): [string, string] => [d.nama.toUpperCase(), `(${d.kode}) ${d.nama}`])], {}, !f.kec)}
          {pilih("Jenis kelamin", "jk", [["", "Semua"], ["L", "Laki-laki"], ["P", "Perempuan"]])}
          {angka("Umur minimal", "umur_min")}
          {angka("Umur maksimal", "umur_max")}
          {pilih("Penugasan hari ini", "bebas", [["", "Semua"], ["1", "Tidak sedang bertugas"]])}
          {pilih("Urutkan", "urut", [["nama", "Nama"], ["nilai", "Nilai tertinggi"]])}
        </div>
        <fieldset className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
          <legend className="text-xs text-gray-600">Pendidikan</legend>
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
        <button type="button" className="text-sm text-blue-700 hover:underline" onClick={() => ubah(AWAL)}>
          Hapus semua filter
        </button>
      </div>

      {galat && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {galat}{" "}
          <button type="button" className="underline" onClick={() => setUlang((n) => n + 1)}>Coba lagi</button>
        </div>
      )}

      <p className="text-sm text-gray-600" aria-live="polite">
        {memuat ? "Memuat..." : galat ? "" : `${data?.total ?? 0} mitra`}
      </p>

      <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white">
        <table className="w-full min-w-[720px] text-left text-sm">
          <thead className="border-b border-gray-200 bg-gray-50 text-gray-600">
            <tr>
              {["Nama", "Umur", "JK", "Pendidikan", "Domisili", "Nilai rata-rata", "Tugas berjalan"].map((t) => (
                <th key={t} className="px-3 py-2 font-medium">{t}</th>
              ))}
            </tr>
          </thead>
          <tbody className={`divide-y divide-gray-100 ${memuat ? "opacity-50" : ""}`}>
            {data?.items.map((m) => (
              <tr key={m.user_id} className="align-top">
                <td className="px-3 py-2">
                  <button type="button" className="text-left font-medium text-blue-700 hover:underline" onClick={() => setBuka(m.user_id)}>
                    {m.nama}
                  </button>
                  {admin && <p className="text-xs text-gray-500">{m.id_pegawai}</p>}
                </td>
                <td className="px-3 py-2">{m.umur ?? "-"}</td>
                <td className="px-3 py-2">{m.jenis_kelamin ?? "-"}</td>
                <td className="px-3 py-2">{m.pendidikan ? PENDIDIKAN[m.pendidikan] : "-"}</td>
                <td className="px-3 py-2">{[m.desa_nama, m.kec_nama, m.kab_nama].filter(Boolean).join(", ") || "-"}</td>
                <td className="px-3 py-2">
                  {m.nilai.gabungan ? (
                    <>
                      <p className="font-semibold">{m.nilai.gabungan.rata}</p>
                      <p className="text-xs text-gray-500">
                        Pencacah {m.nilai.pencacah?.rata ?? "-"}, Pengawas {m.nilai.pengawas?.rata ?? "-"}
                      </p>
                    </>
                  ) : (
                    <span className="text-gray-400">Belum dinilai</span>
                  )}
                </td>
                <td className="px-3 py-2">{m.sedang_bertugas ? `${m.sedang_bertugas} kegiatan` : "Tidak ada"}</td>
              </tr>
            ))}
            {data && !data.items.length && (
              <tr>
                <td colSpan={7} className="px-3 py-8 text-center text-gray-500">Tidak ada mitra yang cocok. Longgarkan filter.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="flex items-center justify-end gap-3 text-sm">
        <button type="button" className="rounded-lg border border-gray-300 bg-white px-3 py-1.5 disabled:opacity-40" disabled={page <= 1} onClick={() => setPage(page - 1)}>
          Sebelumnya
        </button>
        <span>Halaman {page} dari {halaman}</span>
        <button type="button" className="rounded-lg border border-gray-300 bg-white px-3 py-1.5 disabled:opacity-40" disabled={page >= halaman} onClick={() => setPage(page + 1)}>
          Berikutnya
        </button>
      </div>
      {buka && <MitraModal id={buka} admin={admin} onClose={() => setBuka(null)} onUbah={() => setUlang((n) => n + 1)} />}
    </main>
  );
}
