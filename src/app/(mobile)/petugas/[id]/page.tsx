"use client";

import DokumentasiUmumPanel from "@/components/DokumentasiUmumPanel";
import Link from "next/link";
import PulsaBeranda from "../../PulsaBeranda";
import PetugasUpdating from "./PetugasUpdating";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { JENIS_STATUS_SAMPEL, NAMA_STATUS_SAMPEL, bisaBatalGanti, bisaDiganti, periksaUbahStatus } from "@/lib/sampel-status";
import { kelompokkanSampel, persenDitangani, type ItemMobile } from "@/lib/sampel-mobile";
import { periksaBerhasilButuhFoto } from "@/lib/sampel-foto";
import { MODE_GLOBAL_KAB, hapusPenandaHabis, labelTitipan, periksaHabisCadangan, punyaPenandaHabis } from "@/lib/sampel-alih";
import SampelFotoPanel from "@/app/(main)/kegiatan/[id]/SampelFotoPanel";
import MenuAksi, { type Aksi } from "@/components/MenuAksi";
import { useLapis } from "@/components/tombolKembali";
import { useKunciFokus } from "@/components/kunciFokus";
import { Sibuk, Skeleton, konfirmasi, toast } from "@/components/umpan-balik";
import { KeadaanGagal, Status } from "@/components/ui";

/**
 * P5.1b — /petugas/[id]: sampel milik petugas, dikelompokkan Kecamatan -> Desa (akordeon) + kolom cari.
 * Daftar ringkas; mengetuk sampel membuka lembar layar penuh (status, foto, catatan; aksi jarang di menu ⋮).
 * Memakai API P5.1 (`GET ?lihat=tugas&milik=1`, `GET ?lihat=cadangan`, `PATCH`); aturan bisnis di lib/sampel-status.ts.
 * Seluruh sampel milik petugas dimuat sekali (paging 100) lalu disaring/dikelompokkan di browser agar pencarian instan.
 * P5.2/16.1: foto diambil di lembar sampel (kamera langsung lewat `SampelFotoPanel`); bila wajib_foto_sampel, Berhasil baru bisa disimpan setelah >= 1 foto.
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
/** LIHAT = tampilan awal lembar (status, foto, tombol pilihan). */
type JenisForm = "BERHASIL" | "NON_RESPON" | "GANTI" | "LIHAT";
interface Form {
  id: string;
  jenis: JenisForm;
  alasan: string;
  catatan: string;
  /** Isian saat lembar/langkah dibuka, untuk tahu apakah ada yang belum disimpan. */
  awal: string;
  cadId: string;
  cadangan: Cadangan[] | null;
  muatCad: boolean;
  galat: string | null;
}

/** Latar baris sampel menurut status (status lain tetap polos). */
const LATAR_BARIS: Record<string, string> = {
  BERHASIL: "bg-emerald-50 hover:bg-emerald-100/60",
  NON_RESPON: "bg-red-50 hover:bg-red-100/60",
};

const TOMBOL = "ui-btn min-h-11";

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
  const [saring, setSaring] = useState<"SEMUA" | "BELUM" | "SELESAI">("SEMUA");
  const [q, setQ] = useState("");
  const [tampilCad, setTampilCad] = useState(false);
  const [buka, setBuka] = useState<Record<string, boolean>>({});
  const [form, setForm] = useState<Form | null>(null);
  const [kirim, setKirim] = useState(false);
  const [fotoSibuk, setFotoSibuk] = useState(false);
  const [jmlFoto, setJmlFoto] = useState<Record<string, number>>({});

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
    toast(pesan);
    await muatData();
  }

  /** Aksi tanpa isian: tanya dulu, kirim, lalu toast. `kirim` mengunci tombol selama proses. */
  async function jalankan(tanya: Parameters<typeof konfirmasi>[0], body: Record<string, unknown>, pesan: string) {
    if (!(await konfirmasi(tanya))) return;
    setKirim(true);
    const err = await patch(body);
    if (err) {
      toast(err, { gagal: true });
      await muatData(); // 271
    } else await selesai(pesan);
    setKirim(false);
  }

  const reset = (i: Item) =>
    jalankan(
      { judul: `Kembalikan "${i.nama_responden}" ke status Belum?`, labelYa: "Kembalikan" },
      { aksi: "STATUS", sampel_id: i.sampel_id, status: "BELUM" },
      `${i.nama_responden}: status dikembalikan ke Belum.`,
    );

  const batalGanti = (i: Item) =>
    jalankan(
      { judul: `Batalkan penggantian "${i.nama_responden}"?`, labelYa: "Batalkan penggantian", bahaya: true },
      { aksi: "BATAL_GANTI", utama_id: i.sampel_id },
      `${i.nama_responden}: penggantian dibatalkan.`,
    );

  const habisCadangan = () =>
    jalankan(
      {
        judul: "Tandai cadangan Anda sudah habis?",
        pesan: "Pengawas/pengelola akan mengalihkan sampel utama non-respon Anda ke cadangan petugas lain.",
        labelYa: "Tandai habis",
      },
      { aksi: "HABIS_CADANGAN" },
      "Permintaan pengalihan terkirim. Menunggu pengawas/pengelola.",
    );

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
    setPesanGalat(null);
    const alasan = jenis === "NON_RESPON" ? i.alasan_non_respon ?? "" : "";
    const catatan = hapusPenandaHabis(i.catatan_petugas) ?? "";
    setForm({
      id: i.sampel_id,
      jenis,
      alasan,
      catatan,
      awal: `${alasan}\n${catatan}`,
      cadId: "",
      cadangan: null,
      muatCad: jenis === "GANTI",
      galat: null,
    });
    if (jenis === "GANTI") void muatCadangan(i.sampel_id);
  }

  async function tutupLembar() {
    if (kirim || !form) return;
    if (fotoSibuk) {
      toast("Tunggu sampai foto selesai diproses.");
      return;
    }
    const berubah = form.jenis !== "LIHAT" && (`${form.alasan}\n${form.catatan}` !== form.awal || !!form.cadId);
    if (berubah && !(await konfirmasi({ judul: "Buang isian yang belum disimpan?", labelYa: "Buang", bahaya: true }))) return;
    setForm(null);
  }
  useLapis(!!form, () => void tutupLembar());
  const refLembar = useKunciFokus(!!form);
  // Esc sama dengan tombol Kembali; diabaikan bila dialog, menu, atau daftar pilihan sedang terbuka.
  useEffect(() => {
    if (!form) return;
    const tekan = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented || document.querySelector("dialog[open]") || refLembar.current?.querySelector('[aria-expanded="true"]')) return;
      void tutupLembar();
    };
    window.addEventListener("keydown", tekan);
    return () => window.removeEventListener("keydown", tekan);
  });

  async function simpanForm() {
    if (!form) return;
    const f = form;
    if (f.jenis === "LIHAT") return;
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
    const nama = items.find((x) => x.sampel_id === f.id)?.nama_responden ?? "Sampel";
    if (err) {
      setForm((x) => (x ? { ...x, galat: err } : x));
      await muatData(); // 271
    } else await selesai(f.jenis === "GANTI" ? `${nama}: diganti dengan cadangan.` : `${nama}: ${f.jenis === "BERHASIL" ? "Berhasil" : "Non-respon"} disimpan.`);
    setKirim(false);
  }

  const kelompok = useMemo(() => kelompokkanSampel(items, { q, tampilCadangan: tampilCad }), [items, q, tampilCad]);
  const pencarian = q.trim() !== "";
  const semuaTampil = kelompok.flatMap((k) => k.desa.flatMap((d) => d.items));
  const cocok = (x: ItemMobile, kode: typeof saring) => kode === "SEMUA" || (kode === "BELUM") === (x.status_sampel === "BELUM");
  // Disaring sesudah dikelompokkan agar hitungan per desa tetap utuh.
  const tampil = kelompok
    .map((k) => ({ ...k, desa: k.desa.map((d) => ({ ...d, items: d.items.filter((x) => cocok(x, saring)) })).filter((d) => d.items.length > 0) }))
    .filter((k) => k.desa.length > 0);
  const jumlahTampil = semuaTampil.filter((x) => cocok(x, saring)).length;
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
        <h1 className="break-words text-xl font-semibold leading-snug text-slate-900">{meta?.nama_kegiatan || (muat ? "Memuat…" : "Kegiatan")}</h1>
        {meta && (
          <div className="mt-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-slate-700">{meta.utama > 0 ? `Selesai ${meta.ditangani} / ${meta.utama} sampel (termasuk non-respon)` : "Belum ada sampel untuk Anda"}</span>
              <span className="font-semibold tabular-nums text-slate-900">{persen}%</span>
            </div>
            <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-slate-100">
              <div className={`h-full rounded-full transition-all duration-300 ${meta.utama > 0 && persen === 100 ? "bg-emerald-500" : "bg-blue-500"}`} style={{ width: `${persen}%` }} />
            </div>
            {(meta.arsip || meta.wajib_foto_sampel) && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {meta.arsip && <span className="rounded-md bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800">Arsip · hanya-lihat</span>}
                {meta.wajib_foto_sampel && <span className="rounded-md bg-blue-50 px-2 py-0.5 text-xs font-medium text-blue-800">Wajib foto (min. 1 sebelum Berhasil)</span>}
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
            <button type="button" disabled={kirim} onClick={() => void habisCadangan()} className={`${TOMBOL} ui-btn-sekunder mt-3 w-full`}>
              {kirim ? <Sibuk>Mengirim…</Sibuk> : "Cadangan saya habis"}
            </button>
          )}
        </div>
      )}

      <div className="sticky top-[52px] z-10 -mx-4 border-b border-slate-200 bg-slate-50 px-4 py-2 lg:top-[49px] lg:-mx-6 lg:px-6">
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
        <div className="mt-2 grid grid-cols-3 gap-1.5 lg:max-w-md" role="group" aria-label="Saring status">
          {([["SEMUA", "Semua"], ["BELUM", "Belum"], ["SELESAI", "Selesai"]] as const).map(([kode, label]) => (
            <button
              key={kode}
              type="button"
              aria-pressed={saring === kode}
              onClick={() => {
                setSaring(kode);
                setBuka({});
              }}
              className={`min-h-11 rounded-lg border-2 text-sm font-semibold ${saring === kode ? "border-blue-600 bg-blue-50 text-blue-800" : "border-slate-200 bg-white text-slate-700"}`}
            >
              {label} ({semuaTampil.filter((x) => cocok(x, kode)).length})
            </button>
          ))}
        </div>
        <label className="flex min-h-11 items-center gap-2 text-sm text-slate-600">
          <input type="checkbox" checked={tampilCad} onChange={(e) => setTampilCad(e.target.checked)} className="h-5 w-5" />
          Tampilkan cadangan yang belum dipakai
        </label>
      </div>

      <DokumentasiUmumPanel kegiatanId={String(params.id)} />

      {pesanGalat && (
        <KeadaanGagal
          pesan={pesanGalat}
          onCobaLagi={() => {
            setPesanGalat(null);
            setMuat(true);
            void muatData();
          }}
        />
      )}
      {muat && <Skeleton baris={5} />}
      {!muat && !pesanGalat && jumlahTampil === 0 && (
        <p className="rounded-xl border border-dashed border-slate-300 bg-white p-4 text-sm text-slate-500">
          {saring !== "SEMUA" && semuaTampil.length > 0 ? `Tidak ada sampel berstatus ${saring === "BELUM" ? "Belum" : "Selesai"}.` : pencarian ? "Tidak ada sampel yang cocok dengan pencarian." : "Belum ada sampel untuk Anda pada kegiatan ini."}
        </p>
      )}

      {tampil.map((kec) => (
        <section key={kec.nama_kec} className="space-y-2">
          <h2 className="px-1 pt-2 text-base font-semibold text-slate-900">Kecamatan {kec.nama_kec}</h2>
          {kec.desa.map((d) => {
            const terbuka = pencarian ? true : buka[d.kunci] ?? (saring !== "SEMUA" || d.belum > 0);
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
                      const ruta = kunciRuta(i.no_urut_ruta);
                      const nFoto = jmlFoto[i.sampel_id] ?? i.jumlah_foto ?? 0;
                      const bisaDibuka = i.bisa_ubah || nFoto > 0;
                      const konteks = konteksSampel(i);
                      const isi = (
                        <>
                          <span className="min-w-0 flex-1">
                            <span className="flex items-start gap-1.5">
                              <span className="pt-0.5 text-xs font-medium tabular-nums text-slate-500">{!ruta.kosong ? `R${ruta.teks}` : `${idx + 1}.`}</span>
                              <span className="min-w-0 break-words text-sm font-semibold text-slate-900">{i.nama_responden}</span>
                            </span>
                            <span className="mt-1 flex flex-wrap items-center gap-1.5">
                              <BadgeSampel i={i} />
                              {nFoto > 0 && <span className="text-xs text-slate-500">{nFoto} foto</span>}
                            </span>
                            {(i.alamat || i.nks) && <span className="mt-0.5 block truncate text-xs text-slate-500">{[i.alamat, i.nks ? `NKS ${i.nks}` : ""].filter(Boolean).join(" · ")}</span>}
                            {konteks.length > 0 && <span className="mt-0.5 block text-xs text-slate-600">{konteks.join(" · ")}</span>}
                          </span>
                          {bisaDibuka && <span className="text-slate-400" aria-hidden="true">›</span>}
                        </>
                      );
                      return (
                        <li key={i.sampel_id} className={LATAR_BARIS[i.status_sampel] ?? ""}>
                          {bisaDibuka ? (
                            <button type="button" onClick={() => bukaForm(i, "LIHAT")} className="flex min-h-14 w-full items-center gap-2 px-3.5 py-2.5 text-left hover:bg-blue-50 hover:shadow-[inset_4px_0_0_var(--color-blue-600)]">
                              {isi}
                            </button>
                          ) : (
                            <div className="flex items-center gap-2 px-3.5 py-2.5">{isi}</div>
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

      {form && lembar()}
    </div>
  );

  function lembar() {
    const f = form;
    const i = items.find((x) => x.sampel_id === f?.id);
    if (!f || !i) return null;
    const bisaStatus = i.bisa_ubah && periksaUbahStatus(i) === null;
    const wajibFoto = !!meta?.wajib_foto_sampel;
    const nFoto = jmlFoto[i.sampel_id] ?? i.jumlah_foto ?? 0;
    const ruta = kunciRuta(i.no_urut_ruta);
    const konteks = konteksSampel(i);
    const lihat = f.jenis === "LIHAT";
    const butuhFoto = f.jenis === "BERHASIL" && wajibFoto && nFoto < 1;
    const aksi: Aksi[] = [];
    if (i.bisa_ubah) {
      if (bisaStatus && i.status_sampel !== "BELUM") aksi.push({ teks: "Kembalikan ke Belum", jalan: () => void reset(i), mati: kirim });
      if (bisaDiganti(i)) aksi.push({ teks: "Ganti cadangan", jalan: () => bukaForm(i, "GANTI"), mati: kirim });
      if (bisaBatalGanti(i) && !i.dialihkan_ke) aksi.push({ teks: "Batalkan penggantian", nada: "bahaya", jalan: () => void batalGanti(i), mati: kirim });
    }

    return (
      <div ref={refLembar} className="fixed inset-0 z-40 lg:flex lg:items-center lg:justify-center lg:bg-black/40 lg:p-6" role="dialog" aria-modal="true" aria-label={`Sampel ${i.nama_responden}`}>
        <div className="flex h-full w-full flex-col bg-white lg:h-auto lg:max-h-full lg:max-w-2xl lg:rounded-2xl lg:shadow-xl">
          <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-3 py-2">
            <button type="button" disabled={kirim || fotoSibuk} onClick={() => void tutupLembar()} className="min-h-11 rounded-lg px-2 text-sm font-semibold text-blue-700 disabled:opacity-50">
              ← Kembali
            </button>
            {aksi.length > 0 && <MenuAksi label="Aksi lainnya" aksi={aksi} sibuk={kirim || fotoSibuk} />}
          </div>

          <div className="flex-1 space-y-3 overflow-y-auto px-4 py-3">
            <div>
              <h2 className="break-words text-base font-semibold text-slate-900">{i.nama_responden}</h2>
              <p className="mt-1">
                <BadgeSampel i={i} />
              </p>
              <p className="mt-1 text-sm text-slate-600">{[i.alamat, i.nks ? `NKS ${i.nks}` : "", !ruta.kosong ? `Ruta ${ruta.teks}` : ""].filter(Boolean).join(" · ")}</p>
              {konteks.length > 0 && <p className="mt-1 text-sm text-slate-600">{konteks.join(" · ")}</p>}
            </div>

            {f.jenis === "GANTI" && (
              <div>
                <p className="mb-1 text-sm font-medium text-slate-700">Pilih sampel cadangan pengganti</p>
                {f.muatCad && <Skeleton baris={3} />}
                {f.cadangan && f.cadangan.length === 0 && <p className="text-sm text-slate-500">Tidak ada sampel cadangan yang tersedia.</p>}
                <div className="space-y-2">
                  {f.cadangan?.map((c) => (
                    <label key={c.sampel_id} className={`flex min-h-12 cursor-pointer items-start gap-3 rounded-xl border bg-white p-3 text-sm ${f.cadId === c.sampel_id ? "border-purple-500" : "border-slate-200"}`}>
                      <input type="radio" name={`cad-${i.sampel_id}`} checked={f.cadId === c.sampel_id} onChange={() => setForm({ ...f, cadId: c.sampel_id })} className="mt-1 h-4 w-4" />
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
            {(f.jenis === "BERHASIL" || (lihat && (nFoto > 0 || bisaStatus))) && (
              <SampelFotoPanel
                key={i.sampel_id}
                kegiatanId={id}
                sampelId={i.sampel_id}
                bisaUbah={i.bisa_ubah}
                besar
                onSibuk={setFotoSibuk}
                onJumlah={(n) => setJmlFoto((p) => (p[i.sampel_id] === n ? p : { ...p, [i.sampel_id]: n }))}
              />
            )}
            {(f.jenis === "NON_RESPON" || f.jenis === "GANTI") && (
              <input
                value={f.alasan}
                onChange={(e) => setForm({ ...f, alasan: e.target.value })}
                maxLength={300}
                aria-label={f.jenis === "GANTI" ? "Alasan penggantian" : "Alasan non-respon"}
                placeholder={f.jenis === "GANTI" ? "Alasan penggantian (wajib)" : "Alasan non-respon (wajib)"}
                className="h-12 w-full rounded-xl border border-slate-300 bg-white px-3 text-base"
              />
            )}
            {(f.jenis === "BERHASIL" || f.jenis === "NON_RESPON") && (
              <textarea
                value={f.catatan}
                onChange={(e) => setForm({ ...f, catatan: e.target.value })}
                maxLength={500}
                rows={2}
                aria-label="Catatan petugas"
                placeholder="Catatan petugas (opsional)"
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-base"
              />
            )}
            {butuhFoto && <p className="text-sm text-amber-700">Ambil minimal 1 foto untuk dapat menyimpan status Berhasil.</p>}
            {f.galat && <p role="alert" className="rounded-lg bg-red-50 p-2 text-sm text-red-700">{f.galat}</p>}
          </div>

          {(!lihat || bisaStatus) && (
            <div className="flex gap-2 border-t border-slate-200 px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
              {lihat ? (
                <>
                  {i.status_sampel !== "NON_RESPON" && (
                    <button type="button" disabled={kirim || fotoSibuk} onClick={() => bukaForm(i, "BERHASIL")} className={`${TOMBOL} ui-btn-utama min-h-12 flex-1`}>
                      {i.status_sampel === "BERHASIL" ? "Ubah catatan" : "Berhasil"}
                    </button>
                  )}
                  {i.status_sampel !== "BERHASIL" && (
                    <button type="button" disabled={kirim || fotoSibuk} onClick={() => bukaForm(i, "NON_RESPON")} className={`${TOMBOL} ui-btn-sekunder min-h-12 flex-1`}>
                      {i.status_sampel === "NON_RESPON" ? "Ubah alasan" : "Non-respon"}
                    </button>
                  )}
                </>
              ) : (
                <>
                  <button type="button" disabled={kirim || fotoSibuk || butuhFoto} onClick={() => void simpanForm()} className={`${TOMBOL} ui-btn-utama min-h-12 flex-1`}>
                    {kirim ? <Sibuk>Menyimpan…</Sibuk> : f.jenis === "GANTI" ? "Ganti sampel" : f.jenis === "BERHASIL" ? "Simpan: Berhasil" : "Simpan: Non-respon"}
                  </button>
                  <button type="button" disabled={kirim || fotoSibuk} onClick={() => bukaForm(i, "LIHAT")} className={`${TOMBOL} ui-btn-sekunder min-h-12`}>
                    Batal
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    );
  }
}

function BadgeSampel({ i }: { i: Item }) {
  return (
    <span className="inline-flex flex-wrap gap-1.5">
      <Status jenis={JENIS_STATUS_SAMPEL[i.status_sampel] ?? "netral"}>{NAMA_STATUS_SAMPEL[i.status_sampel] ?? i.status_sampel}</Status>
      <span className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-xs text-slate-600">{i.jenis_sampel === "UTAMA" ? "Utama" : "Cadangan"}</span>
    </span>
  );
}

function konteksSampel(i: Item): string[] {
  const catatan = hapusPenandaHabis(i.catatan_petugas);
  return [
    i.diganti_oleh ? `Diganti: ${i.diganti_oleh}` : "",
    i.pengganti_untuk ? `Pengganti: ${i.pengganti_untuk}` : "",
    i.alasan_non_respon ? `Alasan: ${i.alasan_non_respon}` : "",
    i.titipan_dari ? labelTitipan(i.titipan_dari) : "",
    i.dialihkan_ke ? `Dialihkan ke: ${i.dialihkan_ke}` : "",
    punyaPenandaHabis(i.catatan_petugas) ? "Cadangan habis ditandai" : "",
    catatan ? `Catatan: ${catatan}` : "",
    i.keterangan || "",
  ].filter(Boolean);
}
