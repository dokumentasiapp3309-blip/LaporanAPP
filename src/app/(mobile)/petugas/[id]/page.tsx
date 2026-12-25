"use client";

import Link from "next/link";
import PulsaBeranda from "../../PulsaBeranda";
import PetugasUpdating from "./PetugasUpdating";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { NAMA_STATUS_SAMPEL, bisaBatalGanti, bisaDiganti, periksaUbahStatus } from "@/lib/sampel-status";
import { kelompokkanSampel, persenDitangani, type ItemMobile } from "@/lib/sampel-mobile";
import { periksaBerhasilButuhFoto } from "@/lib/sampel-foto";
import { MODE_GLOBAL_KAB, hapusPenandaHabis, labelTitipan, periksaHabisCadangan, punyaPenandaHabis } from "@/lib/sampel-alih";
import SampelFotoPanel from "@/app/(main)/kegiatan/[id]/SampelFotoPanel";

/**
 * P5.1b — /petugas/[id]: sampel milik petugas, dikelompokkan Kecamatan -> Desa (akordeon) + kolom cari.
 * Memakai API P5.1 (`GET ?lihat=tugas&milik=1`, `GET ?lihat=cadangan`, `PATCH`); aturan bisnis di lib/sampel-status.ts.
 * Seluruh sampel milik petugas dimuat sekali (paging 100) lalu disaring/dikelompokkan di browser agar pencarian instan.
 * P5.2/16.1: tombol "Foto" per sampel selalu ada (kamera langsung lewat `SampelFotoPanel`); bila wajib_foto_sampel, Berhasil baru bisa disimpan setelah >= 1 foto.
 * P5.4c: "Titipan dari ...", slot dialihkan, dan tombol "Cadangan saya habis" (PATCH HABIS_CADANGAN; mode GLOBAL_KAB, aturan di lib/sampel-alih.ts).
 */

interface Item extends ItemMobile {
  keterangan: string | null;
  alasan_non_respon: string | null;
  catatan_petugas: string | null;
  bisa_ubah: boolean;
  diganti_oleh: string | null;
  pengganti_untuk: string | null;
  /** P5.4b: nama petugas asal (cadangan titipan) / nama pemilik pengganti (utama yang slotnya dialihkan). */
  titipan_dari?: string | null;
  dialihkan_ke?: string | null;
  /** P5.2: jumlah foto sampel. */
  jumlah_foto: number;
}
interface Meta {
  nama_kegiatan: string;
  wajib_foto_sampel: boolean;
  arsip: boolean;
  utama: number;
  ditangani: number;
  /** null = tidak dikirim API (dianggap belum diketahui; server tetap menjaga lewat 409). */
  mode_cadangan: string | null;
}
interface Cadangan {
  sampel_id: string;
  nama_responden: string;
  alamat: string | null;
  nks: string | null;
  nama_kec: string;
  nama_desa: string;
  sama_desa: boolean;
  sama_kec: boolean;
}
type JenisForm = "BERHASIL" | "NON_RESPON" | "GANTI" | "FOTO";
interface Form {
  id: string;
  jenis: JenisForm;
  alasan: string;
  catatan: string;
  cadId: string;
  cadangan: Cadangan[] | null;
  muatCad: boolean;
  galat: string | null;
}

/** Latar baris sampel menurut status (status lain tetap polos). */
const LATAR_BARIS: Record<string, string> = {
  BERHASIL: "bg-emerald-50 hover:bg-emerald-100/60",
  NON_RESPON: "bg-amber-50 hover:bg-amber-100/60",
};

const WARNA_STATUS: Record<string, string> = {
  BELUM: "bg-slate-100 text-slate-700",
  BERHASIL: "bg-emerald-100 text-emerald-800",
  NON_RESPON: "bg-amber-100 text-amber-800",
  DIGANTI: "bg-purple-100 text-purple-800",
  TIDAK_DIGUNAKAN: "bg-slate-100 text-slate-400",
};
const TOMBOL = "min-h-11 rounded-xl px-4 text-sm font-semibold disabled:opacity-50";

function kunciRuta(v: string | null | undefined): { kosong: boolean; angka: number | null; teks: string } {
  const s = String(v ?? "").trim();
  if (!s || s === "-") return { kosong: true, angka: null, teks: "" };
  const n = Number(s);
  return {
    kosong: false,
    angka: Number.isFinite(n) ? n : null,
    teks: s,
  };
}

function bandingRuta(a: Item, b: Item): number {
  const ka = kunciRuta(a.no_urut_ruta);
  const kb = kunciRuta(b.no_urut_ruta);
  if (ka.kosong && kb.kosong) return a.nama_responden.localeCompare(b.nama_responden, "id");
  if (ka.kosong) return 1;
  if (kb.kosong) return -1;
  if (ka.angka !== null && kb.angka !== null && ka.angka !== kb.angka) return ka.angka - kb.angka;
  const cmp = ka.teks.localeCompare(kb.teks, "id", { numeric: true });
  return cmp !== 0 ? cmp : a.nama_responden.localeCompare(b.nama_responden, "id");
}

export default function DetailSampelPetugas() {
  const params = useParams<{ id: string }>();
  const id = String(params?.id ?? "");
  const base = `/api/kegiatan/${id}/sampel`;

  const [meta, setMeta] = useState<Meta | null>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [muat, setMuat] = useState(true);
  const [tidakAda, setTidakAda] = useState<string | null>(null);
  const [pesanGalat, setPesanGalat] = useState<string | null>(null);
  const [pesanOk, setPesanOk] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [tampilCad, setTampilCad] = useState(false);
  const [buka, setBuka] = useState<Record<string, boolean>>({});
  const [form, setForm] = useState<Form | null>(null);
  const [kirim, setKirim] = useState(false);
  const [jmlFoto, setJmlFoto] = useState<Record<string, number>>({});
  const [lainnyaId, setLainnyaId] = useState<string | null>(null);

  const muatData = useCallback(async () => {
    try {
      const semua: Item[] = [];
      let m: Meta | null = null;
      for (let page = 1; page <= 50; page++) {
        const res = await fetch(`${base}?lihat=tugas&milik=1&pageSize=100&page=${page}`, { cache: "no-store" });
        const j = await res.json().catch(() => null);
        if (res.status === 403 || res.status === 404 || res.status === 409) {
          setTidakAda(j?.error ?? "Kegiatan tidak ditemukan.");
          return;
        }
        if (!res.ok || !j) {
          setPesanGalat(j?.error ?? "Gagal memuat daftar sampel.");
          return;
        }
        m = {
          nama_kegiatan: String(j.kegiatan?.nama_kegiatan ?? ""),
          wajib_foto_sampel: !!j.kegiatan?.wajib_foto_sampel,
          arsip: !!j.arsip,
          utama: Number(j.ringkasan?.utama ?? 0),
          ditangani: Number(j.ringkasan?.ditangani ?? 0),
          mode_cadangan: j.kegiatan?.mode_cadangan ? String(j.kegiatan.mode_cadangan) : null,
        };
        const baris = (j.items as Item[]) ?? [];
        semua.push(...baris);
        if (baris.length === 0 || semua.length >= Number(j.total ?? 0)) break;
      }
      if (m) {
        setMeta(m);
        setItems(semua);
        setPesanGalat(null);
      }
    } catch {
      setPesanGalat("Gagal memuat daftar sampel. Periksa koneksi Anda.");
    } finally {
      setMuat(false);
    }
  }, [base]);

  useEffect(() => {
    void muatData();
  }, [muatData]);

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
    setPesanOk(pesan);
    await muatData();
  }

  async function reset(i: Item) {
    if (!window.confirm(`Kembalikan "${i.nama_responden}" ke status Belum?`)) return;
    setKirim(true);
    setPesanOk(null);
    const err = await patch({ aksi: "STATUS", sampel_id: i.sampel_id, status: "BELUM" });
    setKirim(false);
    if (err) setPesanGalat(err);
    else await selesai("Status dikembalikan ke Belum.");
  }

  async function batalGanti(i: Item) {
    if (!window.confirm(`Batalkan penggantian "${i.nama_responden}"?`)) return;
    setKirim(true);
    setPesanOk(null);
    const err = await patch({ aksi: "BATAL_GANTI", utama_id: i.sampel_id });
    setKirim(false);
    if (err) setPesanGalat(err);
    else await selesai("Penggantian dibatalkan.");
  }

  async function habisCadangan() {
    if (!window.confirm("Tandai bahwa cadangan Anda sudah habis? Pengawas/pengelola akan mengalihkan sampel utama non-respon Anda ke cadangan petugas lain.")) return;
    setKirim(true);
    setPesanOk(null);
    const err = await patch({ aksi: "HABIS_CADANGAN" });
    setKirim(false);
    if (err) setPesanGalat(err);
    else await selesai("Permintaan pengalihan terkirim. Menunggu pengawas/pengelola.");
  }

  async function muatCadangan(utamaId: string) {
    try {
      const res = await fetch(`${base}?lihat=cadangan&utama=${utamaId}&milik=1`, { cache: "no-store" });
      const j = await res.json().catch(() => null);
      setForm((f) =>
        f && f.id === utamaId
          ? { ...f, muatCad: false, cadangan: res.ok ? ((j?.items as Cadangan[]) ?? []) : [], galat: res.ok ? null : j?.error ?? "Gagal memuat cadangan." }
          : f,
      );
    } catch {
      setForm((f) => (f && f.id === utamaId ? { ...f, muatCad: false, cadangan: [], galat: "Gagal memuat cadangan." } : f));
    }
  }

  function bukaForm(i: Item, jenis: JenisForm) {
    setLainnyaId(null);
    setPesanOk(null);
    setPesanGalat(null);
    setForm({
      id: i.sampel_id,
      jenis,
      alasan: jenis === "NON_RESPON" ? i.alasan_non_respon ?? "" : "",
      catatan: hapusPenandaHabis(i.catatan_petugas) ?? "",
      cadId: "",
      cadangan: null,
      muatCad: jenis === "GANTI",
      galat: null,
    });
    if (jenis === "GANTI") void muatCadangan(i.sampel_id);
  }

  async function simpanForm() {
    if (!form) return;
    const f = form;
    if (f.jenis === "FOTO") return;
    let body: Record<string, unknown>;
    if (f.jenis === "GANTI") {
      if (!f.cadId) return setForm({ ...f, galat: "Pilih sampel cadangan pengganti." });
      if (!f.alasan.trim()) return setForm({ ...f, galat: "Alasan penggantian wajib diisi." });
      body = { aksi: "GANTI", utama_id: f.id, cadangan_id: f.cadId, alasan: f.alasan };
    } else {
      if (f.jenis === "NON_RESPON" && !f.alasan.trim()) return setForm({ ...f, galat: "Alasan non-respon wajib diisi." });
      if (f.jenis === "BERHASIL") {
        const salahFoto = periksaBerhasilButuhFoto(!!meta?.wajib_foto_sampel, jmlFoto[f.id] ?? items.find((x) => x.sampel_id === f.id)?.jumlah_foto ?? 0);
        if (salahFoto) return setForm({ ...f, galat: salahFoto });
      }
      body = { aksi: "STATUS", sampel_id: f.id, status: f.jenis, alasan_non_respon: f.alasan, catatan_petugas: f.catatan };
    }
    setKirim(true);
    setForm({ ...f, galat: null });
    const err = await patch(body);
    setKirim(false);
    if (err) setForm((x) => (x ? { ...x, galat: err } : x));
    else await selesai(f.jenis === "GANTI" ? "Sampel berhasil diganti dengan cadangan." : "Status sampel disimpan.");
  }

  const kelompok = useMemo(() => kelompokkanSampel(items, { q, tampilCadangan: tampilCad }), [items, q, tampilCad]);
  const pencarian = q.trim() !== "";
  const jumlahTampil = kelompok.reduce((s, k) => s + k.desa.reduce((t, d) => t + d.items.length, 0), 0);
  const milikSaya = items.filter((x) => x.bisa_ubah);
  const jmlCadBelum = milikSaya.filter((x) => x.jenis_sampel === "CADANGAN" && x.status_sampel === "BELUM" && !x.menggantikan_sampel_id).length;
  const nonResponSaya = milikSaya.filter((x) => x.jenis_sampel === "UTAMA" && x.status_sampel === "NON_RESPON");
  const belumDitandai = nonResponSaya.filter((x) => !punyaPenandaHabis(x.catatan_petugas)).length;
  const bisaTandaiHabis =
    !!meta &&
    !meta.arsip &&
    (meta.mode_cadangan === null || meta.mode_cadangan === MODE_GLOBAL_KAB) &&
    periksaHabisCadangan({ mode: MODE_GLOBAL_KAB, jumlahCadanganBelum: jmlCadBelum, jumlahNonRespon: nonResponSaya.length }) === null;

  if (tidakAda) {
    return (
      <div className="space-y-3">
        <Link href="/petugas" className="text-sm font-medium text-blue-700">← Kegiatan</Link>
        <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-800">{tidakAda}</p>
      </div>
    );
  }

  const persen = meta ? persenDitangani(meta.ditangani, meta.utama) : 0;

  return (
    <div className="space-y-3">
      <Link href="/petugas" className="inline-block text-sm font-medium text-blue-700">← Kegiatan</Link>

      <PulsaBeranda kegiatanId={String(params.id)} />

      <div className="rounded-2xl border border-slate-200 bg-white px-3.5 py-3 shadow-sm">
        <h1 className="text-base font-bold leading-snug text-slate-900">{meta?.nama_kegiatan || "Memuat…"}</h1>
        {meta && (
          <div className="mt-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-slate-700">{meta.utama > 0 ? `Ditangani ${meta.ditangani} / ${meta.utama} sampel` : "Belum ada sampel untuk Anda"}</span>
              <span className="font-semibold tabular-nums text-slate-900">{persen}%</span>
            </div>
            <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-slate-100">
              <div className={`h-full rounded-full transition-all duration-300 ${meta.utama > 0 && persen === 100 ? "bg-emerald-500" : "bg-blue-500"}`} style={{ width: `${persen}%` }} />
            </div>
            {(meta.arsip || meta.wajib_foto_sampel) && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {meta.arsip && <span className="rounded-md bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800">Arsip · hanya-lihat</span>}
                {meta.wajib_foto_sampel && <span className="rounded-md bg-blue-50 px-2 py-0.5 text-[11px] font-medium text-blue-800">Wajib foto (min. 1 sebelum Berhasil)</span>}
              </div>
            )}
          </div>
        )}
      </div>

      <PetugasUpdating kegiatanId={id} />

      {bisaTandaiHabis && (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-4">
          <p className="text-sm font-semibold text-red-800">Cadangan Anda sudah habis</p>
          <p className="mt-1 text-xs text-red-700">
            {nonResponSaya.length} sampel utama non-respon belum ada penggantinya.{" "}
            {belumDitandai > 0 ? "Tandai agar pengawas/pengelola mengalihkan ke cadangan petugas lain." : "Sudah ditandai: menunggu pengalihan oleh pengawas/pengelola."}
          </p>
          {belumDitandai > 0 && (
            <button type="button" disabled={kirim} onClick={() => void habisCadangan()} className={`${TOMBOL} mt-3 w-full bg-red-600 text-white`}>
              {kirim ? "Mengirim…" : "Cadangan saya habis"}
            </button>
          )}
        </div>
      )}

      <div className="sticky top-[52px] z-10 -mx-4 bg-slate-50/95 px-4 py-2 backdrop-blur-sm lg:top-[49px] lg:-mx-6 lg:px-6">
        <div className="relative">
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Cari nama responden, alamat, NKS…"
            aria-label="Cari sampel"
            className="h-11 w-full rounded-xl border border-slate-300 bg-white pl-3.5 pr-10 text-base outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-200 [&::-webkit-search-cancel-button]:hidden"
          />
          {q && (
            <button
              type="button"
              onClick={() => setQ("")}
              aria-label="Hapus pencarian"
              className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-lg leading-none text-slate-400 transition-colors hover:text-slate-700"
            >
              ×
            </button>
          )}
        </div>
        <label className="mt-1.5 flex items-center gap-2 text-xs text-slate-600">
          <input type="checkbox" checked={tampilCad} onChange={(e) => setTampilCad(e.target.checked)} className="h-4 w-4" />
          Tampilkan cadangan yang belum dipakai
        </label>
      </div>

      {pesanGalat && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{pesanGalat}</p>}
      {pesanOk && <p className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">{pesanOk}</p>}
      {muat && <p className="text-sm text-slate-500">Memuat…</p>}
      {!muat && !pesanGalat && jumlahTampil === 0 && (
        <p className="rounded-xl border border-dashed border-slate-300 bg-white p-4 text-sm text-slate-500">
          {pencarian ? "Tidak ada sampel yang cocok dengan pencarian." : "Belum ada sampel untuk Anda pada kegiatan ini."}
        </p>
      )}

      {kelompok.map((kec) => (
        <section key={kec.nama_kec} className="space-y-2">
          <h2 className="px-1 pt-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Kecamatan {kec.nama_kec}</h2>
          {kec.desa.map((d) => {
            const terbuka = pencarian ? true : buka[d.kunci] ?? d.belum > 0;
            const itemsTerurut = [...d.items].sort(bandingRuta);
            return (
              <div key={d.kunci} className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                <button
                  type="button"
                  aria-expanded={terbuka}
                  onClick={() => setBuka((b) => ({ ...b, [d.kunci]: !terbuka }))}
                  className="flex min-h-13 w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left"
                >
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-semibold text-slate-900">Desa {d.nama_desa}</span>
                    <span className="block text-xs text-slate-500">
                      {d.jumlah_utama > 0 ? `${d.selesai} / ${d.jumlah_utama} utama selesai` : `${d.items.length} sampel`}
                      {d.belum > 0 ? ` · ${d.belum} belum` : ""}
                    </span>
                  </span>
                  <span className={`text-slate-400 transition-transform ${terbuka ? "rotate-90" : ""}`} aria-hidden="true">›</span>
                </button>

                {terbuka && (
                  <ul className="divide-y divide-slate-100 border-t border-slate-100">
                    {itemsTerurut.map((i, idx) => {
                      const bisaStatus = i.bisa_ubah && periksaUbahStatus(i) === null;
                      const aktif = form?.id === i.sampel_id ? form : null;
                      const wajibFoto = !!meta?.wajib_foto_sampel;
                      const nFoto = jmlFoto[i.sampel_id] ?? i.jumlah_foto ?? 0;
                      const ruta = kunciRuta(i.no_urut_ruta);
                      const infoAlamat = [i.alamat, i.nks ? `NKS ${i.nks}` : "", !ruta.kosong ? `Ruta ${ruta.teks}` : ""].filter(Boolean).join(" · ");
                      const adaReset = bisaStatus && i.status_sampel !== "BELUM";
                      const adaGanti = bisaDiganti(i);
                      const adaBatalGanti = bisaBatalGanti(i);
                      const adaLainnya = adaReset || adaGanti || adaBatalGanti;
                      const bukaLainnya = lainnyaId === i.sampel_id;
                      const tampilTombolFoto = !aktif && (nFoto > 0 || (i.bisa_ubah && bisaStatus));
                      const catatanBersih = hapusPenandaHabis(i.catatan_petugas);
                      const konteks = [
                        i.diganti_oleh ? `Diganti: ${i.diganti_oleh}` : "",
                        i.pengganti_untuk ? `Pengganti: ${i.pengganti_untuk}` : "",
                        i.alasan_non_respon ? `Alasan: ${i.alasan_non_respon}` : "",
                        i.titipan_dari ? labelTitipan(i.titipan_dari) : "",
                        i.dialihkan_ke ? `Dialihkan ke: ${i.dialihkan_ke}` : "",
                        punyaPenandaHabis(i.catatan_petugas) ? "Cadangan habis ditandai" : "",
                        catatanBersih ? `Catatan: ${catatanBersih}` : "",
                        i.keterangan || "",
                      ].filter(Boolean);

                      return (
                        <li key={i.sampel_id} className={aktif ? "bg-slate-50/70" : LATAR_BARIS[i.status_sampel] ?? "hover:bg-slate-50/60"}>
                          <div className="flex items-start justify-between gap-2 px-3 py-2 lg:items-center lg:px-4">
                            <div className="min-w-0 flex-1 lg:grid lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1fr)] lg:items-center lg:gap-4">
                              <div className="flex flex-wrap items-center gap-1">
                                <span className="text-[11px] font-medium tabular-nums text-slate-400">
                                  {!ruta.kosong ? `R${ruta.teks}` : `${idx + 1}.`}
                                </span>
                                <span className="truncate text-sm font-semibold text-slate-900">{i.nama_responden}</span>
                                <span className={`rounded px-1 py-0.5 text-[10px] font-medium ${i.jenis_sampel === "UTAMA" ? "bg-blue-50 text-blue-700" : "bg-slate-100 text-slate-600"}`}>
                                  {i.jenis_sampel === "UTAMA" ? "U" : "C"}
                                </span>
                                <span className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${WARNA_STATUS[i.status_sampel] ?? "bg-slate-100 text-slate-700"}`}>
                                  {NAMA_STATUS_SAMPEL[i.status_sampel] ?? i.status_sampel}
                                </span>
                              </div>
                              {infoAlamat ? <p className="mt-0.5 truncate pl-4 text-[11px] text-slate-500 lg:mt-0 lg:pl-0 lg:text-xs">{infoAlamat}</p> : <span className="hidden lg:block" />}
                              {konteks.length > 0 && <p className="mt-0.5 pl-4 text-[11px] text-slate-600 lg:mt-0 lg:pl-0 lg:text-xs">{konteks.join(" · ")}</p>}
                            </div>

                            {!aktif && (tampilTombolFoto || (i.bisa_ubah && (bisaStatus || adaLainnya))) && (
                              <div className="flex shrink-0 items-center gap-1 pt-0.5">
                                {i.bisa_ubah && bisaStatus && (
                                  <>
                                    {i.status_sampel !== "NON_RESPON" && (
                                      <button
                                        type="button"
                                        disabled={kirim}
                                        onClick={() => bukaForm(i, "BERHASIL")}
                                        title={i.status_sampel === "BERHASIL" ? "Ubah catatan" : "Tandai Berhasil"}
                                        className="min-h-9 rounded-lg bg-emerald-600 px-2.5 text-[11px] font-semibold text-white transition-colors hover:bg-emerald-700 disabled:opacity-50"
                                      >
                                        <span className="lg:hidden">{i.status_sampel === "BERHASIL" ? "Cat" : "OK"}</span>
                                        <span className="hidden lg:inline">{i.status_sampel === "BERHASIL" ? "Catatan" : "Berhasil"}</span>
                                      </button>
                                    )}
                                    {i.status_sampel !== "BERHASIL" && (
                                      <button
                                        type="button"
                                        disabled={kirim}
                                        onClick={() => bukaForm(i, "NON_RESPON")}
                                        title={i.status_sampel === "NON_RESPON" ? "Ubah alasan" : "Tandai Non-respon"}
                                        className="min-h-9 rounded-lg bg-amber-500 px-2.5 text-[11px] font-semibold text-white transition-colors hover:bg-amber-600 disabled:opacity-50"
                                      >
                                        <span className="lg:hidden">NR</span>
                                        <span className="hidden lg:inline">Non-respon</span>
                                      </button>
                                    )}
                                  </>
                                )}
                                {tampilTombolFoto && (
                                  <button
                                    type="button"
                                    onClick={() => bukaForm(i, "FOTO")}
                                    title="Foto sampel"
                                    className="min-h-9 rounded-lg border border-blue-300 bg-white px-2 text-[11px] font-semibold text-blue-700 transition-colors hover:bg-blue-50"
                                  >
                                    {nFoto > 0 ? `Foto ${nFoto}` : "Foto"}
                                  </button>
                                )}
                                {i.bisa_ubah && adaLainnya && (
                                  <button
                                    type="button"
                                    aria-expanded={bukaLainnya}
                                    aria-label="Aksi lainnya"
                                    onClick={() => setLainnyaId(bukaLainnya ? null : i.sampel_id)}
                                    className={`min-h-9 rounded-lg border px-2 text-xs font-semibold leading-none transition-colors ${
                                      bukaLainnya
                                        ? "border-slate-400 bg-slate-200 text-slate-900"
                                        : "border-slate-300 bg-white text-slate-600 hover:bg-slate-50"
                                    }`}
                                  >
                                    {bukaLainnya ? "×" : "⋯"}
                                  </button>
                                )}
                              </div>
                            )}
                          </div>

                          {!aktif && i.bisa_ubah && adaLainnya && bukaLainnya && (
                            <div className="mx-3 mb-2.5 flex flex-wrap gap-1.5 rounded-xl border border-slate-200 bg-slate-50 p-2">
                              {adaReset && (
                                <button
                                  type="button"
                                  disabled={kirim}
                                  onClick={() => {
                                    setLainnyaId(null);
                                    void reset(i);
                                  }}
                                  className="min-h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                                >
                                  Reset
                                </button>
                              )}
                              {adaGanti && (
                                <button
                                  type="button"
                                  disabled={kirim}
                                  onClick={() => bukaForm(i, "GANTI")}
                                  className="min-h-9 flex-1 rounded-lg border border-purple-300 bg-white px-3 text-xs font-medium text-purple-700 hover:bg-purple-50 disabled:opacity-50"
                                >
                                  Ganti cadangan
                                </button>
                              )}
                              {adaBatalGanti && (
                                <button
                                  type="button"
                                  disabled={kirim}
                                  onClick={() => {
                                    setLainnyaId(null);
                                    void batalGanti(i);
                                  }}
                                  className="min-h-9 flex-1 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                                >
                                  Batal ganti
                                </button>
                              )}
                            </div>
                          )}

                          {aktif && (
                            <div className="mx-3 mb-3 space-y-3 rounded-xl border border-slate-200 bg-white p-3 lg:ml-auto lg:max-w-2xl">
                              {aktif.jenis === "GANTI" && (
                                <div>
                                  <p className="mb-1 text-sm font-medium text-slate-700">Pilih sampel cadangan pengganti</p>
                                  {aktif.muatCad && <p className="text-sm text-slate-500">Memuat cadangan…</p>}
                                  {aktif.cadangan && aktif.cadangan.length === 0 && <p className="text-sm text-slate-500">Tidak ada sampel cadangan yang tersedia.</p>}
                                  <div className="max-h-64 space-y-2 overflow-y-auto">
                                    {aktif.cadangan?.map((c) => (
                                      <label key={c.sampel_id} className={`flex min-h-12 cursor-pointer items-start gap-3 rounded-xl border bg-white p-3 text-sm ${aktif.cadId === c.sampel_id ? "border-purple-500" : "border-slate-200"}`}>
                                        <input type="radio" name={`cad-${i.sampel_id}`} checked={aktif.cadId === c.sampel_id} onChange={() => setForm({ ...aktif, cadId: c.sampel_id })} className="mt-1 h-4 w-4" />
                                        <span>
                                          <span className="font-semibold text-slate-900">{c.nama_responden}</span>
                                          {c.sama_desa ? <span className="ml-1 text-emerald-700">(satu desa)</span> : c.sama_kec ? <span className="ml-1 text-blue-700">(satu kecamatan)</span> : null}
                                          <span className="block text-xs text-slate-500">
                                            {[c.alamat, c.nama_desa, c.nama_kec].filter(Boolean).join(", ") || "-"}
                                            {c.nks ? ` · NKS ${c.nks}` : ""}
                                          </span>
                                        </span>
                                      </label>
                                    ))}
                                  </div>
                                </div>
                              )}
                              {(aktif.jenis === "BERHASIL" || aktif.jenis === "FOTO") && (
                                <SampelFotoPanel
                                  kegiatanId={id}
                                  sampelId={i.sampel_id}
                                  bisaUbah={i.bisa_ubah}
                                  besar
                                  onJumlah={(n) => setJmlFoto((p) => (p[i.sampel_id] === n ? p : { ...p, [i.sampel_id]: n }))}
                                />
                              )}
                              {(aktif.jenis === "NON_RESPON" || aktif.jenis === "GANTI") && (
                                <input
                                  value={aktif.alasan}
                                  onChange={(e) => setForm({ ...aktif, alasan: e.target.value })}
                                  maxLength={300}
                                  placeholder={aktif.jenis === "GANTI" ? "Alasan penggantian (wajib)" : "Alasan non-respon (wajib)"}
                                  className="h-12 w-full rounded-xl border border-slate-300 bg-white px-3 text-base"
                                />
                              )}
                              {(aktif.jenis === "BERHASIL" || aktif.jenis === "NON_RESPON") && (
                                <textarea
                                  value={aktif.catatan}
                                  onChange={(e) => setForm({ ...aktif, catatan: e.target.value })}
                                  maxLength={500}
                                  rows={2}
                                  placeholder="Catatan petugas (opsional)"
                                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-base"
                                />
                              )}
                              {aktif.jenis === "BERHASIL" && wajibFoto && nFoto < 1 && (
                                <p className="text-sm text-amber-700">Ambil minimal 1 foto untuk dapat menyimpan status Berhasil.</p>
                              )}
                              {aktif.galat && <p role="alert" className="rounded-lg bg-red-50 p-2 text-sm text-red-700">{aktif.galat}</p>}
                              <div className="flex gap-2">
                                {aktif.jenis !== "FOTO" && (
                                  <button type="button" disabled={kirim || (aktif.jenis === "BERHASIL" && wajibFoto && nFoto < 1)} onClick={() => void simpanForm()} className={`${TOMBOL} flex-1 bg-blue-600 text-white`}>
                                    {kirim ? "Menyimpan…" : aktif.jenis === "GANTI" ? "Ganti sampel" : aktif.jenis === "BERHASIL" ? "Simpan: Berhasil" : "Simpan: Non-respon"}
                                  </button>
                                )}
                                <button type="button" disabled={kirim} onClick={() => setForm(null)} className={`${TOMBOL} border border-slate-300 bg-white text-slate-700`}>
                                  {aktif.jenis === "FOTO" ? "Tutup" : "Batal"}
                                </button>
                              </div>
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            );
          })}
        </section>
      ))}
    </div>
  );
}