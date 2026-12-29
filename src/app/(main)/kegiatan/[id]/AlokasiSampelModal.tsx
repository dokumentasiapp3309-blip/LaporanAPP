"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { konfirmasi, toast, TombolProses, MemuatPanel } from "@/components/umpan-balik";
import PilihCari from "@/components/PilihCari";
import { KeadaanGagal } from "@/components/ui";

/** 14.2 — Modal alokasi/realokasi sampel (data & aturan dari route sampel/alokasi). */

interface Item {
  sampel_id: string;
  jenis_sampel: string;
  tugas_id: string | null;
  nama_responden: string;
  alamat: string | null;
  nks: string | null;
  no_urut_ruta: string | null;
  kec_id: string;
  kode_kec: string;
  nama_kec: string;
  desa_id: string;
  kode_desa: string;
  nama_desa: string;
  id_sub_sls: string | null;
  nama_sls: string;
  alasan_kunci: string | null;
}
interface Petugas {
  tugas_id: string;
  nama: string;
  status_tugas: string | null;
  nama_pengawas: string;
  jumlah: number;
  bisa_menerima: boolean;
}
interface Data {
  arsip: boolean;
  maks_pindah: number;
  items: Item[];
  petugas: Petugas[];
}

const LABEL_STATUS: Record<string, string> = { PENDATAAN: "Pencacah", PENGAWASAN: "Pengawas", SUPERVISI: "Supervisor" };
const PER_HALAMAN = 100;
const BELUM_ADA = "-";
const labelKec = (i: Item) => `(${i.kode_kec}) ${i.nama_kec}`;
const labelDesa = (i: Item) => `(${i.kode_desa}) ${i.nama_desa}`;
// Kode SLS = 6 digit terakhir id_sub_sls (SLS 4 digit + sub 2 digit).
const labelSls = (i: Item) => (i.id_sub_sls ? `(${i.id_sub_sls.slice(-6)}) ${i.nama_sls}` : "Tanpa Sub SLS");

/** Opsi unik [nilai, label], urut kode (label diawali "(kode)"); yang tanpa kode di bawah. */
function opsi(items: Item[], nilai: (i: Item) => string, label: (i: Item) => string): [string, string][] {
  return Array.from(new Map(items.map((i) => [nilai(i), label(i)]))).sort(
    (a, b) => Number(!a[1].startsWith("(")) - Number(!b[1].startsWith("(")) || a[1].localeCompare(b[1], "id", { numeric: true }),
  );
}
const KELAS_PILIH = "w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-800";

export interface SaringanAwal {
  pemilik?: string;
  jenis?: string;
}

export default function AlokasiSampelModal({ kegiatanId, onTutup, awal }: { kegiatanId: string; onTutup: (berubah: boolean) => void; awal?: SaringanAwal }) {
  const [data, setData] = useState<Data | null>(null);
  const [muat, setMuat] = useState(true);
  const [kirim, setKirim] = useState(false);
  const [berubah, setBerubah] = useState(false);
  const [galat, setGalat] = useState<string | null>(null);
  const [galatMuat, setGalatMuat] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [pemilik, setPemilik] = useState(awal?.pemilik ?? ""); // "" = semua
  const [jenis, setJenis] = useState(awal?.jenis ?? "");
  const [kec, setKec] = useState("");
  const [desa, setDesa] = useState("");
  const [sls, setSls] = useState("");
  const [cari, setCari] = useState("");
  const [pilih, setPilih] = useState<Set<string>>(new Set());
  const [tujuan, setTujuan] = useState("");
  const [batas, setBatas] = useState(PER_HALAMAN);

  const url = `/api/kegiatan/${kegiatanId}/sampel/alokasi`;

  const muatData = useCallback(async () => {
    setMuat(true);
    try {
      const res = await fetch(url, { cache: "no-store" });
      const j = await res.json().catch(() => null);
      if (!res.ok || !j) {
        setGalatMuat(j?.error ?? "Gagal memuat daftar sampel.");
        return;
      }
      setData(j as Data);
      setGalatMuat(null);
    } catch {
      setGalatMuat("Gagal memuat daftar sampel. Periksa koneksi.");
    } finally {
      setMuat(false);
    }
  }, [url]);

  useEffect(() => {
    void muatData();
  }, [muatData]);

  const tutup = useCallback(() => {
    if (!kirim) onTutup(berubah);
  }, [kirim, berubah, onTutup]);

  useEffect(() => {
    const tekan = (e: KeyboardEvent) => e.key === "Escape" && !document.querySelector("dialog[open]") && tutup();
    window.addEventListener("keydown", tekan);
    return () => window.removeEventListener("keydown", tekan);
  }, [tutup]);

  const namaPemilik = useMemo(() => new Map((data?.petugas ?? []).map((p) => [p.tugas_id, p.nama])), [data]);
  const daftarKec = useMemo(() => opsi(data?.items ?? [], (i) => i.kec_id, labelKec), [data]);
  const daftarDesa = useMemo(() => opsi((data?.items ?? []).filter((i) => i.kec_id === kec), (i) => i.desa_id, labelDesa), [data, kec]);
  const daftarSls = useMemo(
    () => opsi((data?.items ?? []).filter((i) => i.desa_id === desa), (i) => i.id_sub_sls ?? BELUM_ADA, labelSls),
    [data, desa],
  );
  const tampil = useMemo(
    () =>
      (data?.items ?? []).filter(
        (i) => (pemilik === "" || (pemilik === BELUM_ADA ? !i.tugas_id : i.tugas_id === pemilik)) && (kec === "" || i.kec_id === kec) &&
          (desa === "" || i.desa_id === desa) &&
          (sls === "" || (i.id_sub_sls ?? BELUM_ADA) === sls) &&
          (jenis === "" || i.jenis_sampel === jenis) &&
          i.nama_responden.toLowerCase().includes(cari.trim().toLowerCase()),
      ),
    [data, pemilik, jenis, kec, desa, sls, cari],
  );
  const bisaDipilih = useMemo(() => tampil.filter((i) => !i.alasan_kunci), [tampil]);
  const semuaTerpilih = bisaDipilih.length > 0 && bisaDipilih.every((i) => pilih.has(i.sampel_id));
  const maks = data?.maks_pindah ?? 0;
  const tersembunyi = pilih.size - bisaDipilih.filter((i) => pilih.has(i.sampel_id)).length;
  const labelPetugas = (p: Petugas) =>
    `${p.nama} (${LABEL_STATUS[p.status_tugas ?? ""] ?? p.status_tugas ?? "-"}, ${p.jumlah} sampel)${p.nama_pengawas ? `, pengawas ${p.nama_pengawas}` : ""}`;

  const jumlahSaring = [jenis, kec, desa, sls].filter(Boolean).length;

  /** S15: pilihan dipertahankan saat saringan/pencarian berganti; jumlah yang tersembunyi ditampilkan dan disebut saat konfirmasi. */
  function saring(setel: (v: string) => void, nilai: string) {
    setel(nilai);
    setBatas(PER_HALAMAN);
  }

  /** "Pilih semua" hanya menambah/melepas yang sedang tampil. */
  function pilihSemuaTampil() {
    setPilih((lama) => {
      const baru = new Set(lama);
      for (const i of bisaDipilih) {
        if (semuaTerpilih) baru.delete(i.sampel_id);
        else baru.add(i.sampel_id);
      }
      return baru;
    });
  }

  function centang(id: string) {
    setPilih((lama) => {
      const baru = new Set(lama);
      if (!baru.delete(id)) baru.add(id);
      return baru;
    });
  }

  async function pindahkan() {
    const p = data?.petugas.find((x) => x.tugas_id === tujuan);
    if (!data || !p || pilih.size === 0) return;
    const realokasi = data.items.filter((i) => pilih.has(i.sampel_id) && i.tugas_id && i.tugas_id !== tujuan).length;
    const tanya = `Pindahkan ${pilih.size} sampel ke ${p.nama}?${realokasi ? ` ${realokasi} di antaranya diambil dari petugas lain.` : ""}${tersembunyi ? ` ${tersembunyi} di antaranya tidak tampil pada saringan sekarang.` : ""}`;
    if (!(await konfirmasi({ judul: tanya, labelYa: "Pindahkan" }))) return;
    setKirim(true);
    setGalat(null);
    setInfo(null);
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tugas_id: tujuan, sampel_ids: Array.from(pilih) }),
      });
      const j = await res.json().catch(() => null);
      if (!res.ok || !j?.ok) {
        setGalat(j?.error ?? "Gagal memindahkan sampel.");
      } else {
        const lain = [
          j.sudah_di_tujuan ? `${j.sudah_di_tujuan} sudah milik petugas itu` : "",
          j.terkunci ? `${j.terkunci} terkunci` : "",
          j.tidak_ditemukan ? `${j.tidak_ditemukan} tidak ditemukan` : "",
        ].filter(Boolean);
        toast(`${j.dipindah} sampel dipindahkan ke ${p.nama}`);
        if (lain.length) setInfo(`Dilewati: ${lain.join(", ")}.`);
      }
    } catch {
      setGalat("Koneksi terputus. Periksa daftar sebelum mencoba lagi.");
    }
    // Muat ulang juga saat gagal: sebagian sampel mungkin sudah pindah.
    setBerubah(true);
    setPilih(new Set());
    await muatData();
    setKirim(false);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 sm:p-4">
      <div role="dialog" aria-modal="true" aria-label="Alokasi sampel" className="flex h-full w-full max-w-3xl flex-col bg-white sm:h-auto sm:max-h-full sm:rounded-xl bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
          <h3 className="text-base font-semibold text-slate-800">Alokasi sampel</h3>
          <button type="button" autoFocus onClick={tutup} disabled={kirim} className="rounded-lg border border-slate-300 px-3 py-1 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-50">
            Tutup
          </button>
        </div>

        <div className="grid gap-2 px-4 pt-3 sm:grid-cols-3">
          <div className="text-xs text-slate-600 sm:col-span-3">
            Pemilik saat ini
            <PilihCari
              label="Pemilik saat ini"
              value={pemilik}
              onChange={(v) => saring(setPemilik, v)}
              disabled={kirim}
              className={KELAS_PILIH}
              opsi={[
                { value: "", label: "Semua" },
                { value: BELUM_ADA, label: "Belum dialokasikan" },
                ...(data?.petugas.filter((p) => p.bisa_menerima || p.jumlah > 0).map((p) => ({ value: p.tugas_id, label: labelPetugas(p) })) ?? []),
              ]}
            />
          </div>
          <input type="search" value={cari} onChange={(e) => saring(setCari, e.target.value)} disabled={kirim} placeholder="Cari nama responden" aria-label="Cari nama responden" className={`${KELAS_PILIH} min-h-11 sm:col-span-3 sm:min-h-9`} />
          <details className="sm:col-span-3" open={!!awal?.jenis || undefined}>
            <summary className="flex min-h-11 cursor-pointer items-center text-sm text-blue-700 sm:min-h-8">Filter jenis dan wilayah{jumlahSaring ? ` (${jumlahSaring})` : ""}</summary>
            <div className="grid max-h-48 gap-2 overflow-y-auto sm:grid-cols-3">
          <label className="text-xs text-slate-600 sm:col-span-3">
            Jenis sampel
            <select value={jenis} onChange={(e) => saring(setJenis, e.target.value)} disabled={kirim} className={KELAS_PILIH}>
              <option value="">Utama dan cadangan</option>
              <option value="UTAMA">Utama</option>
              <option value="CADANGAN">Cadangan</option>
            </select>
          </label>
          <label className="text-xs text-slate-600">
            Kecamatan
            <select
              value={kec}
              onChange={(e) => {
                saring(setKec, e.target.value);
                setDesa("");
                setSls("");
              }}
              disabled={kirim}
              className={KELAS_PILIH}
            >
              <option value="">Semua kecamatan</option>
              {daftarKec.map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs text-slate-600">
            Desa
            <select
              value={desa}
              onChange={(e) => {
                saring(setDesa, e.target.value);
                setSls("");
              }}
              disabled={kirim || !kec}
              className={KELAS_PILIH}
            >
              <option value="">Semua desa</option>
              {daftarDesa.map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs text-slate-600">
            SLS
            <select value={sls} onChange={(e) => saring(setSls, e.target.value)} disabled={kirim || !desa} className={KELAS_PILIH}>
              <option value="">Semua SLS</option>
              {daftarSls.map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
          </label>
            </div>
          </details>
        </div>

        <label className="mx-4 mt-3 flex items-center gap-2 border-b border-slate-200 pb-2 text-sm text-slate-700">
          <input
            type="checkbox"
            checked={semuaTerpilih}
            disabled={kirim || bisaDipilih.length === 0}
            onChange={pilihSemuaTampil}
          />
          Pilih semua hasil saring ({bisaDipilih.length} bisa dipindah dari {tampil.length})
        </label>

        <div className="min-h-32 flex-1 overflow-y-auto px-4">
          {muat && !data && <MemuatPanel nama="daftar sampel" />}
          {galatMuat && (
            <div className="py-3">
              <KeadaanGagal pesan={galatMuat} onCobaLagi={() => void muatData()} />
            </div>
          )}
          {data && tampil.length === 0 && <p className="py-3 text-sm text-slate-500">Tidak ada sampel pada saringan ini.</p>}
          <ul>
            {tampil.slice(0, batas).map((i) => (
              <li key={i.sampel_id} className="border-b border-slate-100">
                <label className={`flex items-start gap-2 py-2 ${i.alasan_kunci ? "text-slate-400" : "cursor-pointer text-slate-800"}`}>
                  <input type="checkbox" className="mt-1" checked={pilih.has(i.sampel_id)} disabled={kirim || !!i.alasan_kunci} onChange={() => centang(i.sampel_id)} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium">{i.nama_responden}</span>
                    <span className="block text-xs">
                      {[i.jenis_sampel === "CADANGAN" ? "Cadangan" : "Utama", i.nks && `NKS ${i.nks}`, i.no_urut_ruta && `ruta ${i.no_urut_ruta}`, i.alamat].filter(Boolean).join(", ")}
                    </span>
                    <span className="block text-xs">{`${labelKec(i)} / ${labelDesa(i)} / ${labelSls(i)}`}</span>
                  </span>
                  <span className="max-w-[35%] text-right text-xs">
                    <span className="block">{i.tugas_id ? namaPemilik.get(i.tugas_id) ?? "Petugas lain" : "Belum dialokasikan"}</span>
                    {i.alasan_kunci && <span className="block text-amber-700">{i.alasan_kunci}</span>}
                  </span>
                </label>
              </li>
            ))}
          </ul>
          {tampil.length > batas && (
            <button type="button" onClick={() => setBatas(batas + PER_HALAMAN)} className="my-2 text-sm text-blue-700 hover:underline">
              Tampilkan lebih banyak ({tampil.length - batas} lagi)
            </button>
          )}
        </div>

        <div className="space-y-2 border-t border-slate-200 px-4 py-3">
          {galat && <p className="rounded-lg bg-red-50 p-2 text-sm text-red-700">{galat}</p>}
          {info && <p className="rounded-lg bg-emerald-50 p-2 text-sm text-emerald-800">{info}</p>}
          {data?.arsip && <p className="text-xs text-slate-500">Kegiatan diarsipkan, alokasi tidak bisa diubah.</p>}
          {pilih.size > maks && maks > 0 && <p className="text-xs text-amber-700">Maksimal {maks} sampel sekali pindah. Kurangi pilihan.</p>}
          {pilih.size > 0 && (
            <p className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
              <span>
                {pilih.size} terpilih{tersembunyi ? `, ${tersembunyi} di antaranya tidak tampil pada saringan ini` : ""}.
              </span>
              <button type="button" onClick={() => setPilih(new Set())} disabled={kirim} className="min-h-11 font-medium text-blue-700 underline sm:min-h-0">
                Kosongkan pilihan
              </button>
            </p>
          )}
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
            <div className="min-w-0 flex-1 text-xs text-slate-600">
              Pindahkan ke
              <PilihCari
                keAtas
                label="Pindahkan ke pencacah"
                value={tujuan}
                onChange={setTujuan}
                disabled={kirim}
                className={KELAS_PILIH}
                opsi={data?.petugas.filter((p) => p.bisa_menerima).map((p) => ({ value: p.tugas_id, label: labelPetugas(p) })) ?? []}
              />
            </div>
            <TombolProses type="button" sibuk={kirim} teksSibuk="Memindahkan…" onClick={() => void pindahkan()} disabled={muat || !tujuan || pilih.size === 0 || pilih.size > maks || !!data?.arsip}>
              Pindahkan {pilih.size} sampel
            </TombolProses>
          </div>
        </div>
      </div>
    </div>
  );
}
