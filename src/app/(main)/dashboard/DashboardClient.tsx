"use client";

import { KeadaanGagal, KeadaanKosong, LencanaKegiatan, Segmen } from "@/components/ui";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { konfirmasi, Sibuk, toast, MemuatPanel } from "@/components/umpan-balik";
import type { RekapNilai } from "@/lib/rekap-nilai";
import type { ProgresKegiatan } from "@/lib/progres";
import { hariIniWIB } from "@/lib/tanggal";
import RekapNilaiPanel from "./RekapNilaiPanel";
import SelesaiDialog from "./SelesaiDialog";
import { KartuKetua, KartuRingkasan } from "./RingkasanPanel";
import type { Ringkasan } from "@/lib/dashboard-ringkasan";
import PulsaPengaturan, { TanyaWajib, ambilNilaiPulsa, ringkasPenerima, type NilaiPulsa } from "./PulsaPengaturan";

/* P3.1 — Daftar kegiatan (Tahun Aktif / Arsip) + form tambah/ubah + arsipkan + hapus (Admin). */
/* P3.4: tombol + modal "Duplikasi" (salin ke periode berikutnya, Aturan 14); sukses -> /kegiatan/<id baru>. */
/* P3.3: judul kartu menaut ke halaman detail /kegiatan/[id] (P3.2/P3.3). */

/* P7.2: kartu "Rata-rata Nilai" + panel rekap nilai (GET /api/kegiatan/nilai), mengikuti tab & tahun. */
/* P5.4a: pilihan "Cara cadangan" (mode_cadangan) pada form kegiatan Lapangan. */

type Tipe = "RAPAT_RUTIN" | "LAPANGAN";
type ModeCadangan = "PER_PETUGAS" | "GLOBAL_KAB";

interface Hak {
  bisaUbah: boolean;
  bisaKelolaTim: boolean;
  bisaArsip: boolean;
  bisaHapus: boolean;
  bisaDuplikasi: boolean;
}

interface Item {
  kegiatan_id: string;
  kode_kegiatan: string;
  nama_kegiatan: string;
  tahun_anggaran: number;
  tipe_kegiatan: Tipe;
  ketua_tim_id: string | null;
  ketua_tim_nama: string | null;
  anggaran_id: string | null;
  anggaran_label: string | null;
  tgl_mulai: string;
  tgl_selesai: string;
  lokasi_pelatihan: string;
  wajib_foto_sampel: boolean;
  status_kegiatan: string;
  archived_at: string | null;
  dasar_surat_pengirim: string | null;
  dasar_surat_nomor: string | null;
  dasar_surat_tanggal: string | null;
  dasar_surat_perihal: string | null;
  sebutan_tugas: string | null;
  mode_cadangan?: ModeCadangan;
  pulsa_pelatihan?: boolean;
  pulsa_pelatihan_tugas?: string[];
  pulsa_pelatihan_pegawai?: string[];
  pulsa_lapangan?: boolean;
  pulsa_lapangan_tugas?: string[];
  pulsa_lapangan_pegawai?: string[];
  ada_pelatihan?: boolean;
  ada_translok?: boolean;
  ada_updating?: boolean;
  operators: { user_id: string; nama: string }[];
  operator_ids: string[];
  peran_saya: string[];
  hak: Hak;
}

interface Opsi {
  tahun_aktif: number | null;
  is_admin: boolean;
  anggaran: { anggaran_id: string; label_ringkas: string; program: string; akun: string }[];
  users: { user_id: string; nama_lengkap: string; jabatan: string; status_pegawai: string; boleh_ketua: boolean }[];
}

interface FormState {
  kegiatan_id?: string;
  tipe_kegiatan: Tipe;
  kode_kegiatan: string;
  nama_kegiatan: string;
  tgl_mulai: string;
  tgl_selesai: string;
  lokasi_pelatihan: string;
  ketua_tim_id: string;
  anggaran_id: string;
  /** null = belum dijawab (kegiatan baru). */
  wajib_foto_sampel: boolean | null;
  status_kegiatan: string;
  operator_ids: string[];
  dasar_surat_pengirim: string;
  dasar_surat_nomor: string;
  dasar_surat_tanggal: string;
  dasar_surat_perihal: string;
  sebutan_tugas: string;
  mode_cadangan: ModeCadangan;
  pulsa: NilaiPulsa;
  /** null = belum dijawab (kegiatan baru). */
  ada_pelatihan: boolean | null;
  ada_translok: boolean | null;
  ada_updating: boolean | null;
}

interface DupState {
  item: Item;
  nama: string;
  tgl_mulai: string;
  tgl_selesai: string;
  kode: string;
  salin: boolean;
  salinSampel: boolean;
  /** Terisi setelah sukses bila ada peringatan: modal menampilkannya sebelum pindah halaman. */
  hasil?: { id: string; kode: string; peringatan: string[] };
}

/** Sisa hari sampai tgl selesai (WIB). Kegiatan selesai/arsip tidak dihitung. */
function SisaHari({ selesai, status }: { selesai: string; status: string }) {
  if (status === "SELESAI" || status === "ARSIP") return <span className="text-slate-400">–</span>;
  const n = Math.round((Date.parse(selesai.slice(0, 10)) - Date.parse(hariIniWIB())) / 86_400_000);
  if (n < 0) return <span className="font-semibold text-red-700">Lewat {-n} hari</span>;
  return <span className={n <= 7 ? "font-semibold text-amber-700" : "text-slate-600"}>{n === 0 ? "Hari ini" : `${n} hari`}</span>;
}

const FORM_KOSONG: FormState = {
  tipe_kegiatan: "LAPANGAN",
  kode_kegiatan: "",
  nama_kegiatan: "",
  tgl_mulai: "",
  tgl_selesai: "",
  lokasi_pelatihan: "",
  ketua_tim_id: "",
  anggaran_id: "",
  wajib_foto_sampel: null,
  status_kegiatan: "AKTIF",
  operator_ids: [],
  dasar_surat_pengirim: "",
  dasar_surat_nomor: "",
  dasar_surat_tanggal: "",
  dasar_surat_perihal: "",
  sebutan_tugas: "",
  mode_cadangan: "PER_PETUGAS",
  pulsa: ambilNilaiPulsa(),
  ada_pelatihan: null,
  ada_translok: null,
  ada_updating: null,
};

/** 10.2 — opsi tahap (hanya Lapangan). `tanya` = konfirmasi saat dimatikan pada kegiatan yang sudah ada. */
const OPSI_TAHAP = [
  { kunci: "ada_pelatihan", nama: "Pelatihan", ket: "Apakah ada pelatihan?", tanya: "Pelatihan akan dinonaktifkan, termasuk pulsa pelatihan. Lanjutkan?" },
  { kunci: "ada_translok", nama: "Translok", ket: "Apakah ada translok?", tanya: "Bagian perjalanan dinas dan menu laporan akan disembunyikan. Lanjutkan?" },
  { kunci: "ada_updating", nama: "Updating", ket: "Apakah ada updating SLS?", tanya: "" },
] as const;

const NAMA_TIPE: Record<Tipe, string> = { RAPAT_RUTIN: "Rapat Rutin", LAPANGAN: "Lapangan" };

const input =
  "w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500 disabled:bg-gray-100 disabled:text-gray-500";
const label = "mb-1 block text-xs font-medium text-gray-700";

function fmtTgl(s: string): string {
  if (!s) return "-";
  const d = new Date(String(s).slice(0, 10) + "T00:00:00");
  if (Number.isNaN(d.getTime())) return s;
  return d.toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" });
}

function rentang(a: string, b: string): string {
  return String(a).slice(0, 10) === String(b).slice(0, 10) ? fmtTgl(a) : `${fmtTgl(a)} – ${fmtTgl(b)}`;
}

async function panggil(url: string, init?: RequestInit) {
  let r: Response;
  try {
    r = await fetch(url, init);
  } catch {
    const pesan = init?.method ? "Koneksi gagal. Cek dulu apakah perubahan sudah tersimpan, lalu coba lagi." : "Koneksi gagal. Coba lagi.";
    return { ok: false, status: 0, j: { error: pesan } };
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let j: any = null;
  try {
    j = await r.json();
  } catch {
    /* body kosong */
  }
  if (r.status === 401) window.location.href = "/login";
  return { ok: r.ok, status: r.status, j };
}

export default function DashboardClient({ tahunAktif, bolehBuat, lihatSemua, children }: { tahunAktif: number | null; bolehBuat: boolean; lihatSemua: boolean; children?: React.ReactNode }) {
  // Isi di bawah daftar baru ditampilkan sesudah muat pertama, supaya tidak terdorong.
  const [pernahMuat, setPernahMuat] = useState(false);
  const [tab, setTab] = useState<"aktif" | "arsip">("aktif");
  const [qInput, setQInput] = useState("");
  const [q, setQ] = useState("");
  const [tahun, setTahun] = useState("");
  const [page, setPage] = useState(1);
  const [items, setItems] = useState<Item[]>([]);
  const [total, setTotal] = useState(0);
  const [pageSize, setPageSize] = useState(20);
  const [memuat, setMemuat] = useState(true);
  const [galat, setGalat] = useState("");
  const [opsi, setOpsi] = useState<Opsi | null>(null);
  const [form, setForm] = useState<FormState | null>(null);
  const [formAwal, setFormAwal] = useState<FormState | null>(null);
  const [konfTutupForm, setKonfTutupForm] = useState(false);
  const [step, setStep] = useState(1);
  const [itemEdit, setItemEdit] = useState<Item | null>(null);
  const [errForm, setErrForm] = useState("");
  const [galatOpsi, setGalatOpsi] = useState("");
  const [menyimpan, setMenyimpan] = useState(false);
  const [cariOperator, setCariOperator] = useState("");
  const [konfAksi, setKonfAksi] = useState<{ jenis: "arsip" | "hapus"; item: Item } | null>(null);
  const [errKonf, setErrKonf] = useState("");
  const [prosesKonf, setProsesKonf] = useState(false);
  const router = useRouter();

  const [ringkasan, setRingkasan] = useState<Ringkasan | null>(null);
  const [galatRingkasan, setGalatRingkasan] = useState("");
  const [ketua, setKetua] = useState("");
  const [tutupKeg, setTutupKeg] = useState<{ item: Item; batal: boolean } | null>(null);
  const [versiNilai, setVersiNilai] = useState(0);

  useEffect(() => {
    let batal = false;
    (async () => {
      setGalatRingkasan("");
      const r = await panggil("/api/kegiatan/ringkasan");
      if (batal) return;
      if (r.ok) setRingkasan(r.j);
      else setGalatRingkasan(r.j?.error ?? "Gagal memuat ringkasan.");
    })();
    return () => {
      batal = true;
    };
  }, [versiNilai]);

  // Progres baris yang tampil (API yang sudah ada, maks. 20 id per permintaan).
  const [progres, setProgres] = useState<{ items: Record<string, ProgresKegiatan>; selesai: boolean; gagal: boolean }>({ items: {}, selesai: false, gagal: false });
  useEffect(() => {
    let batal = false;
    const ids = items.map((i) => i.kegiatan_id);
    (async () => {
      const hasil = { items: {} as Record<string, ProgresKegiatan>, selesai: true, gagal: false };
      setProgres({ ...hasil, selesai: false });
      for (let i = 0; i < ids.length; i += 20) {
        try {
          const j = await panggil(`/api/kegiatan/progres?ids=${ids.slice(i, i + 20).join(",")}`);
          if (!j.ok) hasil.gagal = true;
          else {
            Object.assign(hasil.items, j.j?.items);
          }
        } catch {
          hasil.gagal = true;
        }
      }
      if (!batal) setProgres(hasil);
    })();
    return () => {
      batal = true;
    };
  }, [items]);
  const [dup, setDup] = useState<DupState | null>(null);
  const [errDup, setErrDup] = useState("");
  const [prosesDup, setProsesDup] = useState(false);
  const [menuAksiId, setMenuAksiId] = useState<string | null>(null);

  const adaPerubahanForm = useMemo(() => {
    if (!form || !formAwal) return false;
    return JSON.stringify(form) !== JSON.stringify(formAwal);
  }, [form, formAwal]);

  const tutupFormPaksa = useCallback(() => {
    setKonfTutupForm(false);
    setForm(null);
    setFormAwal(null);
    setItemEdit(null);
    setStep(1);
  }, []);

  const tutupForm = useCallback(() => {
    if (menyimpan) return;
    if (adaPerubahanForm) {
      setKonfTutupForm(true);
      return;
    }
    tutupFormPaksa();
  }, [menyimpan, adaPerubahanForm, tutupFormPaksa]);

  // Tautan "Kembali" di detail kegiatan menuju Dashboard bila datang dari sini.
  useEffect(() => {
    try {
      sessionStorage.setItem("asal-kegiatan", "/dashboard");
    } catch {
      /* tidak penting */
    }
  }, []);

  useEffect(() => {
    if (!menuAksiId) return;
    function onPointerDown(e: MouseEvent) {
      const target = e.target as HTMLElement | null;
      if (!target?.closest("[data-aksi-menu]")) setMenuAksiId(null);
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setMenuAksiId(null);
    }
    document.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [menuAksiId]);

  useEffect(() => {
    if (!form) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key !== "Escape") return;
      if (konfTutupForm) {
        setKonfTutupForm(false);
      } else if (!menyimpan) {
        tutupForm();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [form, konfTutupForm, menyimpan, tutupForm]);

  useEffect(() => {
    if (!konfAksi) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && !prosesKonf) setKonfAksi(null);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [konfAksi, prosesKonf]);

  useEffect(() => {
    const t = setTimeout(() => {
      setQ(qInput.trim());
      setPage(1);
    }, 350);
    return () => clearTimeout(t);
  }, [qInput]);

  const urutMuat = useRef(0);
  const muat = useCallback(async () => {
    const urut = ++urutMuat.current;
    setMemuat(true);
    setGalat("");
    const p = new URLSearchParams({ tab, page: String(page) });
    if (q) p.set("q", q);
    if (tab === "arsip" && tahun) p.set("tahun", tahun);
    if (tab === "aktif" && ketua) p.set("ketua", ketua);
    const r = await panggil(`/api/kegiatan?${p.toString()}`);
    if (urut !== urutMuat.current) return; // respons lama: abaikan
    // Item terakhir di halaman ini sudah diarsipkan/dihapus: mundur satu halaman.
    if (r.ok && page > 1 && !r.j?.items?.length) {
      setPage(page - 1);
      return;
    }
    if (!r.ok) {
      setGalat(r.j?.error ?? "Gagal memuat daftar kegiatan.");
      setItems([]);
      setTotal(0);
    } else {
      setItems(r.j.items ?? []);
      setTotal(r.j.total ?? 0);
      setPageSize(r.j.pageSize ?? 20);
    }
    setMemuat(false);
    setPernahMuat(true);
  }, [tab, page, q, tahun, ketua]);

  useEffect(() => {
    muat();
  }, [muat]);

  /** Tutup modal duplikasi; bila sudah berhasil, segarkan daftar agar kegiatan baru terlihat. */
  const tutupDup = useCallback(() => {
    if (dup?.hasil) {
      muat();
      setVersiNilai((v) => v + 1);
    }
    setDup(null);
  }, [dup, muat]);

  useEffect(() => {
    if (!dup) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && !prosesDup) tutupDup();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [dup, prosesDup, tutupDup]);

  // P7.2 — null + tanpa galat = belum dimuat atau bukan pengelola (403).
  const [nilai, setNilai] = useState<RekapNilai | null>(null);
  const [galatNilai, setGalatNilai] = useState("");
  const [nilaiDitolak, setNilaiDitolak] = useState(false);

  useEffect(() => {
    let batal = false;
    setNilai(null);
    setGalatNilai("");
    const p = new URLSearchParams({ tab });
    if (tab === "arsip" && tahun) p.set("tahun", tahun);
    panggil(`/api/kegiatan/nilai?${p.toString()}`)
      .then((r) => {
        if (batal) return;
        setNilaiDitolak(r.status === 403);
        if (r.ok && r.j) setNilai(r.j as RekapNilai);
        else if (r.status !== 403) setGalatNilai(r.j?.error ?? "Gagal memuat rekap nilai.");
      })
      .catch(() => {
        if (!batal) setGalatNilai("Gagal memuat rekap nilai.");
      });
    return () => {
      batal = true;
    };
  }, [tab, tahun, versiNilai]);

  async function pastikanOpsi(): Promise<Opsi | null> {
    if (opsi) return opsi;
    setGalatOpsi("");
    const r = await panggil("/api/kegiatan/opsi");
    if (!r.ok) {
      setGalatOpsi(r.j?.error ?? "Gagal memuat pilihan form.");
      return null;
    }
    setOpsi(r.j as Opsi);
    return r.j as Opsi;
  }

  async function bukaTambah() {
    setErrForm("");
    setItemEdit(null);
    setCariOperator("");
    setKonfTutupForm(false);
    setStep(1);
    const awal: FormState = { ...FORM_KOSONG, operator_ids: [] };
    setForm(awal);
    setFormAwal(awal);
    await pastikanOpsi();
  }

  async function bukaUbah(it: Item) {
    setErrForm("");
    setItemEdit(it);
    setCariOperator("");
    setKonfTutupForm(false);
    setStep(1);
    const awal: FormState = {
      kegiatan_id: it.kegiatan_id,
      tipe_kegiatan: it.tipe_kegiatan,
      kode_kegiatan: it.kode_kegiatan,
      nama_kegiatan: it.nama_kegiatan,
      tgl_mulai: String(it.tgl_mulai).slice(0, 10),
      tgl_selesai: String(it.tgl_selesai).slice(0, 10),
      lokasi_pelatihan: it.lokasi_pelatihan,
      ketua_tim_id: it.ketua_tim_id ?? "",
      anggaran_id: it.anggaran_id ?? "",
      wajib_foto_sampel: it.wajib_foto_sampel,
      status_kegiatan: it.status_kegiatan,
      operator_ids: [...it.operator_ids],
      dasar_surat_pengirim: it.dasar_surat_pengirim ?? "",
      dasar_surat_nomor: it.dasar_surat_nomor ?? "",
      dasar_surat_tanggal: it.dasar_surat_tanggal ? String(it.dasar_surat_tanggal).slice(0, 10) : "",
      dasar_surat_perihal: it.dasar_surat_perihal ?? "",
      sebutan_tugas: it.sebutan_tugas ?? "",
      mode_cadangan: it.mode_cadangan === "GLOBAL_KAB" ? "GLOBAL_KAB" : "PER_PETUGAS",
      pulsa: ambilNilaiPulsa(it),
      ada_pelatihan: it.ada_pelatihan ?? true,
      ada_translok: it.ada_translok ?? true,
      ada_updating: it.ada_updating ?? false,
    };
    setForm(awal);
    setFormAwal(awal);
    await pastikanOpsi();
  }

  const totalStep = form?.tipe_kegiatan === "LAPANGAN" ? 4 : 2;
  const stepAktif = Math.min(step, totalStep);
  // Isi langkah: 1 info, 2 tim, 3 pengaturan lapangan, 4 tahap (Lapangan: tahap tampil sebagai langkah ke-2).
  const bagian = form?.tipe_kegiatan === "LAPANGAN" ? [1, 4, 2, 3][stepAktif - 1] : stepAktif;
  const daftarLangkah =
    form?.tipe_kegiatan === "LAPANGAN"
      ? [
          { no: 1, judul: "Informasi Utama" },
          { no: 2, judul: "Tahap Kegiatan" },
          { no: 3, judul: "Tim & Anggaran" },
          { no: 4, judul: "Pengaturan Lapangan" },
        ]
      : [
          { no: 1, judul: "Informasi Utama" },
          { no: 2, judul: "Tim & Anggaran" },
        ];

  /** Pertanyaan pulsa dan foto yang belum dijawab. */
  function aturanBelumDijawab(f: FormState): boolean {
    const lapangan = f.tipe_kegiatan === "LAPANGAN";
    const perluPelatihan = !lapangan || f.ada_pelatihan !== false;
    return (perluPelatihan && f.pulsa.pulsa_pelatihan === null) || (lapangan && (f.pulsa.pulsa_lapangan === null || f.wajib_foto_sampel === null));
  }

  /** Pesan galat untuk satu bagian form, atau "" bila lengkap. */
  function periksaBagian(f: FormState, no: number): string {
    const lapangan = f.tipe_kegiatan === "LAPANGAN";
    if (no === 1) {
      if (!f.nama_kegiatan.trim()) return "Nama kegiatan wajib diisi.";
      if (!f.tgl_mulai || !f.tgl_selesai) return "Tanggal mulai dan tanggal selesai wajib diisi.";
      if (f.tgl_selesai < f.tgl_mulai) return "Tanggal selesai tidak boleh sebelum tanggal mulai.";
      if (!lapangan && !f.lokasi_pelatihan.trim()) return "Lokasi pelatihan / rapat wajib diisi.";
    }
    // Pertanyaan pulsa ada di bagian tahap (Lapangan) atau bagian tim (Rapat Rutin).
    if (no !== (lapangan ? 4 : 2)) return "";
    if (lapangan && OPSI_TAHAP.some((o) => f[o.kunci] === null)) return "Jawab semua pertanyaan tahap kegiatan.";
    if (lapangan && f.ada_pelatihan && !f.lokasi_pelatihan.trim()) return "Lokasi pelatihan wajib diisi.";
    if (aturanBelumDijawab(f)) return lapangan ? "Jawab pertanyaan pulsa dan foto sampel." : "Jawab pertanyaan pulsa pelatihan.";
    const termin = [
      ...(!lapangan || f.ada_pelatihan !== false ? (["pulsa_pelatihan"] as const) : []),
      ...(lapangan ? (["pulsa_lapangan"] as const) : []),
    ];
    if (termin.some((t) => f.pulsa[t] && (!f.pulsa[`${t}_tugas`].length || !f.pulsa[`${t}_pegawai`].length))) {
      return "Pilih minimal satu Tugas dan satu Pegawai penerima pulsa.";
    }
    return "";
  }

  function lanjutStep() {
    if (!form) return;
    const galatBagian = periksaBagian(form, bagian);
    setErrForm(galatBagian);
    if (galatBagian) return;
    setStep(Math.min(totalStep, stepAktif + 1));
  }

  function kembaliStep() {
    setErrForm("");
    setStep(Math.max(1, stepAktif - 1));
  }

  async function simpan() {
    if (!form) return;
    for (const [no, bag] of form.tipe_kegiatan === "LAPANGAN" ? [[1, 1], [2, 4]] : [[1, 1], [2, 2]]) {
      const galatBagian = periksaBagian(form, bag);
      if (galatBagian) {
        setStep(no);
        setErrForm(galatBagian);
        return;
      }
    }
    setMenyimpan(true);
    setErrForm("");
    const edit = !!form.kegiatan_id;
    const body = {
      tipe_kegiatan: form.tipe_kegiatan,
      kode_kegiatan: form.kode_kegiatan,
      nama_kegiatan: form.nama_kegiatan,
      tgl_mulai: form.tgl_mulai,
      tgl_selesai: form.tgl_selesai,
      lokasi_pelatihan: form.lokasi_pelatihan,
      ketua_tim_id: form.ketua_tim_id,
      anggaran_id: form.anggaran_id,
      wajib_foto_sampel: form.tipe_kegiatan === "LAPANGAN" && form.wajib_foto_sampel === true,
      status_kegiatan: form.status_kegiatan,
      operator_ids: form.operator_ids,
      dasar_surat_pengirim: form.dasar_surat_pengirim,
      dasar_surat_nomor: form.dasar_surat_nomor,
      dasar_surat_tanggal: form.dasar_surat_tanggal,
      dasar_surat_perihal: form.dasar_surat_perihal,
      sebutan_tugas: form.sebutan_tugas,
      mode_cadangan: form.tipe_kegiatan === "LAPANGAN" ? form.mode_cadangan : "PER_PETUGAS",
      ...form.pulsa,
      pulsa_pelatihan: form.pulsa.pulsa_pelatihan === true,
      pulsa_lapangan: form.pulsa.pulsa_lapangan === true,
      ada_pelatihan: form.ada_pelatihan ?? undefined,
      ada_translok: form.ada_translok ?? undefined,
      ada_updating: form.ada_updating ?? undefined,
      // Tanpa pelatihan, bukti pulsa pelatihan ikut mati.
      ...(form.tipe_kegiatan === "LAPANGAN" && form.ada_pelatihan === false ? { pulsa_pelatihan: false } : {}),
    };
    const r = await panggil(edit ? `/api/kegiatan/${form.kegiatan_id}` : "/api/kegiatan", {
      method: edit ? "PUT" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    setMenyimpan(false);
    if (!r.ok) {
      setErrForm(r.j?.error ?? "Gagal menyimpan.");
      return;
    }
    tutupFormPaksa();
    toast(edit ? `Kegiatan "${form.nama_kegiatan}" diperbarui.` : `Kegiatan "${form.nama_kegiatan}" dibuat${r.j?.item?.kode_kegiatan ? ` (kode ${r.j.item.kode_kegiatan})` : ""}.`);
    setVersiNilai((v) => v + 1);
    if (tab !== "aktif") setTab("aktif");
    else await muat();
  }

  function bukaDuplikasi(it: Item) {
    setErrDup("");
    // Nama sumber hanya diprefill (tidak diubah otomatis); pengguna yang mengganti bulan/tahun.
    setDup({ item: it, nama: it.nama_kegiatan, tgl_mulai: "", tgl_selesai: "", kode: "", salin: it.tipe_kegiatan === "LAPANGAN", salinSampel: false });
  }

  async function kirimDuplikasi() {
    if (!dup) return;
    if (!dup.tgl_mulai || !dup.tgl_selesai) {
      setErrDup("Tanggal mulai dan selesai periode baru wajib diisi.");
      return;
    }
    setProsesDup(true);
    setErrDup("");
    const r = await panggil(`/api/kegiatan/${dup.item.kegiatan_id}/duplikasi`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        nama_kegiatan: dup.nama,
        tgl_mulai: dup.tgl_mulai,
        tgl_selesai: dup.tgl_selesai,
        kode_kegiatan: dup.kode.trim() || undefined,
        salin_penugasan: dup.item.tipe_kegiatan === "LAPANGAN" && dup.salin,
        salin_sampel: dup.item.tipe_kegiatan === "LAPANGAN" && dup.salinSampel,
      }),
    });
    setProsesDup(false);
    if (!r.ok) {
      setErrDup(r.j?.error ?? "Gagal menduplikasi kegiatan.");
      return;
    }
    const w: string[] = Array.isArray(r.j?.peringatan) ? r.j.peringatan : [];
    const idBaru = String(r.j.item.kegiatan_id);
    if (w.length) {
      setDup({ ...dup, hasil: { id: idBaru, kode: String(r.j.item.kode_kegiatan ?? ""), peringatan: w } });
      return;
    }
    setDup(null);
    router.push(`/kegiatan/${idBaru}`);
  }

  async function jalankanKonfirmasi() {
    if (!konfAksi) return;
    setProsesKonf(true);
    setErrKonf("");
    const { jenis, item } = konfAksi;
    const r =
      jenis === "arsip"
        ? await panggil(`/api/kegiatan/${item.kegiatan_id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ aksi: "ARSIPKAN" }),
          })
        : await panggil(`/api/kegiatan/${item.kegiatan_id}`, { method: "DELETE" });
    setProsesKonf(false);
    if (!r.ok) {
      setErrKonf(r.j?.error ?? "Gagal memproses.");
      return;
    }
    setKonfAksi(null);
    toast(jenis === "arsip" ? `Kegiatan "${item.nama_kegiatan}" dipindahkan ke tab Arsip.` : `Kegiatan "${item.nama_kegiatan}" dihapus permanen.`);
    setVersiNilai((v) => v + 1);
    await muat();
  }

  // Pilihan form (gabungkan orang yang sudah tercatat di kegiatan walau kini nonaktif).
  const daftarUser = useMemo(() => {
    const peta = new Map<string, { user_id: string; nama: string; ket: string }>();
    for (const u of opsi?.users ?? []) {
      peta.set(u.user_id, { user_id: u.user_id, nama: u.nama_lengkap, ket: [u.jabatan, u.status_pegawai].filter((x) => x && x !== "-").join(" · ") });
    }
    if (itemEdit) {
      if (itemEdit.ketua_tim_id && !peta.has(itemEdit.ketua_tim_id)) {
        peta.set(itemEdit.ketua_tim_id, { user_id: itemEdit.ketua_tim_id, nama: itemEdit.ketua_tim_nama ?? "-", ket: "nonaktif" });
      }
      for (const o of itemEdit.operators) {
        if (!peta.has(o.user_id)) peta.set(o.user_id, { user_id: o.user_id, nama: o.nama, ket: "nonaktif" });
      }
    }
    return Array.from(peta.values());
  }, [opsi, itemEdit]);

  const daftarAnggaran = useMemo(() => {
    const arr = [...(opsi?.anggaran ?? [])];
    if (itemEdit?.anggaran_id && !arr.some((a) => a.anggaran_id === itemEdit.anggaran_id)) {
      arr.push({ anggaran_id: itemEdit.anggaran_id, label_ringkas: `${itemEdit.anggaran_label ?? "Anggaran"} (nonaktif)`, program: "", akun: "" });
    }
    return arr;
  }, [opsi, itemEdit]);

  // RL.2: pilihan Ketua Tim = berperan Ketua Tim, plus Ketua Tim yang sudah tercatat di kegiatan ini.
  const daftarKetua = useMemo(() => {
    const boleh = new Set((opsi?.users ?? []).filter((u) => u.boleh_ketua).map((u) => u.user_id));
    return daftarUser.filter((u) => boleh.has(u.user_id) || u.user_id === itemEdit?.ketua_tim_id);
  }, [daftarUser, opsi, itemEdit]);

  const operatorTersaring = useMemo(() => {
    const k = cariOperator.trim().toLowerCase();
    return daftarUser
      .filter((u) => u.user_id !== form?.ketua_tim_id)
      .filter((u) => !k || u.nama.toLowerCase().includes(k) || u.ket.toLowerCase().includes(k))
      .slice(0, 80);
  }, [daftarUser, cariOperator, form?.ketua_tim_id]);

  const edit = !!form?.kegiatan_id;
  const kelolaTim = edit ? !!itemEdit?.hak.bisaKelolaTim : true;
  const ketuaBisaDipilih = edit ? kelolaTim : !!opsi?.is_admin;
  const jumlahHalaman = Math.max(1, Math.ceil(total / pageSize));
  const tahunOpsi = tahunAktif ? Array.from({ length: 8 }, (_, i) => tahunAktif - i) : [];

  const namaKetuaRingkasan = useMemo(() => {
    if (!form) return "-";
    if (!ketuaBisaDipilih) return edit ? (itemEdit?.ketua_tim_nama ?? "-") : "Anda (pembuat kegiatan)";
    if (!form.ketua_tim_id) return "Belum dipilih";
    return daftarUser.find((u) => u.user_id === form.ketua_tim_id)?.nama ?? itemEdit?.ketua_tim_nama ?? "-";
  }, [form, ketuaBisaDipilih, edit, itemEdit, daftarUser]);

  return (
    <>
      {tutupKeg && (
        <SelesaiDialog
          id={tutupKeg.item.kegiatan_id}
          nama={tutupKeg.item.nama_kegiatan}
          batal={tutupKeg.batal}
          onTutup={() => setTutupKeg(null)}
          onBerhasil={() => {
            setTutupKeg(null);
            muat();
            setVersiNilai((v) => v + 1);
          }}
        />
      )}
      {galatRingkasan ? <KeadaanGagal pesan={galatRingkasan} onCobaLagi={() => setVersiNilai((v) => v + 1)} /> : <KartuRingkasan data={ringkasan} />}
      <p className="text-xs text-slate-500">
        Rata-rata nilai petugas:{" "}
        {nilaiDitolak ? "khusus pengelola kegiatan" : galatNilai ? "gagal dimuat" : !nilai ? "memuat…" : nilai.petugas.length ? `${nilai.rata_petugas?.toLocaleString("id-ID") ?? "—"} dari ${nilai.petugas.length} petugas (skala 1–10)` : "belum ada nilai"}
      </p>

      {lihatSemua && tab === "aktif" && ringkasan && !galatRingkasan && (
        <KartuKetua
          data={ringkasan}
          terpilih={ketua}
          onPilih={(id) => {
            setKetua(id);
            setPage(1);
          }}
        />
      )}

      <section className="rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-3 py-2.5 sm:px-4 sm:py-3 lg:px-5">
          <Segmen label="Daftar kegiatan" aktif={tab} onPilih={(v) => { setTab(v); setPage(1); }} pilihan={[{ id: "aktif", nama: `Kegiatan ${tahunAktif ?? ""}` }, { id: "arsip", nama: "Arsip" }]} />
          {bolehBuat && (
            <button
              type="button"
              onClick={bukaTambah}
              className="ui-btn ui-btn-utama shrink-0 whitespace-nowrap"
            >
              + Kegiatan Baru
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-3 py-2.5 sm:gap-3 sm:px-4 sm:py-3 lg:px-5">
          <div className="relative min-w-0 flex-1 sm:max-w-sm lg:max-w-md xl:max-w-lg">
            <input
              value={qInput}
              onChange={(e) => setQInput(e.target.value)}
              placeholder="Cari nama atau kode kegiatan…"
              className={`${input} pr-10`}
            />
            {qInput && (
              <button
                type="button"
                onClick={() => setQInput("")}
                aria-label="Hapus pencarian"
                className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-slate-400 transition-colors hover:text-slate-700"
              >
                ×
              </button>
            )}
          </div>
          {tab === "arsip" && (
            <select
              value={tahun}
              onChange={(e) => {
                setTahun(e.target.value);
                setPage(1);
              }}
              className={`${input} max-w-[9.5rem] sm:max-w-[10rem]`}
            >
              <option value="">Semua tahun</option>
              {tahunOpsi.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          )}
          <div className="hidden items-center gap-2 text-xs text-slate-500 sm:ml-auto sm:flex">
            {memuat ? (
              <span>Memuat daftar…</span>
            ) : !galat ? (
              <span className="whitespace-nowrap">
                Menampilkan <span className="font-medium text-slate-700">{items.length}</span> dari{" "}
                <span className="font-medium text-slate-700">{total}</span> kegiatan
                {tab === "arsip" && tahun ? ` · Tahun ${tahun}` : ""}
                {q ? ` · Filter “${q}”` : ""}
              </span>
            ) : null}
          </div>
        </div>

        {galat && <div className="m-3"><KeadaanGagal pesan={galat} onCobaLagi={() => void muat()} /></div>}

        {memuat && <div className="p-4"><MemuatPanel nama="daftar kegiatan" baris={4} /></div>}

        {!memuat && items.length > 0 && (
          <table className="ui-daftar w-full text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-left text-xs text-slate-500">
              <tr>
                <th className="px-4 py-2 font-semibold lg:px-5">Kegiatan</th>
                <th className="hidden px-3 py-2 font-semibold lg:table-cell">Ketua Tim</th>
                <th className="px-3 py-2 font-semibold">Periode</th>
                <th className="px-3 py-2 font-semibold">Sisa waktu</th>
                <th className="px-3 py-2 font-semibold">Progres</th>
                <th className="px-4 py-2 lg:px-5"><span className="sr-only">Aksi</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items.map((it) => {
                const adaAksi = it.hak.bisaDuplikasi || it.hak.bisaUbah || it.hak.bisaArsip || it.hak.bisaHapus;
                const menuTerbuka = menuAksiId === it.kegiatan_id;
                const p = progres.items[it.kegiatan_id];
                const tunggu = tab === "aktif" ? (ringkasan?.menunggu[it.kegiatan_id] ?? 0) : 0;
                return (
                  <tr
                    key={it.kegiatan_id}
                    data-klik
                    className="max-sm:!pr-3"
                    onClick={(e) => {
                      if (!(e.target as HTMLElement).closest("a,button,[data-aksi-menu]")) router.push(`/kegiatan/${it.kegiatan_id}`);
                    }}
                  >
                    <td className="px-4 py-3 lg:px-5">
                      <div className="flex flex-wrap items-center gap-2">
                        <Link href={`/kegiatan/${it.kegiatan_id}`} className="font-semibold text-slate-900 hover:text-blue-700">
                          {it.nama_kegiatan}
                        </Link>
                        <LencanaKegiatan status={it.status_kegiatan} />
                      </div>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {it.kode_kegiatan} · {NAMA_TIPE[it.tipe_kegiatan]}
                        {it.peran_saya.length > 0 && ` · Peran: ${it.peran_saya.join(", ")}`}
                        <span className="hidden sm:inline lg:hidden"> · Ketua Tim: {it.ketua_tim_nama ?? "-"}</span>
                      </p>
                    </td>
                    <td data-label="Ketua Tim" className="px-3 py-3 text-slate-700 sm:hidden lg:table-cell">{it.ketua_tim_nama ?? "-"}</td>
                    <td data-label="Periode" className="px-3 py-3 text-slate-600">{rentang(it.tgl_mulai, it.tgl_selesai)}</td>
                    <td data-label="Sisa waktu" className="whitespace-nowrap px-3 py-3">
                      <SisaHari selesai={it.tgl_selesai} status={it.status_kegiatan} />
                    </td>
                    <td data-label="Progres" className="px-3 py-3">
                      {!p ? (
                        <span className="text-xs text-slate-500">{progres.gagal ? "Gagal dimuat" : progres.selesai ? "–" : "Memuat…"}</span>
                      ) : (
                        <div className="inline-block min-w-32 align-middle">
                          <div className="flex items-center gap-2">
                            <div className="h-2 w-24 overflow-hidden rounded-full bg-slate-200" aria-hidden="true">
                              <div className="h-full bg-blue-600" style={{ width: `${p.persen_total ?? 0}%` }} />
                            </div>
                            <span className="text-xs tabular-nums text-slate-700">{p.persen_total === null ? "–" : `${p.persen_total}%`}</span>
                          </div>
                          {tunggu > 0 && <p className="mt-1 text-xs font-medium text-blue-700">{tunggu} menunggu verifikasi</p>}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 lg:px-5">
                  <div className="flex items-center gap-2 sm:justify-end">
                    {it.hak.bisaUbah && (
                      <button
                        type="button"
                        onClick={() => bukaUbah(it)}
                        className="ui-btn ui-btn-sekunder relative z-10 !hidden sm:!inline-flex"
                      >
                        Ubah
                      </button>
                    )}
                      {/* Ubah (layar lebar) + menu Lainnya */}
                      {(adaAksi || (it.status_kegiatan === "ARSIP" && !it.hak.bisaHapus)) && (
                        <div className={`relative shrink-0 cursor-auto ${menuTerbuka ? "z-30" : "z-10"} ${it.hak.bisaUbah && !it.hak.bisaDuplikasi && !it.hak.bisaArsip && !it.hak.bisaHapus ? "sm:hidden" : ""}`} data-aksi-menu>
                          {adaAksi ? (
                            <>
                              <button
                                type="button"
                                aria-expanded={menuTerbuka}
                                aria-haspopup="menu"
                                onClick={() => setMenuAksiId(menuTerbuka ? null : it.kegiatan_id)}
                                className="ui-btn ui-btn-sekunder"
                              >
                                Lainnya
                                <svg viewBox="0 0 20 20" fill="currentColor" className="h-3.5 w-3.5 text-slate-400" aria-hidden="true">
                                  <path fillRule="evenodd" d="M5.23 7.21a.75.75 0 011.06.02L10 11.168l3.71-3.938a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z" clipRule="evenodd" />
                                </svg>
                              </button>
                              {menuTerbuka && (
                                <div
                                  role="menu"
                                  className="absolute right-0 z-20 mt-1 w-44 overflow-hidden rounded-lg border border-slate-200 bg-white py-1 shadow-lg"
                                >
                                  {it.hak.bisaDuplikasi && (
                                    <button
                                      type="button"
                                      role="menuitem"
                                      onClick={() => {
                                        setMenuAksiId(null);
                                        bukaDuplikasi(it);
                                      }}
                                      className="flex min-h-11 w-full items-center px-3 text-left text-sm font-medium text-blue-700 hover:bg-blue-50"
                                    >
                                      Duplikasi
                                    </button>
                                  )}
                                  {it.hak.bisaUbah && (
                                    <button
                                      type="button"
                                      role="menuitem"
                                      onClick={() => {
                                        setMenuAksiId(null);
                                        bukaUbah(it);
                                      }}
                                      className="flex min-h-11 w-full items-center px-3 text-left text-sm font-medium text-slate-700 hover:bg-slate-50 sm:hidden"
                                    >
                                      Ubah
                                    </button>
                                  )}
                                  {it.hak.bisaArsip && (it.status_kegiatan === "AKTIF" || it.status_kegiatan === "SELESAI") && (
                                    <button
                                      type="button"
                                      role="menuitem"
                                      onClick={() => {
                                        setMenuAksiId(null);
                                        setTutupKeg({ item: it, batal: it.status_kegiatan === "SELESAI" });
                                      }}
                                      className="flex min-h-11 w-full items-center px-3 text-left text-sm font-medium text-slate-700 hover:bg-slate-50"
                                    >
                                      {it.status_kegiatan === "SELESAI" ? "Batalkan selesai" : "Tandai selesai"}
                                    </button>
                                  )}
                                  {it.hak.bisaArsip && (
                                    <button
                                      type="button"
                                      role="menuitem"
                                      onClick={() => {
                                        setMenuAksiId(null);
                                        setErrKonf("");
                                        setKonfAksi({ jenis: "arsip", item: it });
                                      }}
                                      className="flex min-h-11 w-full items-center px-3 text-left text-sm font-medium text-amber-800 hover:bg-amber-50"
                                    >
                                      Arsipkan
                                    </button>
                                  )}
                                  {it.hak.bisaHapus && (
                                    <button
                                      type="button"
                                      role="menuitem"
                                      onClick={() => {
                                        setMenuAksiId(null);
                                        setErrKonf("");
                                        setKonfAksi({ jenis: "hapus", item: it });
                                      }}
                                      className="flex min-h-11 w-full items-center px-3 text-left text-sm font-medium text-red-700 hover:bg-red-50"
                                    >
                                      Hapus
                                    </button>
                                  )}
                                </div>
                              )}
                            </>
                          ) : (
                            <span className="text-xs text-slate-400">Hanya-lihat</span>
                          )}
                        </div>
                      )}
                  </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}

        {!memuat && !galat && items.length === 0 && (
          <div className="p-3"><KeadaanKosong>{q ? "Tidak ada kegiatan yang cocok dengan pencarian." : tab === "aktif" ? (bolehBuat ? "Belum ada kegiatan. Klik “+ Kegiatan Baru” untuk memulai." : "Belum ada kegiatan.") : "Belum ada kegiatan di arsip."}</KeadaanKosong></div>
        )}

        {total > pageSize && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 px-3 py-3 text-xs text-slate-600 sm:px-4 sm:text-sm">
            <span>
              Halaman {page} dari {jumlahHalaman} · {total} kegiatan
            </span>
            <div className="flex gap-2">
              <button type="button" disabled={page <= 1 || memuat} onClick={() => setPage(page - 1)} className="ui-btn ui-btn-sekunder">
                Sebelumnya
              </button>
              <button type="button" disabled={page >= jumlahHalaman || memuat} onClick={() => setPage(page + 1)} className="ui-btn ui-btn-sekunder">
                Berikutnya
              </button>
            </div>
          </div>
        )}
      </section>

      <RekapNilaiPanel data={nilai} galat={galatNilai} />

      {/* Modal form tambah / ubah (Step-by-Step) */}
      {form && (
        <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4">
          <div className="absolute inset-0 bg-black/40" onClick={tutupForm} aria-hidden="true" />
          <div
            role="dialog"
            aria-modal="true"
            className="relative flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl bg-white shadow-xl sm:rounded-2xl"
          >
            {/* Header sticky + Stepper */}
            <div className="shrink-0 border-b border-gray-200 bg-white px-4 py-3 sm:px-5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-semibold text-gray-900">{edit ? "Ubah Kegiatan" : "Kegiatan Baru"}</h2>
                  <p className="text-xs text-gray-500">
                    Langkah {stepAktif} dari {totalStep}: {daftarLangkah[stepAktif - 1]?.judul}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={tutupForm}
                  disabled={menyimpan}
                  aria-label="Tutup"
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-xl leading-none text-gray-500 transition-colors hover:bg-gray-100 disabled:opacity-40"
                >
                  ×
                </button>
              </div>

              <ol className="mt-3 flex items-center gap-2">
                {daftarLangkah.map((s, idx) => {
                  const aktif = stepAktif === s.no;
                  const selesai = stepAktif > s.no;
                  return (
                    <li key={s.no} className="flex flex-1 items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          if (edit || s.no < stepAktif) {
                            setErrForm("");
                            setStep(s.no);
                          }
                        }}
                        className={`flex min-w-0 items-center gap-1.5 text-left ${
                          edit || s.no < stepAktif ? "cursor-pointer" : "cursor-default"
                        }`}
                      >
                        <span
                          className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold transition-colors ${
                            aktif
                              ? "bg-blue-600 text-white"
                              : selesai
                                ? "bg-blue-100 text-blue-700"
                                : "bg-gray-100 text-gray-400"
                          }`}
                        >
                          {selesai ? "✓" : s.no}
                        </span>
                        <span
                          className={`hidden truncate text-xs font-medium sm:inline ${
                            aktif ? "text-blue-700" : selesai ? "text-gray-700" : "text-gray-400"
                          }`}
                        >
                          {s.judul}
                        </span>
                      </button>
                      {idx < daftarLangkah.length - 1 && (
                        <div className={`h-0.5 flex-1 rounded-full ${selesai ? "bg-blue-400" : "bg-gray-200"}`} />
                      )}
                    </li>
                  );
                })}
              </ol>
            </div>

            {/* Body scrollable */}
            <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4 sm:px-5">
              {galatOpsi && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                  <span>{galatOpsi}</span>
                  <button type="button" onClick={() => pastikanOpsi()} className="min-h-8 font-medium underline">
                    Coba lagi
                  </button>
                </div>
              )}

              {/* Langkah 1: Informasi Utama */}
              {bagian === 1 && (
                <section className="space-y-3">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className={label}>Tipe kegiatan</label>
                      <select
                        value={form.tipe_kegiatan}
                        disabled={edit}
                        onChange={(e) => setForm({ ...form, tipe_kegiatan: e.target.value as Tipe })}
                        className={input}
                      >
                        <option value="LAPANGAN">Lapangan (Tahap 1–5)</option>
                        <option value="RAPAT_RUTIN">Rapat Rutin (hanya Tahap 1)</option>
                      </select>
                    </div>
                    <div>
                      <label className={label}>Kode kegiatan {edit ? "" : "(kosongkan = otomatis)"}</label>
                      <input
                        value={form.kode_kegiatan}
                        disabled={edit}
                        onChange={(e) => setForm({ ...form, kode_kegiatan: e.target.value })}
                        placeholder={form.tipe_kegiatan === "LAPANGAN" ? "mis. LP-2026-001" : "mis. RR-2026-001"}
                        className={input}
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <label className={label}>
                        Nama kegiatan <span className="text-red-500">*</span>
                      </label>
                      <input
                        value={form.nama_kegiatan}
                        onChange={(e) => setForm({ ...form, nama_kegiatan: e.target.value })}
                        className={input}
                        autoFocus={!edit}
                      />
                    </div>

                    <div>
                      <label className={label}>
                        Tanggal mulai <span className="text-red-500">*</span>
                      </label>
                      <input type="date" value={form.tgl_mulai} onChange={(e) => setForm({ ...form, tgl_mulai: e.target.value })} className={input} />
                    </div>
                    <div>
                      <label className={label}>
                        Tanggal selesai <span className="text-red-500">*</span>
                      </label>
                      <input type="date" value={form.tgl_selesai} min={form.tgl_mulai || undefined} onChange={(e) => setForm({ ...form, tgl_selesai: e.target.value })} className={input} />
                    </div>

                    {form.tipe_kegiatan === "RAPAT_RUTIN" && (
                      <div className="sm:col-span-2">
                        <label className={label}>
                          Lokasi pelatihan / rapat <span className="text-red-500">*</span>
                        </label>
                        <input value={form.lokasi_pelatihan} onChange={(e) => setForm({ ...form, lokasi_pelatihan: e.target.value })} className={input} />
                      </div>
                    )}

                    <div>
                      <label className={label}>Tahun anggaran</label>
                      <input value={itemEdit?.tahun_anggaran ?? opsi?.tahun_aktif ?? tahunAktif ?? ""} disabled className={input} />
                    </div>
                    <div>
                      <label className={label}>Status</label>
                      <select
                        value={form.status_kegiatan}
                        disabled={!kelolaTim || form.status_kegiatan === "SELESAI"}
                        onChange={(e) => setForm({ ...form, status_kegiatan: e.target.value })}
                        className={input}
                      >
                        <option value="DRAFT">Draft</option>
                        <option value="AKTIF">Aktif</option>
                        {form.status_kegiatan === "SELESAI" && <option value="SELESAI">Selesai</option>}
                      </select>
                    </div>
                  </div>
                </section>
              )}

              {/* Tahap Kegiatan (bagian 4) */}
              {bagian === 4 && (
                <section className="space-y-3">
                  {OPSI_TAHAP.map((o) => (
                    <fieldset key={o.kunci} className="rounded-lg border border-gray-200 p-3">
                      <legend className="px-1 text-sm font-medium text-gray-800">{o.ket}</legend>
                      <div className="flex gap-6">
                        {[true, false].map((nilai) => (
                          <label key={String(nilai)} className="flex cursor-pointer items-center gap-2 py-1 text-sm text-gray-700">
                            <input
                              type="radio"
                              name={o.kunci}
                              checked={form[o.kunci] === nilai}
                              onChange={async () => {
                                if (!nilai && edit && form[o.kunci] && o.tanya && !(await konfirmasi({ judul: "Matikan tahap ini?", pesan: o.tanya }))) return;
                                setForm((f) => (f ? { ...f, [o.kunci]: nilai } : f));
                              }}
                            />
                            {nilai ? "Ada" : "Tidak"}
                          </label>
                        ))}
                      </div>
                      {o.kunci === "ada_pelatihan" && form.ada_pelatihan && (
                        <label className="mt-2 block">
                          <span className={label}>
                            Lokasi pelatihan <span className="text-red-500">*</span>
                          </span>
                          <input value={form.lokasi_pelatihan} onChange={(e) => setForm({ ...form, lokasi_pelatihan: e.target.value })} className={input} />
                        </label>
                      )}
                    </fieldset>
                  ))}
                </section>
              )}

              {bagian === 2 && (
                <section className="space-y-3">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="sm:col-span-2">
                      <label className={label}>Ketua Tim</label>
                      {ketuaBisaDipilih ? (
                        <select
                          value={form.ketua_tim_id}
                          onChange={(e) => setForm({ ...form, ketua_tim_id: e.target.value, operator_ids: form.operator_ids.filter((x) => x !== e.target.value) })}
                          className={input}
                        >
                          <option value="">— Pilih Ketua Tim —</option>
                          {daftarKetua.map((u) => (
                            <option key={u.user_id} value={u.user_id}>
                              {u.nama}
                              {u.ket ? ` (${u.ket})` : ""}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <input value={edit ? itemEdit?.ketua_tim_nama ?? "-" : opsi ? "Anda (pembuat kegiatan)" : "Memuat…"} disabled className={input} />
                      )}
                    </div>

                    <div className="sm:col-span-2">
                      <label className={label}>Anggaran (opsional)</label>
                      <select value={form.anggaran_id} onChange={(e) => setForm({ ...form, anggaran_id: e.target.value })} className={input}>
                        <option value="">— Tanpa anggaran —</option>
                        {daftarAnggaran.map((a) => (
                          <option key={a.anggaran_id} value={a.anggaran_id}>
                            {a.label_ringkas}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="sm:col-span-2">
                      <label className={label}>Operator (boleh lebih dari satu){kelolaTim ? "" : " — hanya Ketua Tim/Admin yang dapat mengubah"}</label>
                      {form.operator_ids.length > 0 && (
                        <div className="mb-2 flex flex-wrap gap-1.5">
                          {form.operator_ids.map((id) => {
                            const u = daftarUser.find((x) => x.user_id === id);
                            return (
                              <span key={id} className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2 py-0.5 text-xs text-blue-700">
                                {u?.nama ?? id}
                                {kelolaTim && (
                                  <button
                                    type="button"
                                    aria-label="Hapus operator"
                                    onClick={() => setForm({ ...form, operator_ids: form.operator_ids.filter((x) => x !== id) })}
                                  >
                                    ×
                                  </button>
                                )}
                              </span>
                            );
                          })}
                        </div>
                      )}
                      {kelolaTim && (
                        <>
                          <input value={cariOperator} onChange={(e) => setCariOperator(e.target.value)} placeholder="Cari nama petugas…" className={`${input} mb-2`} />
                          <div className="max-h-48 overflow-y-auto rounded-lg border border-gray-200">
                            {!opsi && !galatOpsi && <MemuatPanel nama="daftar petugas" />}
                            {operatorTersaring.map((u) => {
                              const on = form.operator_ids.includes(u.user_id);
                              return (
                                <label key={u.user_id} className="flex cursor-pointer items-center gap-2 px-3 py-1.5 text-sm hover:bg-gray-50">
                                  <input
                                    type="checkbox"
                                    checked={on}
                                    onChange={() =>
                                      setForm({
                                        ...form,
                                        operator_ids: on ? form.operator_ids.filter((x) => x !== u.user_id) : [...form.operator_ids, u.user_id],
                                      })
                                    }
                                  />
                                  <span className="min-w-0 flex-1 truncate">{u.nama}</span>
                                  {u.ket && <span className="truncate text-xs text-gray-400">{u.ket}</span>}
                                </label>
                              );
                            })}
                            {opsi && operatorTersaring.length === 0 && <p className="px-3 py-2 text-xs text-gray-500">Tidak ada petugas yang cocok.</p>}
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                </section>
              )}

              {bagian === (form.tipe_kegiatan === "LAPANGAN" ? 4 : 2) && (
                <section className="space-y-3">
                  <PulsaPengaturan
                    nilai={form.pulsa}
                    lapangan={form.tipe_kegiatan === "LAPANGAN"}
                    adaPelatihan={form.ada_pelatihan !== false}
                    salah={!!errForm}
                    ubah={(p) => setForm((f) => (f ? { ...f, pulsa: { ...f.pulsa, ...p } } : f))}
                  />
                  {form.tipe_kegiatan === "LAPANGAN" && (
                    <TanyaWajib
                      nama="wajib_foto_sampel"
                      tanya="Foto sampel wajib diunggah petugas?"
                      ya="Wajib"
                      nilai={form.wajib_foto_sampel}
                      salah={!!errForm}
                      ubah={(v) => setForm((f) => (f ? { ...f, wajib_foto_sampel: v } : f))}
                    />
                  )}
                </section>
              )}

              {/* Pengaturan Lapangan (bagian 3) */}
              {bagian === 3 && form.tipe_kegiatan === "LAPANGAN" && (
                <section className="space-y-3">
                  <details className="rounded-lg border border-gray-200 p-3" open={[formAwal?.dasar_surat_pengirim, formAwal?.dasar_surat_nomor, formAwal?.dasar_surat_tanggal, formAwal?.dasar_surat_perihal].some(Boolean) || !!errForm || undefined}>
                    <summary className="cursor-pointer text-sm font-medium text-gray-800">Dasar Surat Tugas (kalimat “Menimbang”)</summary>
                    <p className="text-xs text-gray-500 sm:col-span-2">
                      Isi semua atau kosongkan semua. Dipakai di Surat Tugas: “Berdasarkan Surat dari … Nomor … tanggal … perihal …, maka perlu menugaskan … sebagai …”.
                    </p>
                    <div className="sm:col-span-2">
                      <label className={label}>Surat dari (pengirim)</label>
                      <input value={form.dasar_surat_pengirim} onChange={(e) => setForm({ ...form, dasar_surat_pengirim: e.target.value })} placeholder="mis. Kepala BPS Provinsi Jawa Tengah" className={input} />
                    </div>
                    <div>
                      <label className={label}>Nomor surat</label>
                      <input value={form.dasar_surat_nomor} onChange={(e) => setForm({ ...form, dasar_surat_nomor: e.target.value })} className={input} />
                    </div>
                    <div>
                      <label className={label}>Tanggal surat</label>
                      <input type="date" value={form.dasar_surat_tanggal} onChange={(e) => setForm({ ...form, dasar_surat_tanggal: e.target.value })} className={input} />
                    </div>
                    <div className="sm:col-span-2">
                      <label className={label}>Perihal</label>
                      <input value={form.dasar_surat_perihal} onChange={(e) => setForm({ ...form, dasar_surat_perihal: e.target.value })} className={input} />
                    </div>
                    <div className="sm:col-span-2">
                      <label className={label}>Sebutan tugas (opsional; kosong = “Petugas”)</label>
                      <input value={form.sebutan_tugas} onChange={(e) => setForm({ ...form, sebutan_tugas: e.target.value })} placeholder="mis. Petugas Pendata Lapangan" className={input} />
                    </div>
                  </details>

                  <div>
                    <label className={label}>Cara cadangan sampel</label>
                    <select value={form.mode_cadangan} onChange={(e) => setForm({ ...form, mode_cadangan: e.target.value as ModeCadangan })} className={input}>
                      <option value="PER_PETUGAS">Per petugas</option>
                      <option value="GLOBAL_KAB">Target kabupaten</option>
                    </select>
                    <p className="mt-1 text-xs text-gray-500">
                      {form.mode_cadangan === "GLOBAL_KAB"
                        ? "Target total satu kabupaten dibagi ke semua petugas; bila utama dan cadangan seorang petugas habis, slotnya dialihkan ke cadangan petugas lain."
                        : "Tiap petugas punya sampel utama dan cadangan sendiri; petugas mengganti sendiri dengan cadangannya."}
                    </p>
                  </div>

                </section>
              )}

              {/* Ringkasan / Konfirmasi sebelum Simpan di langkah terakhir */}
              {stepAktif === totalStep && (
                <section className="rounded-lg border border-blue-100 bg-blue-50/60 p-3.5">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-blue-800">
                    Ringkasan sebelum simpan
                  </h3>
                  <dl className="mt-2.5 grid gap-x-4 gap-y-2 text-xs sm:grid-cols-2">
                    <div>
                      <dt className="text-gray-500">Tipe</dt>
                      <dd className="font-medium text-gray-900">{NAMA_TIPE[form.tipe_kegiatan]}</dd>
                    </div>
                    <div>
                      <dt className="text-gray-500">Tanggal</dt>
                      <dd className="font-medium text-gray-900">
                        {form.tgl_mulai && form.tgl_selesai ? rentang(form.tgl_mulai, form.tgl_selesai) : "-"}
                      </dd>
                    </div>
                    {(form.tipe_kegiatan === "RAPAT_RUTIN" || form.ada_pelatihan) && (
                      <div className="sm:col-span-2">
                        <dt className="text-gray-500">Lokasi</dt>
                        <dd className="font-medium text-gray-900">{form.lokasi_pelatihan.trim() || "-"}</dd>
                      </div>
                    )}
                    <div>
                      <dt className="text-gray-500">Ketua Tim</dt>
                      <dd className="font-medium text-gray-900">{namaKetuaRingkasan}</dd>
                    </div>
                    <div>
                      <dt className="text-gray-500">Jumlah Operator</dt>
                      <dd className="font-medium text-gray-900">{form.operator_ids.length} orang</dd>
                    </div>
                    {[
                      { t: "pulsa_pelatihan" as const, judul: "Pulsa pelatihan", tampil: form.tipe_kegiatan !== "LAPANGAN" || form.ada_pelatihan !== false },
                      { t: "pulsa_lapangan" as const, judul: "Pulsa lapangan", tampil: form.tipe_kegiatan === "LAPANGAN" },
                    ]
                      .filter((x) => x.tampil)
                      .map((x) => (
                        <div key={x.t}>
                          <dt className="text-gray-500">{x.judul}</dt>
                          <dd className="font-medium text-gray-900">
                            {form.pulsa[x.t] === null ? "Belum dijawab" : form.pulsa[x.t] ? `Ada (${ringkasPenerima(form.pulsa, x.t)})` : "Tidak"}
                          </dd>
                        </div>
                      ))}
                    {form.tipe_kegiatan === "LAPANGAN" && (
                      <div>
                        <dt className="text-gray-500">Foto sampel</dt>
                        <dd className="font-medium text-gray-900">{form.wajib_foto_sampel === null ? "Belum dijawab" : form.wajib_foto_sampel ? "Wajib" : "Tidak wajib"}</dd>
                      </div>
                    )}
                    {form.tipe_kegiatan === "LAPANGAN" && (
                      <div className="sm:col-span-2">
                        <dt className="text-gray-500">Tahap opsional aktif</dt>
                        <dd className="font-medium text-gray-900">
                          {OPSI_TAHAP.filter((o) => form[o.kunci]).map((o) => o.nama).join(", ") || "Tidak ada"}
                        </dd>
                      </div>
                    )}
                  </dl>
                </section>
              )}
            </div>

            {errForm && (
              <div role="alert" className="shrink-0 border-t border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700 sm:px-5">
                {errForm}
              </div>
            )}

            {/* Footer sticky */}
            <div className="flex shrink-0 items-center justify-between gap-2 border-t border-gray-200 bg-white px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:px-5 sm:pb-3">
              <div>
                {stepAktif > 1 ? (
                  <button
                    type="button"
                    onClick={kembaliStep}
                    disabled={menyimpan}
                    className="ui-btn ui-btn-sekunder"
                  >
                    ← Kembali
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={tutupForm}
                    disabled={menyimpan}
                    className="ui-btn ui-btn-sekunder"
                  >
                    Batal
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2">
                {edit && stepAktif < totalStep && (
                  <button
                    type="button"
                    onClick={simpan}
                    disabled={menyimpan}
                    className="rounded-lg border border-blue-600 px-4 py-2 text-sm font-medium text-blue-700 transition-colors hover:bg-blue-50 disabled:opacity-50"
                  >
                    {menyimpan ? <Sibuk>Menyimpan…</Sibuk> : "Simpan"}
                  </button>
                )}
                {stepAktif < totalStep ? (
                  <button
                    type="button"
                    onClick={lanjutStep}
                    className="ui-btn ui-btn-utama"
                  >
                    Lanjut →
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={simpan}
                    disabled={menyimpan || (!edit && !opsi)}
                    className="ui-btn ui-btn-utama"
                  >
                    {menyimpan ? <Sibuk>Menyimpan…</Sibuk> : "Simpan"}
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Konfirmasi tutup modal form saat ada perubahan belum disimpan */}
      {konfTutupForm && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/50" onClick={() => setKonfTutupForm(false)} aria-hidden="true" />
          <div role="alertdialog" aria-modal="true" className="relative w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl">
            <h2 className="text-base font-semibold text-gray-900">Tutup form tanpa menyimpan?</h2>
            <p className="mt-2 text-sm text-gray-600">
              Data yang sudah Anda ketik belum disimpan dan akan hilang jika form ditutup sekarang.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setKonfTutupForm(false)}
                className="ui-btn ui-btn-sekunder"
              >
                Lanjutkan isi
              </button>
              <button
                type="button"
                onClick={tutupFormPaksa}
                className="rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-red-700"
              >
                Tutup &amp; buang
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Konfirmasi arsip / hapus */}
      {konfAksi && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/40" onClick={() => !prosesKonf && setKonfAksi(null)} aria-hidden="true" />
          <div role="alertdialog" aria-modal="true" className="relative w-full max-w-md rounded-2xl bg-white p-5 shadow-xl">
            <h2 className="text-base font-semibold">{konfAksi.jenis === "arsip" ? "Arsipkan kegiatan?" : "Hapus permanen?"}</h2>
            <p className="mt-2 text-sm text-gray-600">
              <span className="font-medium text-gray-900">{konfAksi.item.nama_kegiatan}</span>
              {konfAksi.jenis === "arsip"
                ? " akan dipindahkan ke tab Arsip dan menjadi hanya-lihat. Setelah diarsipkan, hanya Admin yang dapat menghapusnya."
                : " akan dihapus selamanya dan tidak bisa dikembalikan. Kegiatan yang sudah punya dokumen, penugasan, sampel, atau SPJ akan ditolak (arsipkan saja)."}
            </p>
            {errKonf && <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{errKonf}</div>}
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setKonfAksi(null)}
                disabled={prosesKonf}
                className="ui-btn ui-btn-sekunder"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={jalankanKonfirmasi}
                disabled={prosesKonf}
                className={`rounded-lg px-4 py-2 text-sm font-medium text-white transition-colors disabled:opacity-50 ${konfAksi.jenis === "arsip" ? "bg-amber-600 hover:bg-amber-700" : "bg-red-600 hover:bg-red-700"}`}
              >
                {prosesKonf ? <Sibuk>Memproses…</Sibuk> : konfAksi.jenis === "arsip" ? "Ya, arsipkan" : "Ya, hapus"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* P3.4 — Duplikasi kegiatan */}
      {dup && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/40" onClick={() => !prosesDup && tutupDup()} aria-hidden="true" />
          <div role="dialog" aria-modal="true" className="relative max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-5 shadow-xl">
            <h2 className="text-base font-semibold">{dup.hasil ? "Kegiatan berhasil diduplikasi" : "Duplikasi kegiatan"}</h2>
            {dup.hasil && (
              <>
                <p className="mt-2 text-sm text-gray-600">Kegiatan baru dibuat dengan kode {dup.hasil.kode}. Catatan:</p>
                <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-amber-800">
                  {dup.hasil.peringatan.map((w, i) => (
                    <li key={i}>{w}</li>
                  ))}
                </ul>
                <div className="mt-5 flex justify-end">
                  <button type="button" onClick={() => {
                      const id = dup.hasil!.id;
                      tutupDup();
                      router.push(`/kegiatan/${id}`);
                    }} className="ui-btn ui-btn-utama">
                    Buka kegiatan baru
                  </button>
                </div>
              </>
            )}
            {!dup.hasil && (<>
            <p className="mt-1 text-xs text-gray-500">
              Menyalin data, dasar surat, Ketua Tim, dan Operator dari “{dup.item.nama_kegiatan}” ke periode baru. Nomor surat tugas, dokumen, foto sampel, perjadin, SPJ, dan nilai tidak disalin.
            </p>
            <div className="mt-4 space-y-3">
              <div>
                <label className={label}>Nama kegiatan baru</label>
                <input className={input} value={dup.nama} maxLength={200} onChange={(e) => setDup({ ...dup, nama: e.target.value })} />
                <p className="mt-1 text-xs text-gray-500">Ubah bulan/tahun pada nama bila perlu.</p>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={label}>Tanggal mulai</label>
                  <input type="date" className={input} value={dup.tgl_mulai} onChange={(e) => setDup({ ...dup, tgl_mulai: e.target.value })} onBlur={() => !dup.tgl_selesai && setDup({ ...dup, tgl_selesai: dup.tgl_mulai })} />
                </div>
                <div>
                  <label className={label}>Tanggal selesai</label>
                  <input type="date" className={input} value={dup.tgl_selesai} min={dup.tgl_mulai || undefined} onChange={(e) => setDup({ ...dup, tgl_selesai: e.target.value })} />
                </div>
              </div>
              <div>
                <label className={label}>Kode kegiatan (opsional)</label>
                <input className={input} value={dup.kode} maxLength={40} placeholder="Kosongkan untuk kode otomatis" onChange={(e) => setDup({ ...dup, kode: e.target.value })} />
              </div>
              {dup.item.tipe_kegiatan === "LAPANGAN" && (
                <label className="flex items-start gap-2 text-sm text-gray-700">
                  <input type="checkbox" className="mt-0.5" checked={dup.salin} onChange={(e) => setDup({ ...dup, salin: e.target.checked })} />
                  <span>
                    Salin petugas
                    <span className="block text-xs text-gray-500">Tanggal tugas digeser mengikuti periode baru; petugas nonaktif dilewati.</span>
                  </span>
                </label>
              )}
              {dup.item.tipe_kegiatan === "LAPANGAN" && (
                <label className="flex items-start gap-2 text-sm text-gray-700">
                  <input type="checkbox" className="mt-0.5" checked={dup.salinSampel} onChange={(e) => setDup({ ...dup, salinSampel: e.target.checked })} />
                  <span>
                    Salin sampel
                    <span className="block text-xs text-gray-500">
                      Status kembali ke awal, foto dan penggantian tidak ikut. {dup.salin ? "Sampel tetap pada petugas yang sama." : "Tanpa salin petugas, sampel belum punya petugas."}
                    </span>
                  </span>
                </label>
              )}
            </div>
            {errDup && <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{errDup}</div>}
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" onClick={() => setDup(null)} disabled={prosesDup} className="ui-btn ui-btn-sekunder">
                Batal
              </button>
              <button type="button" onClick={kirimDuplikasi} disabled={prosesDup} className="ui-btn ui-btn-utama">
                {prosesDup ? <Sibuk>Menyalin…</Sibuk> : "Duplikasi"}
              </button>
            </div>
            </>)}
          </div>
        </div>
      )}

      <div hidden={!pernahMuat} className="space-y-4">{children}</div>
    </>
  );
}