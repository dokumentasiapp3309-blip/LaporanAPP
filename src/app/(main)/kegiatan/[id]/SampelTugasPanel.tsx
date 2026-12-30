"use client";

import Link from "next/link";
import MenuAksi, { type Aksi } from "@/components/MenuAksi";
import { konfirmasi, toast, TombolProses, Skeleton, MemuatPanel } from "@/components/umpan-balik";
import { Fragment, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { NAMA_STATUS_SAMPEL, bisaBatalGanti, bisaDiganti, type HitungSampel } from "@/lib/sampel-status";
import SampelFotoPanel from "./SampelFotoPanel";
import AntreanPengalihanPanel from "./AntreanPengalihanPanel";
import { KeadaanGagal, Segmen } from "@/components/ui";
import { hapusPenandaHabis, labelTitipan, punyaPenandaHabis } from "@/lib/sampel-alih";

/**
 * P5.1 — Panel sampel di tab Tahap 3 (hanya Lapangan).
 * 16.4: bertingkat Pengawas > Petugas > Sub SLS (GET ?lihat=pohon); sampel dimuat saat Sub SLS dibuka (?lihat=tugas&tugas=&sls=&desa=).
 * 16.2: mode PANTAU. Status Berhasil/Non-respon dan foto diisi petugas di tampilan HP; di sini foto hanya dilihat.
 * Pengelola tetap bisa mengganti UTAMA dengan CADANGAN (dan membatalkannya); Pengawas hanya melihat binaannya.
 * Pengelola yang boleh mengubah kegiatan punya tombol wajib/tidak wajib foto (modal konfirmasi, PUT kegiatan).
 * `onUbah` dipanggil setelah perubahan agar progres dimuat ulang. Render null bila tidak berhak (403/404/409).
 * P5.4c: mode GLOBAL_KAB: antrean "Perlu pengalihan" (`AntreanPengalihanPanel`, pengelola/Pengawas), label "Titipan dari ...", slot dialihkan; penanda `[CADANGAN HABIS]` disembunyikan dari catatan.
 */

interface Item {
  sampel_id: string;
  jenis_sampel: string;
  status_sampel: string;
  menggantikan_sampel_id: string | null;
  nama_responden: string;
  alamat: string | null;
  keterangan: string | null;
  nks: string | null;
  no_urut_ruta: string | null;
  nama_kec: string;
  nama_desa: string;
  alasan_non_respon: string | null;
  catatan_petugas: string | null;
  bisa_ubah: boolean;
  diganti_oleh: string | null;
  pengganti_untuk: string | null;
  /** P5.4b: nama petugas asal (cadangan titipan) / nama pemilik pengganti (utama yang slotnya dialihkan). */
  titipan_dari?: string | null;
  dialihkan_ke?: string | null;
  bisa_batal_alih?: boolean;
  /** P5.2: jumlah foto sampel. */
  jumlah_foto: number;
}
interface DataDaftar {
  kegiatan: { wajib_foto_sampel: boolean };
  peran: { pengelola: boolean; petugas: boolean; pengawas: boolean; viewer?: boolean; supervisi?: boolean };
  lihat_semua: boolean;
  arsip: boolean;
  bisa_ubah_kegiatan: boolean;
  ringkasan: { total: number; utama: number; ditangani: number; persen_ditangani: number; per_status: Record<string, number>; cadangan_sisa: number };
  items: Item[];
  total: number;
  page: number;
  pageSize: number;
}
interface Cadangan {
  sampel_id: string;
  nama_responden: string;
  alamat: string | null;
  nks: string | null;
  no_urut_ruta: string | null;
  nama_kec: string;
  nama_desa: string;
  sama_desa: boolean;
  sama_kec: boolean;
}
type JenisForm = "GANTI" | "FOTO";
interface Form {
  id: string;
  jenis: JenisForm;
  alasan: string;
  cadId: string;
  cadangan: Cadangan[] | null;
  muatCad: boolean;
  /** Galat memuat daftar cadangan (terpisah dari galat simpan). */
  galatCad: string | null;
  cadCari: string;
  cadTotal: number;
  galat: string | null;
}

const CARD = "rounded-xl border border-gray-200 bg-white p-4 sm:p-5 shadow-sm";
const INPUT =
  "rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-sm text-gray-900 placeholder:text-gray-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20";

const WARNA_STATUS: Record<string, string> = {
  BELUM: "bg-slate-100 text-slate-700",
  BERHASIL: "bg-emerald-100 text-emerald-800",
  NON_RESPON: "bg-amber-100 text-amber-800",
  DIGANTI: "bg-purple-100 text-purple-800",
  TIDAK_DIGUNAKAN: "bg-slate-100 text-slate-500",
};

interface SlsPohon {
  id: string | null;
  nama: string;
  desa_id: string;
  nama_desa: string;
  nama_kec: string;
  hitung: HitungSampel;
}
interface PetugasPohon {
  id: string | null;
  nama: string;
  /** Daftar tugas_id dipisah koma, atau "tanpa". */
  tugas: string;
  hitung: HitungSampel;
  sls: SlsPohon[];
}
interface DataPohon {
  total: HitungSampel;
  cocok: HitungSampel;
  items: { id: string | null; nama: string; hitung: HitungSampel; petugas: PetugasPohon[] }[];
}

/** Bila hasil saringan sebanyak ini atau kurang, semua tingkat langsung terbuka. */
const BATAS_BUKA_OTOMATIS = 30;
/** Sub SLS (tiap satu mengirim permintaan) hanya dibuka otomatis bila jumlahnya sedikit. */
const BATAS_SLS_OTOMATIS = 5;

function Hitungan({ h }: { h: HitungSampel }) {
  const lencana: [string, number, string, boolean][] = [
    ["Berhasil", h.berhasil, WARNA_STATUS.BERHASIL, false],
    ["Non-respon", h.non_respon, WARNA_STATUS.NON_RESPON, false],
    ["Belum", h.belum, WARNA_STATUS.BELUM, false],
    ["Diganti", h.diganti, WARNA_STATUS.DIGANTI, false],
    ["Tidak digunakan", h.tidak_digunakan, WARNA_STATUS.TIDAK_DIGUNAKAN, false],
    ["Cadangan sisa", h.cadangan, "bg-white text-slate-500 ring-1 ring-slate-200", false],
  ];
  return (
    <span className="mt-1 flex flex-wrap items-center gap-1 text-xs font-medium">
      <span className={`mr-1 font-semibold ${h.belum ? "text-slate-700" : "text-green-700"}`}>
        {h.belum ? "" : "✓ "}
        {h.berhasil + h.non_respon} dari {h.berhasil + h.non_respon + h.belum} selesai
      </span>
      {lencana
        .filter(([, n, , selalu]) => selalu || n > 0)
        .map(([nama, n, warna]) => (
          <span key={nama} className={`rounded-full px-2 py-0.5 ${warna}`}>
            {nama} {n}
          </span>
        ))}
    </span>
  );
}

/** Satu baris pohon yang bisa dilipat; isi baru dirender saat terbuka. */
function Lipatan({ judul, hitung, terbuka, onKlik, kelas, children }: { judul: ReactNode; hitung: HitungSampel; terbuka: boolean; onKlik: () => void; kelas: string; children: () => ReactNode }) {
  return (
    <div className={kelas}>
      <button type="button" onClick={onKlik} aria-expanded={terbuka} className="flex min-h-11 w-full items-start gap-2 px-2 py-2.5 text-left hover:bg-blue-50 hover:shadow-[inset_4px_0_0_var(--color-blue-600)]">
        <span className={`mt-0.5 text-gray-400 transition-transform ${terbuka ? "rotate-90" : ""}`} aria-hidden="true">
          ›
        </span>
        <span className="min-w-0 flex-1">
          {judul}
          <Hitungan h={hitung} />
        </span>
      </button>
      {terbuka && <div className="ml-3 border-l-2 border-gray-200 pl-1 sm:pl-3">{children()}</div>}
    </div>
  );
}

/** Sampel satu Sub SLS (dimuat saat dibuka; dimuat ulang bila `versi` berubah). */
type ItemTabel = Item & { id_sub_sls: string | null; pengawas_kunci: string; pengawas_nama: string; petugas_kunci: string; petugas_nama: string; nama_sls: string };

/** Jumlah baris yang digabung mulai dari baris ke-n (0 = sudah tercakup sel di atasnya). */
function rentang(items: ItemTabel[], n: number, kunci: (i: ItemTabel) => string, terbuka: string | null) {
  if (n > 0 && kunci(items[n - 1]) === kunci(items[n])) return 0;
  let r = 0;
  for (let k = n; k < items.length && kunci(items[k]) === kunci(items[n]); k++) r += items[k].sampel_id === terbuka ? 2 : 1;
  return r;
}

/** Tampilan seperti pivot: Pengawas, Petugas, Kecamatan, Desa, dan SLS digabung; dua kolom pertama dibekukan. */
function TabelSampel({ url, versi, render }: { url: string; versi: number; render: (i: Item) => ReactNode }) {
  const [hasil, setHasil] = useState<{ items: ItemTabel[]; total: number; pageSize: number } | null>(null);
  const [galat, setGalat] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [ulang, setUlang] = useState(0);
  const [terbuka, setTerbuka] = useState<string | null>(null);

  useEffect(() => {
    let batal = false;
    (async () => {
      try {
        const res = await fetch(`${url}&page=${page}`, { cache: "no-store" });
        const j = await res.json().catch(() => null);
        if (batal) return;
        if (!res.ok || !j) return setGalat(j?.error ?? "Gagal memuat sampel.");
        setHasil(j);
        setGalat(null);
      } catch {
        if (!batal) setGalat("Gagal memuat sampel.");
      }
    })();
    return () => {
      batal = true;
    };
  }, [url, page, versi, ulang]);

  const halaman = hasil ? Math.max(1, Math.ceil(hasil.total / hasil.pageSize)) : 1;
  useEffect(() => {
    if (page > halaman) setPage(halaman);
  }, [page, halaman]);

  if (galat) return <div className="mt-3"><KeadaanGagal pesan={galat} onCobaLagi={() => { setGalat(null); setUlang((u) => u + 1); }} /></div>;
  if (!hasil) return <MemuatPanel nama="sampel" />;

  const items = hasil.items;
  const th = "border-b border-r border-slate-200 bg-slate-100 px-3 py-2 text-left font-semibold";
  const td = "border-b border-r border-slate-200 px-3 py-2 align-top";
  const beku1 = "sm:sticky sm:left-0 sm:w-40 sm:min-w-40 sm:max-w-40";
  const beku2 = "sm:sticky sm:left-40 sm:w-40 sm:min-w-40 sm:max-w-40 sm:shadow-[4px_0_6px_-4px_rgba(0,0,0,0.2)]";
  const kPg = (i: ItemTabel) => i.pengawas_kunci;
  const kPt = (i: ItemTabel) => `${kPg(i)}/${i.petugas_kunci}`;
  const kKec = (i: ItemTabel) => `${kPt(i)}/${i.nama_kec}`;
  const kDesa = (i: ItemTabel) => `${kKec(i)}/${i.nama_desa}`;
  const kSls = (i: ItemTabel) => `${kDesa(i)}/${i.id_sub_sls ?? ""}`;

  return (
    <div className="mt-3">
      <div className="max-h-[70vh] overflow-auto rounded-lg border border-slate-200">
        <table className="w-full border-separate border-spacing-0 text-sm">
          <thead className="sticky top-0 z-20 text-xs text-slate-600">
            <tr>
              <th className={`${th} ${beku1} z-10`}>Pengawas</th>
              <th className={`${th} ${beku2} z-10`}>Petugas</th>
              {["Kecamatan", "Desa", "SLS", "Nama sampel", "Status", "Jenis", "NKS / No", "Alamat", "Foto", "Keterangan"].map((h) => (
                <th key={h} className={`${th} whitespace-nowrap`}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody className="text-slate-700">
            {items.map((i, n) => {
              const sel = (kunci: (x: ItemTabel) => string, isi: ReactNode, kelas = "") => {
                const r = rentang(items, n, kunci, terbuka);
                return r ? <td rowSpan={r} className={`${td} bg-white ${kelas}`}>{isi}</td> : null;
              };
              const ket = [
                i.diganti_oleh && `Diganti oleh ${i.diganti_oleh}`,
                i.pengganti_untuk && `Pengganti ${i.pengganti_untuk}`,
                i.dialihkan_ke && `Dialihkan ke ${i.dialihkan_ke}`,
                i.titipan_dari && `Titipan dari ${i.titipan_dari}`,
              ].filter(Boolean).join("; ");
              const buka = terbuka === i.sampel_id;
              return (
                <Fragment key={i.sampel_id}>
                  <tr>
                    {sel(kPg, i.pengawas_nama, `${beku1} z-10 font-semibold text-slate-900`)}
                    {sel(kPt, i.petugas_nama || "Tanpa pemilik", `${beku2} z-10 font-medium text-slate-900`)}
                    {sel(kKec, i.nama_kec)}
                    {sel(kDesa, i.nama_desa)}
                    {sel(kSls, i.id_sub_sls ? `${i.id_sub_sls.slice(10, 14)}-${i.id_sub_sls.slice(14)}${i.nama_sls ? ` ${i.nama_sls}` : ""}` : "-", "min-w-40")}
                    <td className={`${td} min-w-44`}>
                      <button type="button" aria-expanded={buka} onClick={() => setTerbuka(buka ? null : i.sampel_id)} className="min-h-8 text-left font-medium text-blue-700 hover:underline">
                        {i.nama_responden}
                      </button>
                    </td>
                    <td className={`${td} whitespace-nowrap`}>
                      <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${WARNA_STATUS[i.status_sampel as keyof typeof WARNA_STATUS] ?? ""}`}>
                        {NAMA_STATUS_SAMPEL[i.status_sampel] ?? i.status_sampel}
                      </span>
                    </td>
                    <td className={`${td} whitespace-nowrap`}>{i.jenis_sampel === "UTAMA" ? "Utama" : "Cadangan"}</td>
                    <td className={`${td} whitespace-nowrap`}>{[i.nks, i.no_urut_ruta].filter(Boolean).join(" / ") || "-"}</td>
                    <td className={`${td} min-w-48`}>{i.alamat || "-"}</td>
                    <td className={`${td} tabular-nums`}>{i.jumlah_foto || "-"}</td>
                    <td className={`${td} min-w-48`}>{ket || "-"}</td>
                  </tr>
                  {buka && (
                    <tr>
                      <td colSpan={10} className="border-b border-slate-200 bg-blue-50 p-2">
                        <ul className="max-w-2xl sm:sticky sm:left-[21rem]">{render(i)}</ul>
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
        <span>
          {items.length ? `${(page - 1) * hasil.pageSize + 1}-${(page - 1) * hasil.pageSize + items.length} dari ${hasil.total} sampel. Klik nama untuk foto dan tindakan.` : "Tidak ada sampel yang cocok."}
        </span>
        {halaman > 1 && (
          <span className="flex gap-2">
            <button type="button" className="ui-btn ui-btn-sekunder" disabled={page <= 1} onClick={() => setPage(page - 1)}>Sebelumnya</button>
            <button type="button" className="ui-btn ui-btn-sekunder" disabled={page >= halaman} onClick={() => setPage(page + 1)}>Berikutnya</button>
          </span>
        )}
      </div>
    </div>
  );
}

function DaftarSampelSls({ url, versi, render }: { url: string; versi: number; render: (i: Item) => ReactNode }) {
  const [hasil, setHasil] = useState<{ items: Item[]; total: number; pageSize: number } | null>(null);
  const [galat, setGalat] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [ulang, setUlang] = useState(0);

  useEffect(() => {
    let batal = false;
    (async () => {
      try {
        const res = await fetch(`${url}&page=${page}`, { cache: "no-store" });
        const j = await res.json().catch(() => null);
        if (batal) return;
        if (!res.ok || !j) return setGalat(j?.error ?? "Gagal memuat sampel.");
        setHasil(j);
        setGalat(null);
      } catch {
        if (!batal) setGalat("Gagal memuat sampel.");
      }
    })();
    return () => {
      batal = true;
    };
  }, [url, page, versi, ulang]);

  const halaman = hasil ? Math.max(1, Math.ceil(hasil.total / hasil.pageSize)) : 1;
  // Jumlah sampel berkurang setelah perubahan: mundur ke halaman yang masih ada.
  useEffect(() => {
    if (page > halaman) setPage(halaman);
  }, [page, halaman]);

  return (
    <>
      {galat && (
        <KeadaanGagal
          pesan={galat}
          onCobaLagi={() => {
            setGalat(null);
            setUlang((u) => u + 1);
          }}
        />
      )}
      {!hasil && !galat && <MemuatPanel nama="sampel" />}
      {hasil && <ul className="space-y-2">{hasil.items.map(render)}</ul>}
      {halaman > 1 && (
        <div className="flex items-center justify-between gap-2 text-xs text-gray-600">
          <span>
            Halaman {page} / {halaman}
          </span>
          <span className="flex gap-2">
            <button type="button" disabled={page <= 1} onClick={() => setPage(page - 1)} className="rounded-lg border border-gray-300 bg-white px-3 py-1.5 font-medium disabled:opacity-50">
              Sebelumnya
            </button>
            <button type="button" disabled={page >= halaman} onClick={() => setPage(page + 1)} className="rounded-lg border border-gray-300 bg-white px-3 py-1.5 font-medium disabled:opacity-50">
              Berikutnya
            </button>
          </span>
        </div>
      )}
    </>
  );
}

export default function SampelTugasPanel({ kegiatanId, onUbah, versi: versiLuar = 0 }: { kegiatanId: string; onUbah?: () => void; versi?: number }) {
  const base = `/api/kegiatan/${kegiatanId}/sampel`;
  const [data, setData] = useState<DataDaftar | null>(null);
  const [sembunyi, setSembunyi] = useState(false);
  const [muat, setMuat] = useState(true);
  const [pesanGalat, setPesanGalat] = useState<string | null>(null);
  const [galatMuat, setGalatMuat] = useState<string | null>(null);
  const urutanMuat = useRef(0);
  const urutanCad = useRef(0);
  const [status, setStatus] = useState("");
  const [jenis, setJenis] = useState("");
  const [qInput, setQInput] = useState("");
  const [q, setQ] = useState("");
  const [tampilan, setTampilan] = useState<"tabel" | "kelompok">("tabel");
  const [pohon, setPohon] = useState<DataPohon | null>(null);
  const [dibalik, setDibalik] = useState<Set<string>>(new Set()); // simpul yang dibalik dari keadaan bawaan (buka/tutup)
  const [form, setForm] = useState<Form | null>(null);
  const [kirim, setKirim] = useState(false);
  const [konfFoto, setKonfFoto] = useState<boolean | null>(null); // nilai wajib foto yang akan disimpan
  const [galatKonf, setGalatKonf] = useState<string | null>(null);
  const [versi, setVersi] = useState(0);

  const muatData = useCallback(async () => {
    const urutan = ++urutanMuat.current; // S15: jawaban permintaan lama diabaikan
    setMuat(true);
    try {
      const p = new URLSearchParams({ lihat: "pohon" });
      if (status) p.set("status", status);
      if (jenis) p.set("jenis", jenis);
      if (q) p.set("q", q);
      // lihat=tugas (1 baris) dipakai untuk peran, hak, dan ringkasan seluruh kegiatan.
      const [rInfo, rPohon] = await Promise.all([fetch(`${base}?lihat=tugas&pageSize=1`, { cache: "no-store" }), fetch(`${base}?${p.toString()}`, { cache: "no-store" })]);
      if (urutan !== urutanMuat.current) return;
      if ([403, 404, 409].includes(rInfo.status)) {
        setSembunyi(true);
        return;
      }
      const [info, isi] = await Promise.all([rInfo.json().catch(() => null), rPohon.json().catch(() => null)]);
      if (urutan !== urutanMuat.current) return;
      if (!rInfo.ok || !rPohon.ok) {
        setGalatMuat(info?.error ?? isi?.error ?? "Gagal memuat daftar sampel.");
        return;
      }
      setSembunyi(false);
      setData(info as DataDaftar);
      setPohon(isi as DataPohon);
      setGalatMuat(null);
    } catch {
      if (urutan === urutanMuat.current) setGalatMuat("Gagal memuat daftar sampel.");
    } finally {
      if (urutan === urutanMuat.current) setMuat(false);
    }
  }, [base, status, jenis, q]);

  useEffect(() => {
    void muatData();
  }, [muatData, versi, versiLuar]);

  // Pencarian jalan sendiri setelah berhenti mengetik.
  useEffect(() => {
    const t = setTimeout(() => setQ(qInput.trim()), 400);
    return () => clearTimeout(t);
  }, [qInput]);

  // Saringan berubah: kembalikan buka/tutup ke bawaan.
  useEffect(() => {
    setDibalik(new Set());
  }, [status, jenis, q]);

  async function patch(body: Record<string, unknown>): Promise<string | null> {
    try {
      const res = await fetch(base, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const j = await res.json().catch(() => null);
      if (!res.ok || !j?.ok) return j?.error ?? "Perubahan gagal disimpan.";
      return null;
    } catch {
      return "Perubahan gagal. Periksa koneksi lalu coba lagi.";
    }
  }

  async function selesai(pesan: string) {
    setForm(null);
    setPesanGalat(null);
    toast(pesan);
    setVersi((v) => v + 1); // memicu muat ulang memakai saringan yang sedang dipilih
    onUbah?.();
  }

  async function batalGanti(i: Item) {
    if (!(await konfirmasi({ judul: `Batalkan penggantian "${i.nama_responden}"?`, pesan: "Sampel cadangan dikembalikan ke daftar cadangan.", labelYa: "Batalkan ganti" }))) return;
    setKirim(true);
    const err = await patch({ aksi: "BATAL_GANTI", utama_id: i.sampel_id });
    setKirim(false);
    if (err) setPesanGalat(err);
    else await selesai("Penggantian dibatalkan.");
  }

  function bukaForm(i: Item, jenisForm: JenisForm) {
    setPesanGalat(null);
    setForm({
      id: i.sampel_id,
      jenis: jenisForm,
      alasan: "",
      cadId: "",
      cadangan: null,
      muatCad: jenisForm === "GANTI",
      galatCad: null,
      cadCari: "",
      cadTotal: 0,
      galat: null,
    });
    if (jenisForm === "GANTI") void muatCadangan(i.sampel_id, "");
  }

  async function muatCadangan(utamaId: string, cari: string) {
    const urutan = ++urutanCad.current;
    setForm((f) => (f && f.id === utamaId ? { ...f, muatCad: true, galatCad: null } : f));
    let items: Cadangan[] | null = null;
    let total = 0;
    let galatCad: string | null = null;
    try {
      const p = new URLSearchParams({ lihat: "cadangan", utama: utamaId });
      if (cari.trim()) p.set("q", cari.trim());
      const res = await fetch(`${base}?${p.toString()}`, { cache: "no-store" });
      const j = await res.json().catch(() => null);
      if (res.ok && j?.items) {
        items = j.items as Cadangan[];
        total = Number(j.total ?? j.items.length);
      } else galatCad = j?.error ?? "Gagal memuat cadangan.";
    } catch {
      galatCad = "Gagal memuat cadangan.";
    }
    if (urutan !== urutanCad.current) return;
    setForm((f) =>
      f && f.id === utamaId
        ? { ...f, muatCad: false, cadangan: items, cadTotal: total, galatCad, cadId: items?.some((c) => c.sampel_id === f.cadId) ? f.cadId : "" }
        : f,
    );
  }

  // Pencarian cadangan jalan setelah berhenti mengetik; pembukaan form sudah memuat sendiri.
  const cadCariTerakhir = useRef("");
  const idForm = form?.jenis === "GANTI" ? form.id : null;
  const cadCari = form?.cadCari ?? "";
  useEffect(() => {
    cadCariTerakhir.current = "";
  }, [idForm]);
  useEffect(() => {
    if (!idForm || cadCari === cadCariTerakhir.current) return;
    const t = setTimeout(() => {
      cadCariTerakhir.current = cadCari;
      void muatCadangan(idForm, cadCari);
    }, 400);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idForm, cadCari]);

  async function simpanForm() {
    if (!form || form.jenis !== "GANTI") return;
    const f = form;
    if (!f.cadId) return setForm({ ...f, galat: "Pilih sampel cadangan pengganti." });
    if (!f.alasan.trim()) return setForm({ ...f, galat: "Alasan penggantian wajib diisi." });
    setKirim(true);
    setForm({ ...f, galat: null });
    const err = await patch({ aksi: "GANTI", utama_id: f.id, cadangan_id: f.cadId, alasan: f.alasan });
    setKirim(false);
    if (err) setForm((x) => (x ? { ...x, galat: err } : x));
    else await selesai("Sampel berhasil diganti dengan cadangan.");
  }

  async function simpanWajibFoto(wajib: boolean) {
    setKirim(true);
    setGalatKonf(null);
    let err: string | null = null;
    try {
      const res = await fetch(`/api/kegiatan/${kegiatanId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ wajib_foto_sampel: wajib }),
      });
      if (!res.ok) err = (await res.json().catch(() => null))?.error ?? "Pengaturan gagal disimpan.";
    } catch {
      err = "Pengaturan gagal disimpan. Periksa koneksi lalu coba lagi.";
    }
    setKirim(false);
    if (err) return setGalatKonf(err);
    setKonfFoto(null);
    await selesai(wajib ? "Foto sampel sekarang wajib." : "Foto sampel sekarang tidak wajib.");
  }

  if (sembunyi) return null;
  const r = data?.ringkasan;
  // Supervisi/Viewer non-pengelola hanya-lihat (server menolak PATCH), walau punya baris penugasan.
  const hanyaLihat = !!data && !data.peran.pengelola && (!!data.peran.supervisi || !!data.peran.viewer || !data.peran.petugas);
  const pengawasSaja = !!data && data.peran.pengawas && !data.peran.supervisi && !data.peran.viewer;
  const judul = !data || data.lihat_semua ? "Sampel Lapangan" : !data.peran.pengawas ? "Sampel Saya" : data.peran.petugas ? "Sampel Saya & Binaan" : "Sampel Binaan";

  const adaSaringan = !!(status || jenis || q);
  const bukaSemua = adaSaringan && !!pohon && pohon.cocok.total <= BATAS_BUKA_OTOMATIS;
  const jumlahSls = pohon ? pohon.items.reduce((n, pg) => n + pg.petugas.reduce((m, pt) => m + pt.sls.length, 0), 0) : 0;
  const bukaSls = bukaSemua && jumlahSls <= BATAS_SLS_OTOMATIS;
  const terbukaSls = (k: string) => bukaSls !== dibalik.has(k);
  // Bawaan: tertutup (atau terbuka bila hasil saringan sedikit); satu-satunya pengawas juga langsung terbuka.
  const terbuka = (k: string) => (bukaSemua || (pohon?.items.length === 1 && !k.includes("/"))) !== dibalik.has(k);
  const balik = (k: string) =>
    setDibalik((lama) => {
      const baru = new Set(lama);
      if (!baru.delete(k)) baru.add(k);
      return baru;
    });

  const renderSampel = (i: Item) => {
    const aktif = form?.id === i.sampel_id ? form : null;
    const nFoto = i.jumlah_foto ?? 0;
    return (
            <li key={i.sampel_id} className="border-b border-gray-100 px-2 py-3">
              <div className="flex flex-wrap items-start justify-between gap-2.5">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-sm font-semibold text-gray-900">{i.nama_responden}</span>
                    <span
                      className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${
                        i.jenis_sampel === "UTAMA" ? "bg-blue-100 text-blue-800" : "bg-slate-200 text-slate-700"
                      }`}
                    >
                      {i.jenis_sampel === "UTAMA" ? "Utama" : "Cadangan"}
                    </span>
                    <span className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${WARNA_STATUS[i.status_sampel] ?? "bg-slate-100 text-slate-700"}`}>
                      {NAMA_STATUS_SAMPEL[i.status_sampel] ?? i.status_sampel}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-gray-500">
                    {[i.alamat, i.nama_desa, i.nama_kec].filter(Boolean).join(", ") || "-"}
                    {i.nks ? ` · NKS ${i.nks}` : ""}
                    {i.no_urut_ruta ? ` · Ruta ${i.no_urut_ruta}` : ""}
                  </p>
                  {i.diganti_oleh && <p className="mt-0.5 text-xs text-purple-700">Diganti oleh cadangan: {i.diganti_oleh}</p>}
                  {i.pengganti_untuk && <p className="mt-0.5 text-xs text-purple-700">Pengganti untuk: {i.pengganti_untuk}</p>}
                  {i.alasan_non_respon && <p className="mt-0.5 text-xs text-amber-700">Alasan: {i.alasan_non_respon}</p>}
                  {i.titipan_dari && <p className="mt-0.5 text-xs font-medium text-indigo-700">{labelTitipan(i.titipan_dari)}</p>}
                  {i.dialihkan_ke && <p className="mt-0.5 text-xs text-purple-700">Slot dialihkan ke cadangan milik: {i.dialihkan_ke}</p>}
                  {punyaPenandaHabis(i.catatan_petugas) && <p className="mt-0.5 text-xs font-medium text-red-700">Petugas menandai cadangannya habis.</p>}
                  {hapusPenandaHabis(i.catatan_petugas) && <p className="mt-0.5 text-xs text-gray-600">Catatan: {hapusPenandaHabis(i.catatan_petugas)}</p>}
                  {i.keterangan && <p className="mt-0.5 text-xs text-gray-400">{i.keterangan}</p>}
                  {!i.bisa_ubah && i.bisa_batal_alih && (
                    <button type="button" disabled={kirim} onClick={() => void batalGanti(i)} className="ui-btn ui-btn-sekunder mt-1.5 min-h-11 sm:min-h-8">
                      Batalkan pengalihan
                    </button>
                  )}
                  {!aktif && nFoto > 0 && (
                    <button type="button" onClick={() => bukaForm(i, "FOTO")} className="ui-btn ui-btn-sekunder mt-1.5">
                      Lihat foto ({nFoto})
                    </button>
                  )}
                  {i.jenis_sampel === "CADANGAN" && !i.menggantikan_sampel_id && i.status_sampel === "BELUM" && (
                    <p className="mt-0.5 text-xs text-gray-400">Cadangan belum dipakai.</p>
                  )}
                </div>

                {i.bisa_ubah && !hanyaLihat && !aktif && (bisaDiganti(i) || (bisaBatalGanti(i) && (!i.dialihkan_ke || data?.peran.pengelola))) && (
                  <MenuAksi
                    label={`Aksi sampel ${i.nama_responden}`}
                    sibuk={kirim}
                    aksi={[
                      ...(bisaDiganti(i) ? [{ teks: "Ganti cadangan", jalan: () => bukaForm(i, "GANTI") } as Aksi] : []),
                      ...(bisaBatalGanti(i) && (!i.dialihkan_ke || data?.peran.pengelola) ? [{ teks: "Batalkan ganti", jalan: () => void batalGanti(i) } as Aksi] : []),
                    ]}
                  />
                )}
              </div>

              {aktif && (
                <div className="mt-3 space-y-2.5 rounded-lg border border-gray-200 bg-white p-3">
                  {aktif.jenis === "GANTI" && (
                    <div>
                      <p className="mb-1.5 text-xs font-medium text-gray-700">Pilih sampel cadangan pengganti</p>
                      {(aktif.cadTotal > 5 || aktif.cadCari !== "") && (
                        <input
                          type="search"
                          value={aktif.cadCari}
                          onChange={(e) => setForm({ ...aktif, cadCari: e.target.value })}
                          maxLength={100}
                          placeholder="Cari nama / alamat / NKS"
                          aria-label="Cari sampel cadangan"
                          className={`${INPUT} mb-2 w-full`}
                        />
                      )}
                      {aktif.muatCad && <MemuatPanel nama="cadangan" />}
                      {aktif.galatCad && <KeadaanGagal pesan={aktif.galatCad} onCobaLagi={() => void muatCadangan(aktif.id, aktif.cadCari)} />}
                      {!aktif.muatCad && aktif.cadangan && aktif.cadangan.length === 0 && (
                        <p className="text-xs text-gray-500">{aktif.cadCari.trim() ? "Tidak ada cadangan yang cocok dengan pencarian." : "Tidak ada sampel cadangan yang tersedia."}</p>
                      )}
                      {aktif.cadangan && aktif.cadTotal > aktif.cadangan.length && (
                        <p className="mb-1.5 text-xs text-gray-500">
                          Menampilkan {aktif.cadangan.length} dari {aktif.cadTotal}. Gunakan pencarian untuk menemukan yang lain.
                        </p>
                      )}
                      <div className="max-h-48 space-y-1.5 overflow-y-auto">
                        {aktif.cadangan?.map((c) => (
                          <label
                            key={c.sampel_id}
                            className={`flex cursor-pointer items-start gap-2 rounded-lg border p-2.5 text-xs transition-colors ${
                              aktif.cadId === c.sampel_id ? "border-purple-400 bg-purple-50/40" : "border-gray-200 hover:bg-gray-50"
                            }`}
                          >
                            <input
                              type="radio"
                              name={`cad-${i.sampel_id}`}
                              checked={aktif.cadId === c.sampel_id}
                              onChange={() => setForm({ ...aktif, cadId: c.sampel_id })}
                              className="mt-0.5"
                            />
                            <span>
                              <span className="font-medium text-gray-900">{c.nama_responden}</span>
                              {c.sama_desa ? (
                                <span className="ml-1 text-emerald-700">(satu desa)</span>
                              ) : c.sama_kec ? (
                                <span className="ml-1 text-blue-700">(satu kecamatan)</span>
                              ) : null}
                              <br />
                              <span className="text-gray-500">
                                {[c.alamat, c.nama_desa, c.nama_kec].filter(Boolean).join(", ") || "-"}
                                {c.nks ? ` · NKS ${c.nks}` : ""}
                              </span>
                            </span>
                          </label>
                        ))}
                      </div>
                    </div>
                  )}
                  {aktif.jenis === "FOTO" && <SampelFotoPanel kegiatanId={kegiatanId} sampelId={i.sampel_id} bisaUbah={false} />}
                  {aktif.jenis === "GANTI" && (
                    <input
                      value={aktif.alasan}
                      onChange={(e) => setForm({ ...aktif, alasan: e.target.value })}
                      maxLength={300}
                      placeholder="Alasan penggantian (wajib)"
                      className={`${INPUT} w-full`}
                    />
                  )}
                  {aktif.galat && <p className="rounded-md border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs text-red-700">{aktif.galat}</p>}
                  <div className="flex flex-wrap gap-2 pt-0.5">
                    {aktif.jenis !== "FOTO" && (
                      <TombolProses type="button" sibuk={kirim} teksSibuk="Menyimpan…" onClick={() => void simpanForm()}>
                        Ganti sampel
                      </TombolProses>
                    )}
                    <button
                      type="button"
                      disabled={kirim}
                      onClick={() => setForm(null)}
                      className="rounded-lg border border-gray-300 bg-white px-3.5 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
                    >
                      {aktif.jenis === "FOTO" ? "Tutup" : "Batal"}
                    </button>
                  </div>
                </div>
              )}
            </li>
    );
  };

  return (
    <section className={CARD}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-gray-900">{judul}</h2>
        {data && (data.peran.pengelola || data.peran.viewer) && (
          <Link href={`/kegiatan/${kegiatanId}/galeri`} className="ml-auto rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-50">
            Galeri foto
          </Link>
        )}
        {((hanyaLihat && !pengawasSaja) || data?.arsip) && (
          <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
            {data?.arsip ? "Diarsipkan · Hanya-lihat" : "Hanya-lihat"}
          </span>
        )}
      </div>
      <p className="mt-1 text-xs leading-relaxed text-gray-500">
        {hanyaLihat
          ? data?.peran.pengawas && !data.lihat_semua
            ? "Daftar sampel pencacah Anda. Status dan foto diisi petugas; Anda bisa membatalkan pengalihan."
            : "Daftar sampel kegiatan (hanya-lihat)."
          : "Pantau hasil pendataan. Status dan foto diisi petugas di HP. Bila sampel utama tidak dapat didata, ganti dengan sampel cadangan."}
      </p>

      {data && (data.peran.pengelola || data.peran.pengawas) && (
        <div className="mt-3">
          <AntreanPengalihanPanel
            kegiatanId={kegiatanId}
            versi={versi + versiLuar}
            hanyaLihat={data.peran.viewer === true}
            onUbah={() => {
              setVersi((v) => v + 1);
              onUbah?.();
            }}
          />
        </div>
      )}

      {r && (
        <div className="mt-3 rounded-lg border border-gray-200 bg-gray-50/70 p-3">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-medium text-gray-700">
              Sampel utama selesai {r.ditangani} / {r.utama} (termasuk non-respon)
            </span>
            <span className={`font-semibold ${r.persen_ditangani === 100 ? "text-emerald-700" : "text-gray-900"}`}>{r.persen_ditangani}%</span>
          </div>
          <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-gray-200/80">
            <div
              className={`h-full rounded-full transition-all duration-300 ${r.persen_ditangani === 100 ? "bg-emerald-500" : "bg-blue-600"}`}
              style={{ width: `${r.persen_ditangani}%` }}
            />
          </div>
          <div className="mt-2.5 flex flex-wrap gap-1.5 text-xs">
            {Object.entries(r.per_status).map(([s, n]) => (
              <button
                key={s}
                type="button"
                aria-pressed={status === s}
                onClick={() => setStatus(status === s ? "" : s)}
                className={`min-h-11 rounded-full px-3 font-medium sm:min-h-8 ${WARNA_STATUS[s] ?? "bg-slate-100 text-slate-700"} ${status === s ? "ring-2 ring-blue-600" : "hover:ring-1 hover:ring-blue-400"}`}
              >
                {NAMA_STATUS_SAMPEL[s] ?? s}: {s === "BELUM" ? n - r.cadangan_sisa : n}
              </button>
            ))}
            {r.cadangan_sisa > 0 && (
              <span className="flex min-h-11 items-center rounded-full bg-white px-3 font-medium text-slate-500 ring-1 ring-slate-200 sm:min-h-8">
                Cadangan sisa: {r.cadangan_sisa}
              </span>
            )}
          </div>
        </div>
      )}

      {data && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm text-slate-600">
          <span>
            Foto sampel: <strong>{data.kegiatan.wajib_foto_sampel ? "Wajib" : "Tidak wajib"}</strong>
            {data.kegiatan.wajib_foto_sampel ? " (min. 1 foto sebelum Berhasil)" : " (petugas tetap bisa mengunggah)"}
          </span>
          {data.bisa_ubah_kegiatan && (
            <button
              type="button"
              disabled={kirim}
              onClick={() => {
                setGalatKonf(null);
                setKonfFoto(!data.kegiatan.wajib_foto_sampel);
              }}
              className="ui-btn ui-btn-sekunder"
            >
              {data.kegiatan.wajib_foto_sampel ? "Jadikan tidak wajib" : "Wajibkan foto"}
            </button>
          )}
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <select
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
          }}
          className={INPUT}
          aria-label="Filter status"
        >
          <option value="">Semua status</option>
          {Object.entries(NAMA_STATUS_SAMPEL).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        <input
          value={qInput}
          onChange={(e) => setQInput(e.target.value)}
          placeholder="Cari nama / alamat / NKS"
          className={`${INPUT} min-w-[10rem] flex-1`}
        />
        <details key={jenis ? "aktif" : "kosong"} open={!!jenis} className="text-sm">
          <summary className="ui-btn ui-btn-sekunder cursor-pointer">Filter{jenis ? " (1)" : ""}</summary>
          <select value={jenis} onChange={(e) => setJenis(e.target.value)} className={`${INPUT} mt-2`} aria-label="Filter jenis">
            <option value="">Utama &amp; cadangan</option>
            <option value="UTAMA">Utama</option>
            <option value="CADANGAN">Cadangan</option>
          </select>
        </details>
      </div>

      {muat && !pohon && <Skeleton />}
      {pesanGalat && <p className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{pesanGalat}</p>}
      {galatMuat && (
        <div className="mt-3">
          <KeadaanGagal pesan={galatMuat} onCobaLagi={() => void muatData()} />
        </div>
      )}

      {pohon && pohon.items.length === 0 && !muat && (
        <p className="mt-3 rounded-lg border border-dashed border-gray-300 bg-gray-50 p-6 text-center text-sm text-gray-500">Tidak ada sampel yang cocok.</p>
      )}
      {pohon && adaSaringan && pohon.items.length > 0 && (
        <p className="mt-3 text-xs text-gray-500">
          {pohon.cocok.total} dari {pohon.total.total} sampel cocok. Angka di bawah mengikuti saringan.
        </p>
      )}

      <div className="mt-3">
        <Segmen label="Tampilan sampel" aktif={tampilan} onPilih={setTampilan} pilihan={[{ id: "tabel", nama: "Tabel" }, { id: "kelompok", nama: "Kelompok" }]} />
      </div>
      {tampilan === "tabel" && pohon && pohon.items.length > 0 && (
        <TabelSampel
          key={`${status}|${jenis}|${q}`}
          url={`${base}?${new URLSearchParams({ lihat: "tugas", urut: "pivot", pageSize: "100", ...(status ? { status } : {}), ...(jenis ? { jenis } : {}), ...(q ? { q } : {}) })}`}
          versi={versi + versiLuar}
          render={renderSampel}
        />
      )}
      <div hidden={tampilan !== "kelompok"} className={`mt-3 space-y-2.5 ${muat ? "opacity-60" : ""}`}>
        {tampilan === "kelompok" && pohon?.items.map((pg) => {
          const kPg = `${pg.id ?? "tanpa"}`;
          return (
            <Lipatan
              key={kPg}
              kelas="border-b border-gray-200"
              hitung={pg.hitung}
              terbuka={terbuka(kPg)}
              onKlik={() => balik(kPg)}
              judul={
                <span className="block text-sm font-semibold text-gray-900">
                  {pg.id ? <span className="mr-1 text-[11px] font-medium uppercase text-gray-400">Pengawas</span> : null}
                  {pg.nama || "-"}
                </span>
              }
            >
              {() =>
                pg.petugas.map((pt) => {
                  const kPt = `${kPg}/${pt.id ?? "tanpa"}`;
                  return (
                    <Lipatan
                      key={kPt}
                      kelas=""
                      hitung={pt.hitung}
                      terbuka={terbuka(kPt)}
                      onKlik={() => balik(kPt)}
                      judul={
                        <span className="block text-sm font-medium text-gray-900">
                          {pt.id ? <span className="mr-1 text-[11px] font-medium uppercase text-gray-400">Petugas</span> : null}
                          {pt.nama || "-"}
                        </span>
                      }
                    >
                      {() =>
                        pt.sls.map((sl) => {
                          const kSl = `${kPt}/${sl.id ?? "tanpa"}/${sl.desa_id}`;
                          const p = new URLSearchParams({ lihat: "tugas", tugas: pt.tugas, sls: sl.id ?? "tanpa", desa: sl.desa_id });
                          if (status) p.set("status", status);
                          if (jenis) p.set("jenis", jenis);
                          if (q) p.set("q", q);
                          return (
                            <Lipatan
                              key={kSl}
                              kelas=""
                              hitung={sl.hitung}
                              terbuka={terbukaSls(kSl)}
                              onKlik={() => balik(kSl)}
                              judul={
                                <span className="block text-xs font-semibold text-gray-800">
                                  {sl.id ? `SLS ${sl.id.slice(10, 14)}-${sl.id.slice(14)}${sl.nama ? ` · ${sl.nama}` : ""}` : sl.nama}
                                  <span className="block font-normal text-gray-500">{[sl.nama_desa, sl.nama_kec].filter(Boolean).join(", ")}</span>
                                </span>
                              }
                            >
                              {() => <DaftarSampelSls key={p.toString()} url={`${base}?${p.toString()}`} versi={versi + versiLuar} render={renderSampel} />}
                            </Lipatan>
                          );
                        })
                      }
                    </Lipatan>
                  );
                })
              }
            </Lipatan>
          );
        })}
      </div>

      {konfFoto !== null && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-labelledby="judul-wajib-foto">
          <div className="w-full max-w-sm rounded-xl bg-white p-5 shadow-xl">
            <h3 id="judul-wajib-foto" className="text-base font-semibold text-gray-900">
              {konfFoto ? "Wajibkan foto sampel?" : "Jadikan foto tidak wajib?"}
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-gray-600">
              {konfFoto
                ? "Petugas harus mengunggah minimal 1 foto sebelum menandai Berhasil. Sampel yang sudah Berhasil tanpa foto tetap Berhasil, tetapi progres tahap Lapangan akan ikut menghitung kelengkapan foto, sehingga persentasenya bisa turun."
                : "Petugas bisa menandai Berhasil tanpa foto. Tombol foto tetap ada dan foto yang sudah diunggah tidak dihapus. Kelengkapan foto tidak lagi dihitung dalam progres."}
            </p>
            {galatKonf && <p className="mt-3 rounded-md border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs text-red-700">{galatKonf}</p>}
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                disabled={kirim}
                onClick={() => setKonfFoto(null)}
                className="rounded-lg border border-gray-300 bg-white px-3.5 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={kirim}
                onClick={() => void simpanWajibFoto(konfFoto)}
                className="rounded-lg bg-blue-600 px-3.5 py-1.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
              >
                {kirim ? "Menyimpan…" : konfFoto ? "Ya, wajibkan" : "Ya, tidak wajib"}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}