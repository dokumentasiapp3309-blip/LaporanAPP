"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";

/* P3.1 — Daftar kegiatan (Tahun Aktif / Arsip) + form tambah/ubah + arsipkan + hapus (Admin). */
/* P3.4: tombol + modal "Duplikasi" (salin ke periode berikutnya, Aturan 14); sukses -> /kegiatan/<id baru>. */
/* P3.3: judul kartu menaut ke halaman detail /kegiatan/[id] (P3.2/P3.3). */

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
  operators: { user_id: string; nama: string }[];
  operator_ids: string[];
  peran_saya: string[];
  hak: Hak;
}

interface Opsi {
  tahun_aktif: number | null;
  is_admin: boolean;
  anggaran: { anggaran_id: string; label_ringkas: string; program: string; akun: string }[];
  users: { user_id: string; nama_lengkap: string; jabatan: string; status_pegawai: string }[];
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
  wajib_foto_sampel: boolean;
  status_kegiatan: string;
  operator_ids: string[];
  dasar_surat_pengirim: string;
  dasar_surat_nomor: string;
  dasar_surat_tanggal: string;
  dasar_surat_perihal: string;
  sebutan_tugas: string;
  mode_cadangan: ModeCadangan;
}

interface DupState {
  item: Item;
  nama: string;
  tgl_mulai: string;
  tgl_selesai: string;
  kode: string;
  salin: boolean;
  /** Terisi setelah sukses bila ada peringatan: modal menampilkannya sebelum pindah halaman. */
  hasil?: { id: string; kode: string; peringatan: string[] };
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
  wajib_foto_sampel: false,
  status_kegiatan: "AKTIF",
  operator_ids: [],
  dasar_surat_pengirim: "",
  dasar_surat_nomor: "",
  dasar_surat_tanggal: "",
  dasar_surat_perihal: "",
  sebutan_tugas: "",
  mode_cadangan: "PER_PETUGAS",
};

const NAMA_TIPE: Record<Tipe, string> = { RAPAT_RUTIN: "Rapat Rutin", LAPANGAN: "Lapangan" };
const WARNA_STATUS: Record<string, string> = {
  DRAFT: "bg-gray-100 text-gray-700",
  AKTIF: "bg-green-50 text-green-700",
  SELESAI: "bg-blue-50 text-blue-700",
  ARSIP: "bg-amber-50 text-amber-700",
};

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
  const r = await fetch(url, init);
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

export default function DashboardClient({ tahunAktif }: { tahunAktif: number | null }) {
  const [tab, setTab] = useState<"aktif" | "arsip">("aktif");
  const [qInput, setQInput] = useState("");
  const [q, setQ] = useState("");
  const [tahun, setTahun] = useState("");
  const [page, setPage] = useState(1);
  const [items, setItems] = useState<Item[]>([]);
  const [total, setTotal] = useState(0);
  const [pageSize, setPageSize] = useState(20);
  const [kegiatanAktif, setKegiatanAktif] = useState<number | null>(null);
  const [memuat, setMemuat] = useState(true);
  const [galat, setGalat] = useState("");
  const [pesan, setPesan] = useState("");

  const [opsi, setOpsi] = useState<Opsi | null>(null);
  const [form, setForm] = useState<FormState | null>(null);
  const [itemEdit, setItemEdit] = useState<Item | null>(null);
  const [errForm, setErrForm] = useState("");
  const [menyimpan, setMenyimpan] = useState(false);
  const [cariOperator, setCariOperator] = useState("");
  const [konfirmasi, setKonfirmasi] = useState<{ jenis: "arsip" | "hapus"; item: Item } | null>(null);
  const [errKonf, setErrKonf] = useState("");
  const [prosesKonf, setProsesKonf] = useState(false);
  const router = useRouter();
  const [dup, setDup] = useState<DupState | null>(null);
  const [errDup, setErrDup] = useState("");
  const [prosesDup, setProsesDup] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => {
      setQ(qInput.trim());
      setPage(1);
    }, 350);
    return () => clearTimeout(t);
  }, [qInput]);

  const muat = useCallback(async () => {
    setMemuat(true);
    setGalat("");
    const p = new URLSearchParams({ tab, page: String(page) });
    if (q) p.set("q", q);
    if (tab === "arsip" && tahun) p.set("tahun", tahun);
    const r = await panggil(`/api/kegiatan?${p.toString()}`);
    if (!r.ok) {
      setGalat(r.j?.error ?? "Gagal memuat daftar kegiatan.");
      setItems([]);
      setTotal(0);
    } else {
      setItems(r.j.items ?? []);
      setTotal(r.j.total ?? 0);
      setPageSize(r.j.pageSize ?? 20);
      if (tab === "aktif" && typeof r.j.kegiatan_aktif === "number") setKegiatanAktif(r.j.kegiatan_aktif);
    }
    setMemuat(false);
  }, [tab, page, q, tahun]);

  useEffect(() => {
    muat();
  }, [muat]);

  async function pastikanOpsi(): Promise<Opsi | null> {
    if (opsi) return opsi;
    const r = await panggil("/api/kegiatan/opsi");
    if (!r.ok) {
      setErrForm(r.j?.error ?? "Gagal memuat pilihan form.");
      return null;
    }
    setOpsi(r.j as Opsi);
    return r.j as Opsi;
  }

  async function bukaTambah() {
    setErrForm("");
    setPesan("");
    setItemEdit(null);
    setCariOperator("");
    setForm({ ...FORM_KOSONG });
    await pastikanOpsi();
  }

  async function bukaUbah(it: Item) {
    setErrForm("");
    setPesan("");
    setItemEdit(it);
    setCariOperator("");
    setForm({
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
    });
    await pastikanOpsi();
  }

  function tutupForm() {
    if (menyimpan) return;
    setForm(null);
    setItemEdit(null);
  }

  async function simpan() {
    if (!form) return;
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
      wajib_foto_sampel: form.tipe_kegiatan === "LAPANGAN" && form.wajib_foto_sampel,
      status_kegiatan: form.status_kegiatan,
      operator_ids: form.operator_ids,
      dasar_surat_pengirim: form.dasar_surat_pengirim,
      dasar_surat_nomor: form.dasar_surat_nomor,
      dasar_surat_tanggal: form.dasar_surat_tanggal,
      dasar_surat_perihal: form.dasar_surat_perihal,
      sebutan_tugas: form.sebutan_tugas,
      mode_cadangan: form.tipe_kegiatan === "LAPANGAN" ? form.mode_cadangan : "PER_PETUGAS",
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
    setForm(null);
    setItemEdit(null);
    setPesan(edit ? "Kegiatan diperbarui." : `Kegiatan dibuat${r.j?.item?.kode_kegiatan ? ` (kode ${r.j.item.kode_kegiatan})` : ""}.`);
    if (tab !== "aktif") setTab("aktif");
    else await muat();
  }

  function bukaDuplikasi(it: Item) {
    setErrDup("");
    setPesan("");
    // Nama sumber hanya diprefill (tidak diubah otomatis); pengguna yang mengganti bulan/tahun.
    setDup({ item: it, nama: it.nama_kegiatan, tgl_mulai: "", tgl_selesai: "", kode: "", salin: it.tipe_kegiatan === "LAPANGAN" });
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
    if (!konfirmasi) return;
    setProsesKonf(true);
    setErrKonf("");
    const { jenis, item } = konfirmasi;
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
    setKonfirmasi(null);
    setPesan(jenis === "arsip" ? "Kegiatan dipindahkan ke tab Arsip." : "Kegiatan dihapus permanen.");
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

  const STAT = [
    { label: "Kegiatan Aktif", nilai: kegiatanAktif, ket: tahunAktif ? `Status Aktif, tahun ${tahunAktif}` : "Tahun berjalan" },
    { label: "Sampel Selesai", nilai: null, ket: "Terisi setelah modul Lapangan" },
    { label: "Perjadin Menunggu", nilai: null, ket: "Terisi setelah modul Perjadin" },
    { label: "Rata-rata Nilai", nilai: null, ket: "Terisi setelah modul Penilaian" },
  ];

  return (
    <>
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {STAT.map((x) => (
          <div key={x.label} className="rounded-lg border border-gray-200 bg-white p-4 shadow-sm">
            <p className="text-xs text-gray-500">{x.label}</p>
            <p className={`mt-1 text-2xl font-semibold ${x.nilai === null ? "text-gray-300" : "text-gray-900"}`}>{x.nilai ?? "—"}</p>
            <p className="mt-1 text-xs text-gray-400">{x.ket}</p>
          </div>
        ))}
      </section>

      <section className="rounded-lg border border-gray-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-200 px-4 py-3">
          <div className="flex gap-1 text-sm">
            <button
              onClick={() => {
                setTab("aktif");
                setPage(1);
              }}
              className={`rounded-md px-3 py-1.5 ${tab === "aktif" ? "bg-blue-50 font-medium text-blue-700" : "text-gray-500 hover:bg-gray-100"}`}
            >
              Kegiatan {tahunAktif ?? ""}
            </button>
            <button
              onClick={() => {
                setTab("arsip");
                setPage(1);
              }}
              className={`rounded-md px-3 py-1.5 ${tab === "arsip" ? "bg-blue-50 font-medium text-blue-700" : "text-gray-500 hover:bg-gray-100"}`}
            >
              Arsip
            </button>
          </div>
          <button onClick={bukaTambah} className="rounded-lg bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700">
            + Kegiatan Baru
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 border-b border-gray-100 px-4 py-3">
          <input
            value={qInput}
            onChange={(e) => setQInput(e.target.value)}
            placeholder="Cari nama atau kode kegiatan…"
            className={`${input} max-w-xs`}
          />
          {tab === "arsip" && (
            <select
              value={tahun}
              onChange={(e) => {
                setTahun(e.target.value);
                setPage(1);
              }}
              className={`${input} max-w-[10rem]`}
            >
              <option value="">Semua tahun</option>
              {tahunOpsi.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          )}
        </div>

        {pesan && (
          <div className="mx-4 mt-3 flex items-start justify-between gap-3 rounded-lg border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-800">
            <span>{pesan}</span>
            <button onClick={() => setPesan("")} aria-label="Tutup" className="text-green-700">
              ×
            </button>
          </div>
        )}
        {galat && <div className="mx-4 mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{galat}</div>}

        <div className="divide-y divide-gray-100">
          {memuat &&
            [0, 1, 2].map((i) => (
              <div key={i} className="flex items-center gap-4 px-4 py-4">
                <div className="h-10 w-10 shrink-0 animate-pulse rounded-lg bg-gray-100" />
                <div className="flex-1 space-y-2">
                  <div className="h-3 w-2/3 animate-pulse rounded bg-gray-100" />
                  <div className="h-3 w-1/3 animate-pulse rounded bg-gray-100" />
                </div>
              </div>
            ))}

          {!memuat &&
            items.map((it) => (
              <article key={it.kegiatan_id} className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-semibold text-gray-900">
                      <Link href={`/kegiatan/${it.kegiatan_id}`} className="hover:text-blue-700 hover:underline">
                        {it.nama_kegiatan}
                      </Link>
                    </h3>
                    <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${WARNA_STATUS[it.status_kegiatan] ?? "bg-gray-100 text-gray-700"}`}>
                      {it.status_kegiatan}
                    </span>
                    <span className="rounded-full bg-gray-100 px-2 py-0.5 text-[11px] font-medium text-gray-600">{NAMA_TIPE[it.tipe_kegiatan]}</span>
                  </div>
                  <p className="mt-1 text-xs text-gray-500">
                    {it.kode_kegiatan} · {rentang(it.tgl_mulai, it.tgl_selesai)} · {it.lokasi_pelatihan}
                  </p>
                  <p className="mt-1 text-xs text-gray-500">
                    Ketua Tim: {it.ketua_tim_nama ?? "-"}
                    {it.operators.length > 0 && <> · Operator: {it.operators.map((o) => o.nama).join(", ")}</>}
                  </p>
                  {it.anggaran_label && <p className="mt-1 text-xs text-gray-500">Anggaran: {it.anggaran_label}</p>}
                  {it.peran_saya.length > 0 && <p className="mt-1 text-xs text-blue-700">Peran Anda: {it.peran_saya.join(", ")}</p>}
                </div>
                <div className="flex shrink-0 flex-wrap gap-2">
                  {it.hak.bisaDuplikasi && (
                    <button onClick={() => bukaDuplikasi(it)} className="rounded-lg border border-blue-300 px-3 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-50">
                      Duplikasi
                    </button>
                  )}
                  {it.hak.bisaUbah && (
                    <button onClick={() => bukaUbah(it)} className="rounded-lg border border-gray-300 px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50">
                      Ubah
                    </button>
                  )}
                  {it.hak.bisaArsip && (
                    <button
                      onClick={() => {
                        setErrKonf("");
                        setKonfirmasi({ jenis: "arsip", item: it });
                      }}
                      className="rounded-lg border border-amber-300 px-3 py-1.5 text-xs font-medium text-amber-700 hover:bg-amber-50"
                    >
                      Arsipkan
                    </button>
                  )}
                  {it.hak.bisaHapus && (
                    <button
                      onClick={() => {
                        setErrKonf("");
                        setKonfirmasi({ jenis: "hapus", item: it });
                      }}
                      className="rounded-lg border border-red-300 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50"
                    >
                      Hapus
                    </button>
                  )}
                  {it.status_kegiatan === "ARSIP" && !it.hak.bisaHapus && (
                    <span className="self-center text-xs text-gray-400">Hanya-lihat</span>
                  )}
                </div>
              </article>
            ))}
        </div>

        {!memuat && !galat && items.length === 0 && (
          <p className="border-t border-gray-100 px-4 py-6 text-center text-sm text-gray-500">
            {q ? "Tidak ada kegiatan yang cocok dengan pencarian." : tab === "aktif" ? "Belum ada kegiatan. Klik “+ Kegiatan Baru” untuk memulai." : "Belum ada kegiatan di arsip."}
          </p>
        )}

        {total > pageSize && (
          <div className="flex items-center justify-between border-t border-gray-100 px-4 py-3 text-sm text-gray-600">
            <span>
              Halaman {page} dari {jumlahHalaman} · {total} kegiatan
            </span>
            <div className="flex gap-2">
              <button disabled={page <= 1 || memuat} onClick={() => setPage(page - 1)} className="rounded-lg border border-gray-300 px-3 py-1 disabled:opacity-40">
                Sebelumnya
              </button>
              <button disabled={page >= jumlahHalaman || memuat} onClick={() => setPage(page + 1)} className="rounded-lg border border-gray-300 px-3 py-1 disabled:opacity-40">
                Berikutnya
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Modal form tambah / ubah */}
      {form && (
        <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center">
          <div className="absolute inset-0 bg-black/40" onClick={tutupForm} aria-hidden="true" />
          <div role="dialog" aria-modal="true" className="relative max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-t-2xl bg-white p-5 shadow-xl sm:rounded-2xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-semibold">{edit ? "Ubah Kegiatan" : "Kegiatan Baru"}</h2>
              <button onClick={tutupForm} aria-label="Tutup" className="rounded-lg p-1 text-xl leading-none text-gray-500 hover:bg-gray-100">
                ×
              </button>
            </div>

            {errForm && <div className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{errForm}</div>}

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
                <label className={label}>Nama kegiatan</label>
                <input value={form.nama_kegiatan} onChange={(e) => setForm({ ...form, nama_kegiatan: e.target.value })} className={input} />
              </div>

              <div>
                <label className={label}>Tanggal mulai</label>
                <input type="date" value={form.tgl_mulai} onChange={(e) => setForm({ ...form, tgl_mulai: e.target.value })} className={input} />
              </div>
              <div>
                <label className={label}>Tanggal selesai</label>
                <input type="date" value={form.tgl_selesai} onChange={(e) => setForm({ ...form, tgl_selesai: e.target.value })} className={input} />
              </div>

              <div className="sm:col-span-2">
                <label className={label}>Lokasi pelatihan / rapat</label>
                <input value={form.lokasi_pelatihan} onChange={(e) => setForm({ ...form, lokasi_pelatihan: e.target.value })} className={input} />
              </div>

              <div>
                <label className={label}>Tahun anggaran</label>
                <input value={itemEdit?.tahun_anggaran ?? opsi?.tahun_aktif ?? tahunAktif ?? ""} disabled className={input} />
              </div>
              <div>
                <label className={label}>Status</label>
                <select
                  value={form.status_kegiatan}
                  disabled={!kelolaTim}
                  onChange={(e) => setForm({ ...form, status_kegiatan: e.target.value })}
                  className={input}
                >
                  <option value="DRAFT">Draft</option>
                  <option value="AKTIF">Aktif</option>
                  <option value="SELESAI">Selesai</option>
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className={label}>Ketua Tim</label>
                {ketuaBisaDipilih ? (
                  <select value={form.ketua_tim_id} onChange={(e) => setForm({ ...form, ketua_tim_id: e.target.value, operator_ids: form.operator_ids.filter((x) => x !== e.target.value) })} className={input}>
                    <option value="">— Pilih Ketua Tim —</option>
                    {daftarUser.map((u) => (
                      <option key={u.user_id} value={u.user_id}>
                        {u.nama}
                        {u.ket ? ` (${u.ket})` : ""}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input value={edit ? itemEdit?.ketua_tim_nama ?? "-" : "Anda (pembuat kegiatan)"} disabled className={input} />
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
                            <button type="button" aria-label="Hapus operator" onClick={() => setForm({ ...form, operator_ids: form.operator_ids.filter((x) => x !== id) })}>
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
                    <div className="max-h-40 overflow-y-auto rounded-lg border border-gray-200">
                      {!opsi && <p className="px-3 py-2 text-xs text-gray-500">Memuat…</p>}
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

              {form.tipe_kegiatan === "LAPANGAN" && (
                <fieldset className="grid gap-3 rounded-lg border border-gray-200 p-3 sm:col-span-2 sm:grid-cols-2">
                  <legend className="px-1 text-xs font-semibold text-gray-700">Dasar Surat Tugas (kalimat “Menimbang”)</legend>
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
                </fieldset>
              )}

              {form.tipe_kegiatan === "LAPANGAN" && (
                <div className="sm:col-span-2">
                  <label className={label}>Cara cadangan sampel</label>
                  <select value={form.mode_cadangan} onChange={(e) => setForm({ ...form, mode_cadangan: e.target.value as ModeCadangan })} className={input}>
                    <option value="PER_PETUGAS">Per petugas</option>
                    <option value="GLOBAL_KAB">Target kabupaten</option>
                  </select>
                  <p className="mt-1 text-[11px] text-gray-500">
                    {form.mode_cadangan === "GLOBAL_KAB"
                      ? "Target total satu kabupaten dibagi ke semua petugas; bila utama dan cadangan seorang petugas habis, slotnya dialihkan ke cadangan petugas lain."
                      : "Tiap petugas punya sampel utama dan cadangan sendiri; petugas mengganti sendiri dengan cadangannya."}
                  </p>
                </div>
              )}

              {form.tipe_kegiatan === "LAPANGAN" && (
                <label className="flex items-center gap-2 text-sm text-gray-700 sm:col-span-2">
                  <input type="checkbox" checked={form.wajib_foto_sampel} onChange={(e) => setForm({ ...form, wajib_foto_sampel: e.target.checked })} />
                  Foto sampel wajib diunggah petugas
                </label>
              )}
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button onClick={tutupForm} disabled={menyimpan} className="rounded-lg border border-gray-300 px-4 py-2 text-sm text-gray-700 hover:bg-gray-50 disabled:opacity-50">
                Batal
              </button>
              <button onClick={simpan} disabled={menyimpan || (!edit && !opsi)} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50">
                {menyimpan ? "Menyimpan…" : "Simpan"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Konfirmasi arsip / hapus */}
      {konfirmasi && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/40" onClick={() => !prosesKonf && setKonfirmasi(null)} aria-hidden="true" />
          <div role="alertdialog" aria-modal="true" className="relative w-full max-w-md rounded-2xl bg-white p-5 shadow-xl">
            <h2 className="text-base font-semibold">{konfirmasi.jenis === "arsip" ? "Arsipkan kegiatan?" : "Hapus permanen?"}</h2>
            <p className="mt-2 text-sm text-gray-600">
              <span className="font-medium text-gray-900">{konfirmasi.item.nama_kegiatan}</span>
              {konfirmasi.jenis === "arsip"
                ? " akan dipindahkan ke tab Arsip dan menjadi hanya-lihat. Setelah diarsipkan, hanya Admin yang dapat menghapusnya."
                : " akan dihapus selamanya dan tidak bisa dikembalikan. Kegiatan yang sudah punya dokumen, penugasan, sampel, atau SPJ akan ditolak (arsipkan saja)."}
            </p>
            {errKonf && <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{errKonf}</div>}
            <div className="mt-5 flex justify-end gap-2">
              <button onClick={() => setKonfirmasi(null)} disabled={prosesKonf} className="rounded-lg border border-gray-300 px-4 py-2 text-sm text-gray-700 hover:bg-gray-50 disabled:opacity-50">
                Batal
              </button>
              <button
                onClick={jalankanKonfirmasi}
                disabled={prosesKonf}
                className={`rounded-lg px-4 py-2 text-sm font-medium text-white disabled:opacity-50 ${konfirmasi.jenis === "arsip" ? "bg-amber-600 hover:bg-amber-700" : "bg-red-600 hover:bg-red-700"}`}
              >
                {prosesKonf ? "Memproses…" : konfirmasi.jenis === "arsip" ? "Ya, arsipkan" : "Ya, hapus"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* P3.4 — Duplikasi kegiatan */}
      {dup && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/40" onClick={() => !prosesDup && setDup(null)} aria-hidden="true" />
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
                  <button onClick={() => router.push(`/kegiatan/${dup.hasil!.id}`)} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700">
                    Buka kegiatan baru
                  </button>
                </div>
              </>
            )}
            {!dup.hasil && (<>
            <p className="mt-1 text-xs text-gray-500">
              Menyalin data, dasar surat, Ketua Tim, dan Operator dari “{dup.item.nama_kegiatan}” ke periode baru. Nomor surat tugas, dokumen, sampel, perjadin, SPJ, dan nilai tidak disalin.
            </p>
            <div className="mt-4 space-y-3">
              <div>
                <label className={label}>Nama kegiatan baru</label>
                <input className={input} value={dup.nama} maxLength={200} onChange={(e) => setDup({ ...dup, nama: e.target.value })} />
                <p className="mt-1 text-[11px] text-gray-500">Ubah bulan/tahun pada nama bila perlu.</p>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={label}>Tanggal mulai</label>
                  <input type="date" className={input} value={dup.tgl_mulai} onChange={(e) => setDup({ ...dup, tgl_mulai: e.target.value, tgl_selesai: dup.tgl_selesai || e.target.value })} />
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
                    Salin penugasan petugas
                    <span className="block text-[11px] text-gray-500">Tanggal tugas digeser mengikuti periode baru; petugas nonaktif dilewati.</span>
                  </span>
                </label>
              )}
            </div>
            {errDup && <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{errDup}</div>}
            <div className="mt-5 flex justify-end gap-2">
              <button onClick={() => setDup(null)} disabled={prosesDup} className="rounded-lg border border-gray-300 px-4 py-2 text-sm text-gray-700 hover:bg-gray-50 disabled:opacity-50">
                Batal
              </button>
              <button onClick={kirimDuplikasi} disabled={prosesDup} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50">
                {prosesDup ? "Menyalin…" : "Duplikasi"}
              </button>
            </div>
            </>)}
          </div>
        </div>
      )}
    </>
  );
}
