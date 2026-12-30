"use client";
// P6.1c — Formulir laporan perjadin bertahap (ala Google Form), sesuai Aturan 20 (v5.3) & kontrak P6.1b.
// Langkah: 0 Perjalanan · 1 Kegiatan berjam · 2 Foto · 3 Tinjau & ajukan.
// Tanpa SPD/kendaraan/judul/lokasi teks; tanpa nominal (petugas hanya melihat lama hari).
import { useEffect, useMemo, useState, type ReactNode } from "react";
import PerjadinFotoPanel from "./PerjadinFotoPanel";
import { MIN_FOTO_PERJADIN } from "@/lib/perjadin";
import { labelWilayah, urutKode } from "@/lib/wilayah";
import PilihCari from "@/components/PilihCari";
import { TombolProses, konfirmasi, toast } from "@/components/umpan-balik";
import { useLapis } from "@/components/tombolKembali";
import { formatTanggalKegiatan } from "@/lib/format-tanggal";
import {
  MAKS_BUTIR_PERJADIN,
  MAKS_LAMA_HARI,
  galatLangkah,
  hariDalamRentang,
  hitungLamaHari,
  periksaTanggalTugas,
  pesanBentrok,
  tanggalBentrok,
  type MasaTugas,
} from "@/lib/perjadin";
import { bacaDraf, bacaRiwayat, cariSaran, catatRiwayat, hapusDraf, hapusRiwayat, kunciDraf, simpanDraf } from "@/lib/draf";
import { Status } from "@/components/ui";

export interface ItemLaporan {
  perjadin_id: string;
  perjadin_ke: number;
  petugas_nama: string | null;
  milik_saya: boolean;
  tgl_berangkat: string;
  tgl_kembali: string;
  lama_hari: number;
  kec_asal_id: string | null;
  kec_asal_nama?: string | null;
  kec_tujuan_id: string | null;
  kec_tujuan_nama: string | null;
  desa_tujuan_id: string | null;
  desa_tujuan_nama: string | null;
  lokasi_spesifik?: string | null; // laporan lama (sebelum Aturan 20)
  nama_dikunjungi: string;
  status_laporan: string;
  catatan_verifikasi: string | null;
  bisa_ubah: boolean;
  kegiatan: { urutan: number; jam_mulai: string; jam_selesai: string; uraian: string }[];
  foto: { foto_id: string; urutan: number; thumb_url: string; drive_url: string }[];
}

export interface OpsiForm {
  kec_asal_id: string | null;
  kecamatan: { kec_id: string; kode_kec: string; nama_kec: string }[];
  desa: { desa_id: string; kec_id: string; kode_desa: string; nama_desa: string }[];
  tarif_tersedia: { kec_asal_id: string; kec_tujuan_id: string }[];
  tanggal_terpakai: string[];
  kegiatan: { kegiatan_id: string; kode_kegiatan: string; nama_kegiatan: string; maks: number; terpakai: number; sisa: number; masa: MasaTugas }[];
  hari_ini: string;
  uid: string;
}

interface Form {
  tgl_berangkat: string;
  tgl_kembali: string;
  kec_tujuan_id: string;
  desa_tujuan_id: string;
  nama_dikunjungi: string;
  kegiatan: { jam_mulai: string; jam_selesai: string; uraian: string }[];
}

interface Draf {
  dasar: string;
  kegiatanId: string;
  f: Form;
  asalPilih: string;
  banyakHari: boolean;
}

/** Sidik isian versi server; server memangkas spasi, jadi disamakan dulu. */
const sidik = (f: Form) => JSON.stringify(f, (_, v) => (typeof v === "string" ? v.replace(/\r/g, "").trim() : v));

const NAMA_LANGKAH = ["Perjalanan", "Kegiatan", "Foto", "Tinjau"];
const BULAN = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
const kelasInput = "w-full rounded-lg border border-slate-300 bg-white px-3 py-3 text-base text-slate-900";
const kelasLabel = "mb-1 block text-sm font-medium text-slate-700";

const dua = (n: number) => String(n).padStart(2, "0");

/** Jam 24 jam (nilai "HH:MM") lewat dua pilihan; di HP tinggal digulir, tanpa mengetik. */
function PilihJam({ label, nilai, onUbah }: { label: string; nilai: string; onUbah: (v: string) => void }) {
  const [j = "", m = ""] = nilai.split(":");
  const menit = Array.from({ length: 12 }, (_, i) => dua(i * 5));
  if (m && !menit.includes(m)) menit.push(m);
  menit.sort();
  return (
    <div>
      <span className="mb-1 block text-xs text-slate-600">{label.startsWith("Jam mulai") ? "Mulai" : "Selesai"}</span>
      <div className="flex items-center gap-1">
        <select aria-label={`${label}: jam`} className={kelasInput} value={j} onChange={(e) => onUbah(e.target.value ? `${e.target.value}:${m || "00"}` : "")}>
          <option value="">--</option>
          {Array.from({ length: 24 }, (_, i) => dua(i)).map((x) => <option key={x}>{x}</option>)}
        </select>
        <span>:</span>
        <select aria-label={`${label}: menit`} className={kelasInput} value={m} disabled={!j} onChange={(e) => onUbah(`${j}:${e.target.value}`)}>
          {!j && <option value="">--</option>}
          {menit.map((x) => <option key={x}>{x}</option>)}
        </select>
      </div>
    </div>
  );
}

function tambahHari(iso: string, n: number): string {
  const t = Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) + n * 86400000;
  return new Date(t).toISOString().slice(0, 10);
}

/** Kalender bulanan sederhana; tanggal nonaktif tidak bisa dipilih (Aturan 20g). */
function Kalender({
  nilai,
  bulanAwal,
  nonaktif,
  tandai,
  onPilih,
}: {
  nilai: string;
  bulanAwal: string;
  nonaktif: (iso: string) => boolean;
  tandai?: (iso: string) => boolean;
  onPilih: (iso: string) => void;
}) {
  const [bulan, setBulan] = useState((nilai || bulanAwal).slice(0, 7));
  const [y, m] = bulan.split("-").map(Number);
  const offset = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7; // Senin = 0
  const jumlah = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const geser = (d: number) => setBulan(new Date(Date.UTC(y, m - 1 + d, 1)).toISOString().slice(0, 7));
  const sel: (number | null)[] = [...Array(offset).fill(null), ...Array.from({ length: jumlah }, (_, i) => i + 1)];
  return (
    <div className="rounded-lg border border-slate-300 bg-white p-2">
      <div className="mb-1 flex items-center justify-between">
        <button type="button" onClick={() => geser(-1)} className="min-h-11 min-w-11 rounded px-3 py-2 text-lg text-blue-700" aria-label="Bulan sebelumnya">‹</button>
        <span className="text-sm font-semibold text-slate-900">{BULAN[m - 1]} {y}</span>
        <button type="button" onClick={() => geser(1)} className="min-h-11 min-w-11 rounded px-3 py-2 text-lg text-blue-700" aria-label="Bulan berikutnya">›</button>
      </div>
      <div className="grid grid-cols-7 text-center text-xs text-slate-500">
        {["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"].map((h) => <div key={h} className="py-1">{h}</div>)}
      </div>
      <div className="grid grid-cols-7 gap-0.5 text-center">
        {sel.map((d, i) => {
          if (d === null) return <div key={`k${i}`} />;
          const iso = `${bulan}-${String(d).padStart(2, "0")}`;
          const mati = nonaktif(iso);
          const dipilih = iso === nilai;
          const dalam = !dipilih && !!tandai?.(iso);
          return (
            <button
              key={iso}
              type="button"
              disabled={mati}
              onClick={() => onPilih(iso)}
              aria-pressed={dipilih}
              className={`aspect-square rounded-md text-sm lg:aspect-auto lg:h-9 lg:hover:ring-1 lg:hover:ring-blue-400 ${
                dipilih ? "bg-blue-600 font-semibold text-white" : dalam ? "bg-blue-100 text-blue-900" : mati ? "text-slate-300 line-through" : "text-slate-900 active:bg-slate-100"
              }`}
            >
              {d}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function BarisTanggal({ teks, onUbah }: { teks: string; onUbah: () => void }) {
  return (
    <button type="button" onClick={onUbah} className="flex min-h-12 w-full items-center justify-between gap-3 rounded-lg border border-slate-300 bg-white px-3 text-left text-base text-slate-900">
      <span>{teks}</span>
      <span className="shrink-0 text-sm font-semibold text-blue-700">Ubah</span>
    </button>
  );
}

function BagianTinjau({ judul, onUbah, children }: { judul: string; onUbah: () => void; children: ReactNode }) {
  return (
    <section className="rounded-xl border border-slate-200 bg-white px-3 pb-3 text-slate-800">
      <div className="flex items-center justify-between">
        <h3 className="font-semibold text-slate-900">{judul}</h3>
        <button type="button" onClick={onUbah} aria-label={`Ubah ${judul}`} className="min-h-11 px-2 font-semibold text-blue-700">Ubah</button>
      </div>
      <div className="space-y-1">{children}</div>
    </section>
  );
}

/** Uraian kegiatan dengan saran dari laporan yang pernah diajukan di perangkat ini. */
function UraianSaran({ uid, label, nilai, onUbah }: { uid: string; label: string; nilai: string; onUbah: (v: string) => void }) {
  const [fokus, setFokus] = useState(false);
  const [riwayat, setRiwayat] = useState(() => bacaRiwayat(uid));
  const saran = fokus ? cariSaran(riwayat, nilai) : [];
  return (
    <div onFocus={() => setFokus(true)} onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setFokus(false)}>
      <textarea rows={3} maxLength={300} placeholder="Uraian kegiatan" aria-label={label} className={kelasInput} value={nilai} onChange={(e) => onUbah(e.target.value)} />
      {saran.length > 0 && (
        <ul className="mt-1 divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white text-sm">
          {saran.map((t) => (
            <li key={t} className="flex items-stretch">
              <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => onUbah(t.slice(0, 300))} className="min-h-11 flex-1 px-3 py-2 text-left text-slate-900 hover:bg-blue-50">
                {t}
              </button>
              <button
                type="button"
                aria-label={`Hapus saran: ${t}`}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  hapusRiwayat(uid, t);
                  setRiwayat(bacaRiwayat(uid));
                }}
                className="min-w-11 px-3 text-slate-400 hover:text-red-700"
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const tglPeriode = (iso: string) =>
  new Date(`${iso.slice(0, 10)}T00:00:00Z`).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/** Masa tugas pada kegiatan yang dipilih. */
const masaDari = (opsi: OpsiForm, id: string): MasaTugas => opsi.kegiatan.find((k) => k.kegiatan_id === id)?.masa ?? { mulai: null, selesai: null };

function awalForm(awal: ItemLaporan | null, opsi: OpsiForm, terpakai: Set<string>, masa: MasaTugas): Form {
  if (awal) {
    return {
      tgl_berangkat: awal.tgl_berangkat,
      tgl_kembali: awal.tgl_kembali,
      kec_tujuan_id: awal.kec_tujuan_id ?? "",
      desa_tujuan_id: awal.desa_tujuan_id ?? "",
      nama_dikunjungi: awal.nama_dikunjungi,
      kegiatan: awal.kegiatan.length
        ? awal.kegiatan.map((b) => ({ jam_mulai: b.jam_mulai.slice(0, 5), jam_selesai: b.jam_selesai.slice(0, 5), uraian: b.uraian }))
        : [{ jam_mulai: "", jam_selesai: "", uraian: "" }],
    };
  }
  // Tanggal awal: hari bebas terbaru yang masih di dalam masa tugas.
  let tgl = masa.selesai && masa.selesai < opsi.hari_ini ? masa.selesai : opsi.hari_ini;
  for (let i = 0; i < 60 && terpakai.has(tgl); i++) tgl = tambahHari(tgl, -1);
  if (terpakai.has(tgl) || periksaTanggalTugas(tgl, tgl, masa, opsi.hari_ini)) tgl = "";
  return {
    tgl_berangkat: tgl,
    tgl_kembali: tgl,
    kec_tujuan_id: "",
    desa_tujuan_id: "",
    nama_dikunjungi: "",
    kegiatan: [{ jam_mulai: "", jam_selesai: "", uraian: "" }],
  };
}

export default function LaporanWizard({
  kegiatanId: kegiatanAwal,
  opsi,
  awal,
  nomorKe,
  contoh,
  onSelesai,
  onBatal,
  namaKegiatan,
}: {
  namaKegiatan?: string;
  kegiatanId: string;
  opsi: OpsiForm;
  awal: ItemLaporan | null;
  nomorKe: number | null;
  /** Laporan terakhir milik petugas, untuk disalin ke laporan baru. */
  contoh?: ItemLaporan | null;
  onSelesai: (kegiatanIdDipakai: string) => void;
  onBatal: () => void;
}) {
  // Tanggal terpakai milik laporan yang sedang diubah tidak dihitung (Bagian 10, catatan 5).
  const terpakai = useMemo(() => {
    const s = new Set(opsi.tanggal_terpakai.map((x) => String(x).slice(0, 10)));
    if (awal?.status_laporan === "REVISI") for (const h of hariDalamRentang(awal.tgl_berangkat, awal.tgl_kembali)) s.delete(h);
    return s;
  }, [opsi.tanggal_terpakai, awal]);

  const [langkah, setLangkah] = useState(0);
  const [kegiatanId, setKegiatanId] = useState(kegiatanAwal);
  const [f, setF] = useState<Form>(() => awalForm(awal, opsi, terpakai, masaDari(opsi, kegiatanAwal)));
  const [asalPilih, setAsalPilih] = useState("");
  const [banyakHari, setBanyakHari] = useState(!!awal && awal.tgl_berangkat !== awal.tgl_kembali);
  const [perjadinId, setPerjadinId] = useState<string | null>(awal?.perjadin_id ?? null);
  const [jumlahFoto, setJumlahFoto] = useState(awal?.foto.length ?? 0);
  const [galat, setGalat] = useState("");
  const [sibuk, setSibuk] = useState(false);
  const [mengunggah, setMengunggah] = useState(false);
  const terkunci = sibuk || mengunggah;
  const revisi = awal?.status_laporan === "REVISI";
  const dasar = `/api/kegiatan/${kegiatanId}/perjadin`;
  const masa = masaDari(opsi, kegiatanId);
  const luarTugas = (iso: string) => periksaTanggalTugas(iso, iso, masa, opsi.hari_ini) !== null;
  // Isian yang belum tersimpan di server.
  const [tersimpan, setTersimpan] = useState(() => JSON.stringify([f, asalPilih]));
  const kotor = JSON.stringify([f, asalPilih]) !== tersimpan;
  const [kalender, setKalender] = useState<"" | "berangkat" | "kembali">("");
  const [butirBuka, setButirBuka] = useState(0);
  const tutup = useLapis(true, () => {
    if (terkunci) return;
    if (langkah > 0) {
      setGalat("");
      setLangkah((l) => l - 1);
    } else void keluar();
  });

  // C1: draf di perangkat. Selama draf lama belum dipilih (lanjutkan/buang), tidak ditimpa.
  const kunci = kunciDraf(opsi.uid, kegiatanAwal, perjadinId);
  const [dasarAwal] = useState(() => (awal ? sidik(f) : ""));
  const [tawaran, setTawaran] = useState<Draf | null>(() => {
    const d = bacaDraf<Draf>(kunci);
    // Laporan di server sudah berubah sejak draf dibuat: draf diabaikan agar tidak menimpa.
    return d && (!awal || d.dasar === dasarAwal) ? d : null;
  });

  useEffect(() => {
    if (tawaran) return;
    if (!kotor) return hapusDraf(kunci);
    // Sesudah disimpan ke server dalam sesi ini, dasarnya adalah isian yang terakhir tersimpan.
    const [fServer] = JSON.parse(tersimpan) as [Form, string];
    simpanDraf(kunci, { dasar: perjadinId ? sidik(fServer) : "", kegiatanId, f, asalPilih, banyakHari } satisfies Draf);
  }, [tawaran, kotor, kunci, tersimpan, perjadinId, kegiatanId, f, asalPilih, banyakHari]);

  function lanjutkanDraf(d: Draf) {
    setF(d.f);
    setAsalPilih(d.asalPilih);
    setBanyakHari(d.banyakHari);
    if (!awal && opsi.kegiatan.some((k) => k.kegiatan_id === d.kegiatanId && k.sisa > 0)) setKegiatanId(d.kegiatanId);
    setTawaran(null);
  }

  useEffect(() => {
    if (!kotor && !mengunggah) return;
    const cegah = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", cegah);
    return () => window.removeEventListener("beforeunload", cegah);
  }, [kotor, mengunggah]);

  async function keluar() {
    if (terkunci) return;
    if (kotor && !(await konfirmasi({ judul: "Buang isian yang belum disimpan?", labelYa: "Buang", bahaya: true }))) return;
    if (!tawaran) hapusDraf(kunci);
    tutup(() => (perjadinId ? onSelesai(kegiatanId) : onBatal()));
  }

  const butirLengkap = (b: Form["kegiatan"][number]) => b.jam_mulai.length === 5 && b.jam_selesai.length === 5 && !!b.uraian.trim();

  const pilihanKegiatan = opsi.kegiatan.filter((k) => k.sisa > 0 || k.kegiatan_id === kegiatanId);
  const tampilDropdown = !awal && !perjadinId && pilihanKegiatan.length > 1;

  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((p) => ({ ...p, [k]: v }));
  const setButir = (i: number, k: "jam_mulai" | "jam_selesai" | "uraian", v: string) =>
    setF((p) => ({ ...p, kegiatan: p.kegiatan.map((b, j) => (j === i ? { ...b, [k]: v } : b)) }));

  const kembaliEfektif = banyakHari ? f.tgl_kembali : f.tgl_berangkat;
  const lama = hitungLamaHari(f.tgl_berangkat, kembaliEfektif);
  const desaPilihan = useMemo(
    () => urutKode(opsi.desa.filter((d) => d.kec_id === f.kec_tujuan_id), (d) => d.kode_desa),
    [opsi.desa, f.kec_tujuan_id],
  );
  const namaKec = opsi.kecamatan.find((k) => k.kec_id === f.kec_tujuan_id)?.nama_kec ?? "-";
  const namaDesa = opsi.desa.find((d) => d.desa_id === f.desa_tujuan_id)?.nama_desa ?? "-";
  const perluAsal = !awal?.kec_asal_id && !opsi.kec_asal_id;
  const asal = awal?.kec_asal_id || opsi.kec_asal_id || asalPilih;
  const tarifAda = !asal || !f.kec_tujuan_id || opsi.tarif_tersedia.some((t) => t.kec_asal_id === asal && t.kec_tujuan_id === f.kec_tujuan_id);

  // Tanggal kembali: tidak boleh sebelum berangkat, melewati MAKS_LAMA_HARI, atau melintasi tanggal terpakai.
  const kembaliNonaktif = (iso: string): boolean => {
    if (!f.tgl_berangkat || iso < f.tgl_berangkat) return true;
    const n = hitungLamaHari(f.tgl_berangkat, iso);
    if (n === null || n > MAKS_LAMA_HARI) return true;
    return tanggalBentrok(hariDalamRentang(f.tgl_berangkat, iso), Array.from(terpakai)).length > 0;
  };

  function payload() {
    return {
      tgl_berangkat: f.tgl_berangkat,
      tgl_kembali: kembaliEfektif,
      ...(asal ? { kec_asal_id: asal } : {}),
      kec_tujuan_id: f.kec_tujuan_id,
      desa_tujuan_id: f.desa_tujuan_id,
      nama_dikunjungi: f.nama_dikunjungi,
      kegiatan: f.kegiatan,
    };
  }

  async function salin(c: ItemLaporan) {
    const terisi = f.nama_dikunjungi.trim() || f.kegiatan.some((b) => b.uraian.trim());
    if (terisi && !(await konfirmasi({ judul: "Ganti isian dengan laporan sebelumnya?", labelYa: "Ganti" }))) return;
    const desa = opsi.desa.find((d) => d.desa_id === c.desa_tujuan_id && d.kec_id === c.kec_tujuan_id);
    setF((p) => ({
      ...p,
      kec_tujuan_id: opsi.kecamatan.some((k) => k.kec_id === c.kec_tujuan_id) ? c.kec_tujuan_id! : "",
      desa_tujuan_id: desa?.desa_id ?? "",
      nama_dikunjungi: c.nama_dikunjungi,
      kegiatan: c.kegiatan.length ? c.kegiatan.map((b) => ({ jam_mulai: b.jam_mulai.slice(0, 5), jam_selesai: b.jam_selesai.slice(0, 5), uraian: b.uraian })) : p.kegiatan,
    }));
    setButirBuka(0);
    toast(`Disalin dari laporan ke-${c.perjadin_ke}. Periksa lagi sebelum diajukan.`);
  }

  async function simpan(): Promise<boolean> {
    setSibuk(true);
    setGalat("");
    try {
      const r = await fetch(dasar, {
        method: perjadinId ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...payload(), perjadin_id: perjadinId ?? undefined }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) {
        setGalat(j?.error ?? "Gagal menyimpan laporan.");
        return false;
      }
      if (!perjadinId && j?.item?.perjadin_id) setPerjadinId(j.item.perjadin_id);
      setTersimpan(JSON.stringify([f, asalPilih]));
      hapusDraf(kunci);
      return true;
    } catch {
      setGalat("Gagal menyimpan laporan. Periksa koneksi.");
      return false;
    } finally {
      setSibuk(false);
    }
  }

  async function lanjut() {
    const g =
      galatLangkah(langkah, payload()) ??
      (langkah === 0 ? periksaTanggalTugas(f.tgl_berangkat, f.tgl_kembali || f.tgl_berangkat, masa, opsi.hari_ini) : null);
    if (g) {
      if (langkah === 1) setButirBuka(Math.max(0, f.kegiatan.findIndex((b) => !butirLengkap(b))));
      setGalat(g);
      return;
    }
    if (langkah === 0 && perluAsal && !asalPilih) {
      setGalat("Kecamatan asal wajib dipilih.");
      return;
    }
    if (langkah === 0) {
      const b = tanggalBentrok(hariDalamRentang(f.tgl_berangkat, kembaliEfektif), Array.from(terpakai));
      if (b.length) {
        setGalat(pesanBentrok(b));
        return;
      }
    }
    setGalat("");
    if (langkah === 1 && !(await simpan())) return; // simpan draf otomatis agar foto bisa diunggah
    setLangkah((l) => Math.min(3, l + 1));
  }

  async function ajukan() {
    if (!perjadinId) return;
    setSibuk(true);
    setGalat("");
    try {
      const r = await fetch(dasar, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ aksi: "AJUKAN", perjadin_id: perjadinId }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) {
        setGalat(j?.error ?? "Gagal mengajukan laporan.");
        return;
      }
      catatRiwayat(opsi.uid, f.kegiatan.map((b) => b.uraian));
      toast("Laporan diajukan");
      tutup(() => onSelesai(kegiatanId));
    } catch {
      setGalat("Gagal mengajukan laporan. Periksa koneksi.");
    } finally {
      setSibuk(false);
    }
  }

  // Judul mengikuti kegiatan tujuan yang sebenarnya (bisa diganti lewat dropdown).
  const judul = opsi.kegiatan.find((k) => k.kegiatan_id === kegiatanId)?.nama_kegiatan ?? namaKegiatan;
  const nomor = awal?.perjadin_ke ?? (kegiatanId === kegiatanAwal ? nomorKe : null);

  const ringkasan = [
    ["Tanggal", f.tgl_berangkat ? `${formatTanggalKegiatan(f.tgl_berangkat, kembaliEfektif)} (${lama ?? "-"} hari)` : "-"],
    ["Tujuan", f.desa_tujuan_id ? `Desa ${namaDesa}, Kec. ${namaKec}` : "-"],
    ["Dikunjungi", f.nama_dikunjungi || "-"],
    ["Butir kegiatan", String(f.kegiatan.filter((b) => b.uraian.trim()).length)],
    ["Foto", String(jumlahFoto)],
  ];

  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-slate-50 lg:static lg:z-auto lg:grid lg:grid-cols-[260px_minmax(0,1fr)] lg:items-start lg:gap-5 lg:bg-transparent">
      {/* Desktop: langkah (bisa diklik untuk mundur) + ringkasan isian */}
      <aside className="hidden space-y-4 lg:sticky lg:top-[68px] lg:block">
        <ol className="space-y-1 rounded-2xl border border-slate-200 bg-white p-2 shadow-sm">
          {NAMA_LANGKAH.map((n, i) => (
            <li key={n}>
              <button
                type="button"
                disabled={terkunci || i >= langkah}
                aria-current={i === langkah ? "step" : undefined}
                onClick={() => {
                  setGalat("");
                  setLangkah(i);
                }}
                className={`flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm ${i === langkah ? "bg-blue-50 font-semibold text-blue-700" : i < langkah ? "text-slate-800 hover:bg-slate-50" : "text-slate-400"}`}
              >
                <span className={`flex h-6 w-6 items-center justify-center rounded-full text-xs ${i <= langkah ? "bg-blue-600 text-white" : "bg-slate-200 text-slate-500"}`}>{i < langkah ? "✓" : i + 1}</span>
                {n}
              </button>
            </li>
          ))}
        </ol>
        <dl className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4 text-sm shadow-sm">
          {ringkasan.map(([label, isi]) => (
            <div key={label}>
              <dt className="text-xs text-slate-500">{label}</dt>
              <dd className="whitespace-pre-line break-words text-slate-900">{isi}</dd>
            </div>
          ))}
        </dl>
      </aside>

    <div className="flex min-h-0 flex-1 flex-col lg:block lg:space-y-4 lg:rounded-2xl lg:border lg:border-slate-200 lg:bg-white lg:p-5 lg:shadow-sm">
      <div className="shrink-0 border-b border-slate-200 bg-white px-4 pb-3 pt-2 lg:border-0 lg:p-0">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            {judul && <p className="truncate text-sm font-semibold text-slate-900">{judul}</p>}
            <p className="text-xs text-slate-600">{nomor ? `Laporan ke-${nomor}` : "Laporan baru"} · Langkah {langkah + 1}/4</p>
          </div>
          <button type="button" disabled={terkunci} onClick={() => void keluar()} className="min-h-11 shrink-0 px-2 text-sm font-semibold text-blue-700 disabled:opacity-50">
            Tutup
          </button>
        </div>
        <div className="mt-2 flex gap-1 lg:hidden" aria-hidden>
          {NAMA_LANGKAH.map((n, i) => (
            <div key={n} className={`h-1.5 flex-1 rounded-full ${i <= langkah ? "bg-blue-600" : "bg-slate-200"}`} />
          ))}
        </div>
        <h2 className="mt-2 text-base font-semibold text-slate-900">{NAMA_LANGKAH[langkah]}</h2>
      </div>

      <div
        key={langkah}
        onFocus={(e) => {
          const el = e.target as HTMLElement;
          // Di HP, naikkan isian pencarian ke atas agar daftarnya tidak tertutup papan ketik.
          if (el.getAttribute("role") === "combobox" && window.matchMedia("(max-width: 1023px)").matches) setTimeout(() => el.parentElement?.parentElement?.scrollIntoView({ block: "start", behavior: "smooth" }), 250);
        }}
        className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-3 lg:overflow-visible lg:p-0">
      {awal?.status_laporan === "REVISI" && awal.catatan_verifikasi && (
        <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">Catatan revisi: {awal.catatan_verifikasi}</p>
      )}

      {tawaran && (
        <div className="space-y-3 rounded-lg border border-blue-300 bg-blue-50 p-3 text-sm text-blue-900">
          <p>Ada isian yang belum tersimpan di perangkat ini.</p>
          <div className="flex gap-2">
            <button type="button" onClick={() => lanjutkanDraf(tawaran)} className="ui-btn ui-btn-utama min-h-11 flex-1">
              Lanjutkan isian
            </button>
            <button type="button" onClick={() => { hapusDraf(kunci); setTawaran(null); }} className="ui-btn ui-btn-sekunder min-h-11 flex-1">
              Buang
            </button>
          </div>
        </div>
      )}

      {!tawaran && langkah === 0 && (
        <div className="space-y-4 lg:grid lg:grid-cols-[320px_minmax(0,1fr)] lg:items-start lg:gap-6 lg:space-y-0">
          {!awal && !perjadinId && contoh && kegiatanId === kegiatanAwal && (
            <button type="button" onClick={() => void salin(contoh)} className="ui-btn ui-btn-sekunder min-h-11 w-full lg:col-span-2">
              Salin tujuan dan kegiatan dari laporan ke-{contoh.perjadin_ke}
            </button>
          )}
          {tampilDropdown && (
            <div className="lg:col-span-2">
              <label className={kelasLabel}>Kegiatan</label>
              <select className={kelasInput} value={kegiatanId} onChange={(e) => setKegiatanId(e.target.value)}>
                {pilihanKegiatan.map((k) => (
                  <option key={k.kegiatan_id} value={k.kegiatan_id}>
                    {k.nama_kegiatan} (sisa {k.sisa})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="space-y-4">
          <div>
            <span className={kelasLabel}>{banyakHari ? "Tanggal berangkat" : "Tanggal perjalanan"}</span>
            {f.tgl_berangkat && kalender !== "berangkat" ? (
              <BarisTanggal teks={formatTanggalKegiatan(f.tgl_berangkat, f.tgl_berangkat)} onUbah={() => setKalender("berangkat")} />
            ) : (
              <>
                <Kalender
                  nilai={f.tgl_berangkat}
                  bulanAwal={f.tgl_berangkat || opsi.hari_ini}
                  nonaktif={(iso) => terpakai.has(iso) || luarTugas(iso)}
                  tandai={banyakHari ? (iso) => iso > f.tgl_berangkat && iso <= f.tgl_kembali : undefined}
                  onPilih={(iso) => {
                    setF((p) => ({
                      ...p,
                      tgl_berangkat: iso,
                      tgl_kembali: !banyakHari || !p.tgl_kembali || p.tgl_kembali < iso ? iso : p.tgl_kembali,
                    }));
                    setKalender("");
                  }}
                />
                {(masa.mulai || masa.selesai) && (
                  <p className="mt-1 text-xs font-medium text-slate-700">
                    Periode tugas: {masa.mulai ? tglPeriode(masa.mulai) : "…"} s.d. {masa.selesai ? tglPeriode(masa.selesai) : "…"}
                  </p>
                )}
                <p className="mt-1 text-xs text-slate-500">Tanggal yang tidak bisa dipilih: di luar periode tugas, di masa depan, atau sudah dipakai laporan lain.</p>
              </>
            )}
          </div>

          <label className="flex min-h-11 items-center gap-3 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800">
            <input
              type="checkbox"
              className="h-5 w-5"
              checked={banyakHari}
              onChange={(e) => {
                setBanyakHari(e.target.checked);
                setKalender(e.target.checked ? "kembali" : "");
                if (!e.target.checked) set("tgl_kembali", f.tgl_berangkat);
              }}
            />
            Lebih dari 1 hari
          </label>

          {banyakHari && (
            <div>
              <span className={kelasLabel}>Tanggal kembali</span>
              {f.tgl_kembali && kalender !== "kembali" ? (
                <BarisTanggal teks={formatTanggalKegiatan(f.tgl_kembali, f.tgl_kembali)} onUbah={() => setKalender("kembali")} />
              ) : (
                <Kalender
                  nilai={f.tgl_kembali}
                  bulanAwal={f.tgl_kembali || f.tgl_berangkat || opsi.hari_ini}
                  nonaktif={(iso) => kembaliNonaktif(iso) || luarTugas(iso)}
                  tandai={(iso) => iso >= f.tgl_berangkat && iso < f.tgl_kembali}
                  onPilih={(iso) => {
                    set("tgl_kembali", iso);
                    setKalender("");
                  }}
                />
              )}
            </div>
          )}

          </div>
          <div className="space-y-4">
          {perluAsal && (
            <div>
              <label className={kelasLabel}>Kecamatan asal</label>
              <PilihCari label="Kecamatan asal" className={kelasInput} value={asalPilih} onChange={setAsalPilih} opsi={urutKode(opsi.kecamatan, (k) => k.kode_kec).map((k) => ({ value: k.kec_id, label: labelWilayah(k.kode_kec, k.nama_kec) }))} />
              <p className="mt-1 text-xs text-slate-500">Muncul karena kecamatan asal bawaan instansi belum diatur Admin.</p>
            </div>
          )}
          <div>
            <label className={kelasLabel}>Kecamatan tujuan</label>
            <PilihCari
              label="Kecamatan tujuan"
              className={kelasInput}
              value={f.kec_tujuan_id}
              onChange={(v) => setF((p) => ({ ...p, kec_tujuan_id: v, desa_tujuan_id: v === p.kec_tujuan_id ? p.desa_tujuan_id : "" }))}
              opsi={urutKode(opsi.kecamatan, (k) => k.kode_kec).map((k) => ({ value: k.kec_id, label: labelWilayah(k.kode_kec, k.nama_kec) }))}
            />
          </div>
          <div>
            <label className={kelasLabel}>Desa tujuan</label>
            <PilihCari
              label="Desa tujuan"
              className={kelasInput}
              value={f.desa_tujuan_id}
              disabled={!f.kec_tujuan_id}
              onChange={(v) => set("desa_tujuan_id", v)}
              opsi={desaPilihan.map((d) => ({ value: d.desa_id, label: labelWilayah(d.kode_desa, d.nama_desa) }))}
            />
            {!f.kec_tujuan_id && <p className="mt-1 text-xs text-slate-500">Pilih kecamatan dulu.</p>}
            {f.kec_tujuan_id && desaPilihan.length === 0 && <p className="mt-1 text-xs text-amber-700">Belum ada desa untuk kecamatan ini; hubungi Admin.</p>}
          </div>

          <div className="rounded-lg bg-blue-50 p-3 text-sm text-blue-900">
            Lama perjalanan: <b>{lama ?? "-"}</b> hari
            {!tarifAda && <div className="mt-1 text-amber-800">Tarif untuk kecamatan ini belum tersedia; minta Admin membuatnya sebelum laporan disimpan.</div>}
          </div>
          </div>
          <div aria-hidden className="h-56 lg:hidden" />
        </div>
      )}

      {langkah === 1 && (
        <div className="space-y-3">
          <div>
            <label className={kelasLabel}>Nama pihak yang dikunjungi</label>
            <textarea className={kelasInput} rows={2} value={f.nama_dikunjungi} maxLength={200} placeholder="Satu pihak per baris bila lebih dari satu" onChange={(e) => set("nama_dikunjungi", e.target.value)} />
          </div>
          <div className="space-y-2">
            <span className={kelasLabel}>Urutan kegiatan (berjam)</span>
            {f.kegiatan.map((b, i) =>
              i !== butirBuka ? (
                <button key={i} type="button" onClick={() => setButirBuka(i)} className="flex min-h-12 w-full items-center gap-3 rounded-lg border border-slate-200 bg-white px-3 py-2 text-left text-sm hover:bg-blue-50">
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium text-slate-900">
                      {i + 1}. {b.jam_mulai || "--:--"}–{b.jam_selesai || "--:--"}
                    </span>
                    <span className="block truncate text-slate-600">{b.uraian || "Belum ada uraian"}</span>
                  </span>
                  {!butirLengkap(b) && <Status jenis="belum">Belum lengkap</Status>}
                </button>
              ) : (
                <div key={i} className="space-y-2 rounded-lg border border-blue-300 bg-white p-3">
                  <div className="flex min-h-11 items-center justify-between text-sm font-semibold text-slate-900">
                    <span>Butir {i + 1}</span>
                    {f.kegiatan.length > 1 && (
                      <button
                        type="button"
                        className="min-h-11 px-2 font-medium text-red-700"
                        onClick={() => {
                          set("kegiatan", f.kegiatan.filter((_, j) => j !== i));
                          setButirBuka(Math.max(0, i - 1));
                        }}
                      >
                        Hapus butir
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-3 lg:max-w-sm">
                    <PilihJam label={`Jam mulai butir ${i + 1}`} nilai={b.jam_mulai} onUbah={(v) => setButir(i, "jam_mulai", v)} />
                    <PilihJam label={`Jam selesai butir ${i + 1}`} nilai={b.jam_selesai} onUbah={(v) => setButir(i, "jam_selesai", v)} />
                  </div>
                  <UraianSaran uid={opsi.uid} label={`Uraian butir ${i + 1}`} nilai={b.uraian} onUbah={(v) => setButir(i, "uraian", v)} />
                </div>
              ),
            )}
            {f.kegiatan.length < MAKS_BUTIR_PERJADIN && (
              <button
                type="button"
                className="min-h-11 w-full rounded-lg border border-dashed border-blue-400 px-3 py-3 text-sm font-medium text-blue-700"
                onClick={() => {
                  set("kegiatan", [...f.kegiatan, { jam_mulai: f.kegiatan[f.kegiatan.length - 1]?.jam_selesai ?? "", jam_selesai: "", uraian: "" }]);
                  setButirBuka(f.kegiatan.length);
                }}
              >
                + Tambah butir kegiatan
              </button>
            )}
          </div>
          <p className="text-xs text-slate-500">Menekan Lanjut menyimpan draf otomatis agar foto bisa diunggah.</p>
        </div>
      )}

      {langkah === 2 && perjadinId && <PerjadinFotoPanel kegiatanId={kegiatanId} perjadinId={perjadinId} bisaUbah onJumlah={setJumlahFoto} onSibuk={setMengunggah} />}

      {langkah === 3 && (
        <div className="space-y-3 text-sm">
          <BagianTinjau judul="Perjalanan" onUbah={() => setLangkah(0)}>
            <p>{formatTanggalKegiatan(f.tgl_berangkat, kembaliEfektif)} ({lama ?? "-"} hari)</p>
            <p>Desa {namaDesa}, Kecamatan {namaKec}</p>
          </BagianTinjau>
          <BagianTinjau judul="Kegiatan" onUbah={() => setLangkah(1)}>
            <p className="whitespace-pre-line">Dikunjungi: {f.nama_dikunjungi}</p>
            <ol className="space-y-1">
              {f.kegiatan.map((b, i) => (
                <li key={i} className="break-words">
                  <span className="font-medium">{b.jam_mulai}–{b.jam_selesai}</span> {b.uraian}
                </li>
              ))}
            </ol>
          </BagianTinjau>
          <BagianTinjau judul={`Foto (${jumlahFoto})`} onUbah={() => setLangkah(2)}>
            {jumlahFoto < MIN_FOTO_PERJADIN ? (
              <p className="text-amber-800">Kurang {MIN_FOTO_PERJADIN - jumlahFoto} foto untuk bisa mengajukan.</p>
            ) : (
              <p>Sudah cukup.</p>
            )}
          </BagianTinjau>
          <p className="text-slate-600">
            Setelah diajukan, laporan tidak bisa diubah sampai diperiksa. Nomor SPD dan kwitansi diisi oleh Ketua Tim/Operator.{" "}
            {revisi ? "Perbaikan baru terkirim setelah Anda menekan Ajukan ulang." : "Anda juga boleh menyimpan sebagai draf."}
          </p>
        </div>
      )}

      </div>

      <div className="sticky bottom-0 shrink-0 space-y-2 border-t border-slate-200 bg-white px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] lg:ml-auto lg:max-w-md lg:border-slate-100 lg:px-0 lg:pb-0 lg:pt-4">
        {galat && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{galat}</p>}
        <div className="flex gap-2">
          {langkah > 0 && (
            <button type="button" disabled={terkunci} onClick={() => { setGalat(""); setLangkah((l) => l - 1); }} className="ui-btn ui-btn-sekunder min-h-12 flex-1">
              Kembali
            </button>
          )}
          {!tawaran && langkah < 3 && (
            <TombolProses sibuk={sibuk} teksSibuk="Menyimpan…" disabled={mengunggah} onClick={() => void lanjut()} className="ui-btn ui-btn-utama min-h-12 flex-1">
              Lanjut
            </TombolProses>
          )}
          {langkah === 3 && (
            <>
              <button type="button" disabled={sibuk} onClick={() => { toast(revisi ? "Perubahan disimpan. Belum diajukan ulang." : "Draf laporan disimpan"); tutup(() => onSelesai(kegiatanId)); }} className="ui-btn ui-btn-sekunder min-h-12 flex-1">
                {revisi ? "Simpan dulu" : "Simpan draf"}
              </button>
              <TombolProses sibuk={sibuk} teksSibuk="Mengajukan…" disabled={jumlahFoto < MIN_FOTO_PERJADIN} onClick={() => void ajukan()} className="ui-btn ui-btn-utama min-h-12 flex-1">
                {revisi ? "Ajukan ulang" : "Ajukan"}
              </TombolProses>
            </>
          )}
        </div>
      </div>
    </div>
    </div>
  );
}
