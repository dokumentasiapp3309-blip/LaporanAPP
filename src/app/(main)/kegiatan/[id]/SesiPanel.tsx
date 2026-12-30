"use client";

import { KeadaanGagal } from "@/components/ui";
import { useCallback, useEffect, useState } from "react";
import DaftarHadir from "./DaftarHadir";
import MenuAksi, { klikBaris } from "@/components/MenuAksi";
import { konfirmasi, toast, TombolProses, Skeleton } from "@/components/umpan-balik";

/** 11.2a — Daftar sesi: tambah (bisa banyak kelas sekaligus), ubah, hapus. `hanyaBaca` (kegiatan arsip): hanya daftar dan peserta. */

interface Sesi {
  sesi_id: string;
  jenis_pertemuan_id: string;
  gelombang: string;
  kelas: string;
  lokasi: string;
  tgl_mulai: string | null;
  tgl_selesai: string | null;
}
interface Peserta {
  petugas: { user_id: string; nama: string; peran: string; pegawai: string }[];
  peserta: { sesi_id: string; user_id: string }[];
}
interface Data {
  aktif: boolean;
  items: Sesi[];
  jenis: { jenis_pertemuan_id: string; nama: string; is_aktif: boolean }[];
  kegiatan: { tgl_mulai: string | null; tgl_selesai: string | null; lokasi: string | null };
  daftar_lokasi: string[];
}
type Form = Record<"sesi_id" | "jenis_pertemuan_id" | "gelombang" | "kelas" | "lokasi" | "tgl_mulai" | "tgl_selesai", string>;

const PERAN: Record<string, string> = { PENDATAAN: "Pencacah", PENGAWASAN: "Pengawas", SUPERVISI: "Supervisor" };
const INPUT = "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900";
const rentang = (a: string | null, b: string | null) => {
  const f = (t: string) => new Date(`${t}T00:00:00`).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" });
  return !a ? "-" : !b || a === b ? f(a) : `${f(a)} – ${f(b)}`;
};

export default function SesiPanel({ kegiatanId, kategori, onUbah, versi = 0, hanyaBaca = false }: { kegiatanId: string; kategori: "PELATIHAN" | "EVALUASI"; onUbah: () => void; versi?: number; hanyaBaca?: boolean }) {
  const url = `/api/kegiatan/${kegiatanId}/sesi`;
  const [data, setData] = useState<Data | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [lokasiBaru, setLokasiBaru] = useState(false);
  const [proses, setProses] = useState(false);
  const [galat, setGalat] = useState<string | null>(null);
  const evaluasi = kategori === "EVALUASI";
  const [ps, setPs] = useState<Peserta | null>(null);
  const [buka, setBuka] = useState<string | null>(null);
  const [cetak, setCetak] = useState<string | null>(null);
  const [pilih, setPilih] = useState<Set<string>>(new Set());
  const [cari, setCari] = useState("");
  const [hanyaBelum, setHanyaBelum] = useState(false);
  const [galatMuat, setGalatMuat] = useState<string | null>(null);
  // Isi saat panel dibuka: pembanding perubahan yang belum disimpan.
  const [awal, setAwal] = useState<Set<string>>(new Set());
  const [formAwal, setFormAwal] = useState("");

  const muat = useCallback(async () => {
    const ambil = async (alamat: string) => {
      const res = await fetch(alamat, { cache: "no-store" });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error ?? "Gagal memuat sesi.");
      return j;
    };
    try {
      const [j, p] = await Promise.all([ambil(`${url}?kategori=${kategori}`), ambil(`${url}?peserta=1&kategori=${kategori}`)]);
      setData(j);
      if (j.aktif) setPs(p);
      setGalatMuat(null);
    } catch (e) {
      setGalatMuat(e instanceof Error && !(e instanceof TypeError) ? e.message : "Gagal terhubung ke server.");
    }
  }, [url, kategori]);
  useEffect(() => void muat(), [muat, versi]);

  async function kirim(alamat: string, init: RequestInit, pesan: string) {
    setProses(true);
    setGalat(null);
    try {
      const res = await fetch(alamat, init);
      const j = await res.json().catch(() => null);
      if (!res.ok) setGalat(j?.error ?? "Gagal menyimpan.");
      else {
        toast(pesan);
        setForm(null);
        setBuka(null);
        setCetak(null);
        await muat();
        onUbah();
      }
    } catch {
      setGalat("Gagal terhubung ke server.");
    } finally {
      setProses(false);
    }
  }

  const pesanMuat = galatMuat && <KeadaanGagal pesan={galatMuat} onCobaLagi={() => void muat()} />;
  if (!data) return pesanMuat || <Skeleton />;
  if (!data.aktif) return pesanMuat || null;

  const kosong: Form = {
    sesi_id: "",
    jenis_pertemuan_id: data.jenis.find((j) => j.is_aktif)?.jenis_pertemuan_id ?? "",
    gelombang: "", kelas: "", lokasi: "", tgl_mulai: "", tgl_selesai: "",
  };
  const isian = (k: keyof Form, label: string, type = "text") => (
    <label className="block text-xs font-medium text-slate-700">
      {label}
      <input type={type} value={form![k]} onChange={(e) => setForm({ ...form!, [k]: e.target.value })} className={`${INPUT} mt-1`} />
    </label>
  );

  const sudah = new Set(ps?.peserta.map((p) => p.user_id));
  const belum = ps ? ps.petugas.filter((p) => !sudah.has(p.user_id)).length : 0;
  const kelasLain = (userId: string) => {
    const s = data.items.find((x) => x.sesi_id !== buka && ps?.peserta.some((p) => p.sesi_id === x.sesi_id && p.user_id === userId));
    return s ? [s.gelombang && `Gel. ${s.gelombang}`, s.kelas && `Kelas ${s.kelas}`, s.lokasi].filter(Boolean).join(", ") : "";
  };
  const q = cari.trim().toLowerCase();
  const tampil = (ps?.petugas ?? []).filter(
    (p) => (!q || `${p.nama} ${PERAN[p.peran]} ${p.pegawai}`.toLowerCase().includes(q)) && (!hanyaBelum || !sudah.has(p.user_id)),
  );
  const centang = (ids: string[], ya: boolean) => {
    const n = new Set(pilih);
    ids.forEach((i) => (ya ? n.add(i) : n.delete(i)));
    setPilih(n);
  };

  // Hanya satu panel terbuka; centang peserta yang belum disimpan ditanyakan dulu.
  async function bolehTutup() {
    const pesertaBerubah = !!buka && (pilih.size !== awal.size || [...pilih].some((i) => !awal.has(i)));
    const formBerubah = !!form && JSON.stringify(form) !== formAwal;
    if (!pesertaBerubah && !formBerubah) return true;
    return konfirmasi({ judul: "Tutup tanpa menyimpan?", pesan: "Ada perubahan yang belum disimpan.", labelYa: "Buang perubahan", bahaya: true });
  }
  async function bukaPeserta(id: string) {
    if (!ps || !(await bolehTutup())) return;
    setGalat(null);
    setCari("");
    setHanyaBelum(false);
    const isiSesi = new Set(ps.peserta.filter((p) => p.sesi_id === id).map((p) => p.user_id));
    setPilih(isiSesi);
    setAwal(isiSesi);
    setBuka(buka === id ? null : id);
    setCetak(null);
    setForm(null);
  }
  async function bukaCetak(id: string) {
    if (!(await bolehTutup())) return;
    setBuka(null);
    setForm(null);
    setCetak(cetak === id ? null : id);
  }
  async function bukaIsian(isi: Form) {
    if (!(await bolehTutup())) return;
    setBuka(null);
    setCetak(null);
    setGalat(null);
    setLokasiBaru(false);
    setForm(isi);
    setFormAwal(JSON.stringify(isi));
  }
  async function hapus(id: string) {
    if (!(await konfirmasi({ judul: "Hapus sesi ini?", pesan: "Daftar pesertanya ikut terhapus.", labelYa: "Hapus", bahaya: true }))) return;
    await kirim(`${url}?sesi_id=${id}`, { method: "DELETE" }, "Sesi dihapus");
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-base font-semibold text-slate-900">{evaluasi ? "Rapat evaluasi" : "Sesi pelatihan"}</h2>
        {!form && !hanyaBaca && (
          <button type="button" onClick={() => void bukaIsian(kosong)} className="ui-btn ui-btn-utama">
            Tambah sesi
          </button>
        )}
      </div>

      {!hanyaBaca && !evaluasi && ps && ps.peserta.length + Math.max(data.items.length - 1, 0) > 0 && (
        <p className={`mt-1 text-xs ${belum ? "text-amber-700" : "text-slate-500"}`}>
          {belum ? `${belum} dari ${ps.petugas.length} petugas belum dapat kelas.` : "Semua petugas sudah dapat kelas."}
        </p>
      )}

      <ul className="mt-2 divide-y divide-slate-100 text-sm">
        {data.items.length === 0 && (
          <li className="py-2 text-slate-600">
            {evaluasi
              ? "Belum ada rapat evaluasi."
              : `Mengikuti kegiatan: ${rentang(data.kegiatan.tgl_mulai, data.kegiatan.tgl_selesai)}, ${data.kegiatan.lokasi || "-"}`}
          </li>
        )}
        {data.items.map((s) => (
          <li key={s.sesi_id} className="flex flex-wrap items-center justify-between gap-2 py-2">
            <div {...(ps ? klikBaris(() => void bukaPeserta(s.sesi_id)) : {})} className="min-w-0 flex-1 basis-48 cursor-pointer px-2 py-1 hover:bg-blue-50 hover:shadow-[inset_4px_0_0_var(--color-blue-600)]">
              <p className="font-medium text-slate-900">
                {[data.jenis.find((j) => j.jenis_pertemuan_id === s.jenis_pertemuan_id)?.nama, s.gelombang && `Gelombang ${s.gelombang}`, s.kelas && `Kelas ${s.kelas}`].filter(Boolean).join(", ")}
              </p>
              <p className="text-xs text-slate-500">
                {s.tgl_mulai ? rentang(s.tgl_mulai, s.tgl_selesai) : `${rentang(data.kegiatan.tgl_mulai, data.kegiatan.tgl_selesai)} (ikut kegiatan)`}
                {", "}
                {s.lokasi || `${data.kegiatan.lokasi || "-"} (ikut kegiatan)`}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {ps && (
                <button type="button" className="ui-btn ui-btn-sekunder" aria-expanded={buka === s.sesi_id} onClick={() => void bukaPeserta(s.sesi_id)}>
                  Peserta ({ps.peserta.filter((p) => p.sesi_id === s.sesi_id).length || (!evaluasi && data.items.length === 1 ? "semua" : 0)})
                </button>
              )}
              {!hanyaBaca && (<>
              <button type="button" className="ui-btn ui-btn-sekunder" aria-expanded={cetak === s.sesi_id} onClick={() => void bukaCetak(s.sesi_id)}>
                Daftar Hadir
              </button>
              <MenuAksi
                label="Aksi sesi"
                sibuk={proses}
                aksi={[
                  { teks: "Ubah sesi", jalan: () => void bukaIsian({ ...s, tgl_mulai: s.tgl_mulai ?? "", tgl_selesai: s.tgl_selesai ?? "" }) },
                  { teks: "Hapus sesi", nada: "bahaya", jalan: () => void hapus(s.sesi_id) },
                ]}
              />
              </>)}
            </div>
            {cetak === s.sesi_id && <DaftarHadir kegiatanId={kegiatanId} kategori={kategori} sesiId={s.sesi_id} versi={versi} />}
            {buka === s.sesi_id && ps && hanyaBaca && (() => {
              const isiSesi = ps.petugas.filter((p) => pilih.has(p.user_id));
              // Sesi pelatihan tunggal tanpa peserta = diikuti semua petugas (sama dengan label tombol).
              const daftar = isiSesi.length || evaluasi || data.items.length > 1 ? isiSesi : ps.petugas;
              return (
                <ul className="max-h-64 w-full overflow-y-auto border-l-2 border-blue-200 pl-3">
                  {daftar.map((p) => (
                    <li key={p.user_id} className="py-1 text-sm text-slate-800">
                      {p.nama} <span className="text-xs text-slate-500">{PERAN[p.peran]}, {p.pegawai === "MITRA" ? "Mitra" : "ASN"}</span>
                    </li>
                  ))}
                  {!daftar.length && <li className="text-xs text-slate-500">Belum ada peserta.</li>}
                </ul>
              );
            })()}
            {buka === s.sesi_id && ps && !hanyaBaca && (
              <div className="w-full border-l-2 border-blue-200 pl-3">
                <input value={cari} onChange={(e) => setCari(e.target.value)} placeholder="Cari nama, Pencacah, Pengawas, Mitra…" className={INPUT} />
                <div className="my-2 flex flex-wrap items-center gap-3 text-xs">
                  <span className="font-medium text-slate-700">{pilih.size} dipilih</span>
                  <button type="button" className="text-blue-700 hover:underline inline-flex min-h-11 items-center sm:min-h-8" onClick={() => centang(tampil.map((p) => p.user_id), true)}>
                    Pilih semua yang tampil ({tampil.length})
                  </button>
                  <button type="button" className="text-slate-600 hover:underline inline-flex min-h-11 items-center sm:min-h-8" onClick={() => setPilih(new Set())}>Kosongkan</button>
                  {!evaluasi && (
                    <label className="flex items-center gap-1 text-slate-700">
                      <input type="checkbox" checked={hanyaBelum} onChange={(e) => setHanyaBelum(e.target.checked)} />
                      Belum dapat kelas
                    </label>
                  )}
                </div>
                <div className="max-h-64 overflow-y-auto">
                  {tampil.map((p) => (
                    <label key={p.user_id} className="flex min-h-11 items-center gap-2 py-1 text-sm text-slate-800 sm:min-h-8">
                      <input type="checkbox" checked={pilih.has(p.user_id)} onChange={(e) => centang([p.user_id], e.target.checked)} />
                      <span>{p.nama}</span>
                      <span className="text-xs text-slate-500">
                        {PERAN[p.peran]}, {p.pegawai === "MITRA" ? "Mitra" : "ASN"}
                        {!evaluasi && kelasLain(p.user_id) && `, sekarang di ${kelasLain(p.user_id)}`}
                      </span>
                    </label>
                  ))}
                  {!tampil.length && <p className="text-xs text-slate-500">Tidak ada petugas. Atur penugasan di tab Alokasi.</p>}
                </div>
                <TombolProses
                  type="button"
                  sibuk={proses}
                  teksSibuk="Menyimpan…"
                  className="ui-btn ui-btn-utama mt-2"
                  onClick={() => void kirim(url, {
                    method: "PATCH",
                    headers: { "Content-Type": "application/json" },
                    // Hanya perubahan sejak panel dibuka; yang bukan petugas lagi tidak ditambahkan.
                    body: JSON.stringify({ sesi_id: s.sesi_id, tambah: ps.petugas.map((p) => p.user_id).filter((i) => pilih.has(i) && !awal.has(i)), keluar: [...awal].filter((i) => !pilih.has(i)) }),
                  }, "Peserta disimpan")}
                >
                  Simpan peserta
                </TombolProses>
                {galat && <p role="alert" className="mt-1 text-xs text-red-600">{galat}</p>}
              </div>
            )}
          </li>
        ))}
      </ul>

      {form && (
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <label className="block text-xs font-medium text-slate-700">
            Jenis pertemuan
            <select value={form.jenis_pertemuan_id} onChange={(e) => setForm({ ...form, jenis_pertemuan_id: e.target.value })} className={`${INPUT} mt-1`}>
              {data.jenis
                .filter((j) => j.is_aktif || j.jenis_pertemuan_id === form.jenis_pertemuan_id)
                .map((j) => <option key={j.jenis_pertemuan_id} value={j.jenis_pertemuan_id}>{j.nama}</option>)}
            </select>
          </label>
          {data.daftar_lokasi.length > 0 ? (
            <div className="space-y-2">
              <label className="block text-xs font-medium text-slate-700">
                Lokasi
                <select
                  value={lokasiBaru ? "__baru" : form.lokasi}
                  onChange={(e) => {
                    const baru = e.target.value === "__baru";
                    setLokasiBaru(baru);
                    setForm({ ...form, lokasi: baru ? "" : e.target.value });
                  }}
                  className={`${INPUT} mt-1`}
                >
                  <option value="">Pilih lokasi…</option>
                  {data.daftar_lokasi.map((l) => <option key={l} value={l}>{l}</option>)}
                  <option value="__baru">Lokasi baru…</option>
                </select>
              </label>
              {lokasiBaru && isian("lokasi", "Nama lokasi baru")}
            </div>
          ) : (
            isian("lokasi", "Lokasi")
          )}
          {isian("tgl_mulai", "Tanggal mulai", "date")}
          {isian("tgl_selesai", "Tanggal selesai", "date")}
          {isian("gelombang", "Gelombang (boleh kosong)")}
          {isian("kelas", form.sesi_id ? "Kelas (boleh kosong)" : "Kelas (boleh kosong; A, B, C = tiga sesi)")}
          <div className="flex gap-3 sm:col-span-2">
            <TombolProses
              type="button"
              sibuk={proses}
              teksSibuk="Menyimpan…"
              onClick={() => void kirim(url, {
                method: form.sesi_id ? "PUT" : "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ ...form, kategori }),
              }, "Sesi disimpan")}
            >
              Simpan
            </TombolProses>
            <button type="button" onClick={() => { setForm(null); setGalat(null); }} className="text-sm text-slate-600 hover:underline inline-flex min-h-11 items-center sm:min-h-8">Batal</button>
          </div>
          {galat && <p role="alert" className="text-xs text-red-600">{galat}</p>}
        </div>
      )}
      {galat && !buka && !form && <p role="alert" className="mt-2 text-xs text-red-600">{galat}</p>}
      {pesanMuat}
    </div>
  );
}
