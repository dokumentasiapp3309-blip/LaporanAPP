"use client";

import { useCallback, useEffect, useState } from "react";
import DaftarHadir from "./DaftarHadir";

/** 11.2a — Daftar sesi: tambah (bisa banyak kelas sekaligus), ubah, hapus. */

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
const INPUT = "w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-900";
const rentang = (a: string | null, b: string | null) => {
  const f = (t: string) => new Date(`${t}T00:00:00`).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" });
  return !a ? "-" : !b || a === b ? f(a) : `${f(a)} – ${f(b)}`;
};

export default function SesiPanel({ kegiatanId, kategori, onUbah }: { kegiatanId: string; kategori: "PELATIHAN" | "EVALUASI"; onUbah: () => void }) {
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

  const muat = useCallback(async () => {
    try {
      const res = await fetch(`${url}?kategori=${kategori}`, { cache: "no-store" });
      const j = await res.json();
      if (!res.ok) return setGalat(j.error);
      setData(j);
      if (!j.aktif) return;
      const r = await fetch(`${url}?peserta=1&kategori=${kategori}`, { cache: "no-store" });
      const p = await r.json();
      if (r.ok) setPs(p);
      else setGalat(p.error);
    } catch {
      setGalat("Gagal terhubung ke server.");
    }
  }, [url, kategori]);
  useEffect(() => void muat(), [muat]);

  async function kirim(alamat: string, init: RequestInit) {
    setProses(true);
    setGalat(null);
    try {
      const res = await fetch(alamat, init);
      const j = await res.json().catch(() => null);
      if (!res.ok) setGalat(j?.error ?? "Gagal menyimpan.");
      else {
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

  if (!data?.aktif) return galat ? <p className="text-xs text-red-600">{galat}</p> : null;

  const kosong: Form = {
    sesi_id: "",
    jenis_pertemuan_id: data.jenis.find((j) => j.is_aktif)?.jenis_pertemuan_id ?? "",
    gelombang: "", kelas: "", lokasi: "", tgl_mulai: "", tgl_selesai: "",
  };
  const isian = (k: keyof Form, label: string, type = "text") => (
    <label className="block text-xs font-medium text-gray-700">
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

  return (
    <div className="rounded-xl border border-gray-200 bg-white p-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-base font-semibold text-gray-900">{evaluasi ? "Rapat evaluasi" : "Sesi pelatihan"}</h2>
        {!form && (
          <button type="button" onClick={() => { setGalat(null); setLokasiBaru(false); setForm(kosong); }} className="text-sm font-medium text-blue-700 hover:underline">
            Tambah sesi
          </button>
        )}
      </div>

      {!evaluasi && ps && ps.peserta.length + Math.max(data.items.length - 1, 0) > 0 && (
        <p className={`mt-1 text-xs ${belum ? "text-amber-700" : "text-gray-500"}`}>
          {belum ? `${belum} dari ${ps.petugas.length} petugas belum dapat kelas.` : "Semua petugas sudah dapat kelas."}
        </p>
      )}

      <ul className="mt-2 divide-y divide-gray-100 text-sm">
        {data.items.length === 0 && (
          <li className="py-2 text-gray-600">
            {evaluasi
              ? "Belum ada rapat evaluasi."
              : `Mengikuti kegiatan: ${rentang(data.kegiatan.tgl_mulai, data.kegiatan.tgl_selesai)}, ${data.kegiatan.lokasi || "-"}`}
          </li>
        )}
        {data.items.map((s) => (
          <li key={s.sesi_id} className="flex flex-wrap items-center justify-between gap-2 py-2">
            <div>
              <p className="font-medium text-gray-900">
                {[data.jenis.find((j) => j.jenis_pertemuan_id === s.jenis_pertemuan_id)?.nama, s.gelombang && `Gelombang ${s.gelombang}`, s.kelas && `Kelas ${s.kelas}`].filter(Boolean).join(", ")}
              </p>
              <p className="text-xs text-gray-500">
                {s.tgl_mulai ? rentang(s.tgl_mulai, s.tgl_selesai) : `${rentang(data.kegiatan.tgl_mulai, data.kegiatan.tgl_selesai)} (ikut kegiatan)`}
                {", "}
                {s.lokasi || `${data.kegiatan.lokasi || "-"} (ikut kegiatan)`}
              </p>
            </div>
            <div className="flex gap-3 text-xs">
              {ps && (
                <button
                  type="button"
                  className="text-blue-700 hover:underline"
                  onClick={() => {
                    setGalat(null);
                    setCari("");
                    setHanyaBelum(false);
                    setPilih(new Set(ps.peserta.filter((p) => p.sesi_id === s.sesi_id).map((p) => p.user_id)));
                    setBuka(buka === s.sesi_id ? null : s.sesi_id);
                    setCetak(null);
                  }}
                >
                  Peserta (
                  {ps.peserta.filter((p) => p.sesi_id === s.sesi_id).length ||
                    (!evaluasi && data.items.length === 1 ? "semua" : 0)}
                  )
                </button>
              )}
              <button
                type="button"
                className="text-blue-700 hover:underline"
                onClick={() => { setBuka(null); setCetak(cetak === s.sesi_id ? null : s.sesi_id); }}
              >
                Daftar Hadir
              </button>
              <button
                type="button"
                className="text-blue-700 hover:underline"
                onClick={() => { setGalat(null); setLokasiBaru(false); setForm({ ...s, tgl_mulai: s.tgl_mulai ?? "", tgl_selesai: s.tgl_selesai ?? "" }); }}
              >
                Ubah
              </button>
              <button
                type="button"
                disabled={proses}
                className="text-red-600 hover:underline"
                onClick={() => window.confirm("Hapus sesi ini beserta daftar pesertanya?") && void kirim(`${url}?sesi_id=${s.sesi_id}`, { method: "DELETE" })}
              >
                Hapus
              </button>
            </div>
            {cetak === s.sesi_id && <DaftarHadir kegiatanId={kegiatanId} kategori={kategori} sesiId={s.sesi_id} />}
            {buka === s.sesi_id && ps && (
              <div className="w-full rounded-lg border border-gray-200 p-3">
                <input value={cari} onChange={(e) => setCari(e.target.value)} placeholder="Cari nama, Pencacah, Pengawas, Mitra…" className={INPUT} />
                <div className="my-2 flex flex-wrap items-center gap-3 text-xs">
                  <span className="font-medium text-gray-700">{pilih.size} dipilih</span>
                  <button type="button" className="text-blue-700 hover:underline" onClick={() => centang(tampil.map((p) => p.user_id), true)}>
                    Pilih semua yang tampil ({tampil.length})
                  </button>
                  <button type="button" className="text-gray-600 hover:underline" onClick={() => setPilih(new Set())}>Kosongkan</button>
                  {!evaluasi && (
                    <label className="flex items-center gap-1 text-gray-700">
                      <input type="checkbox" checked={hanyaBelum} onChange={(e) => setHanyaBelum(e.target.checked)} />
                      Belum dapat kelas
                    </label>
                  )}
                </div>
                <div className="max-h-64 overflow-y-auto">
                  {tampil.map((p) => (
                    <label key={p.user_id} className="flex items-center gap-2 py-1 text-sm text-gray-800">
                      <input type="checkbox" checked={pilih.has(p.user_id)} onChange={(e) => centang([p.user_id], e.target.checked)} />
                      <span>{p.nama}</span>
                      <span className="text-xs text-gray-500">
                        {PERAN[p.peran]}, {p.pegawai === "MITRA" ? "Mitra" : "ASN"}
                        {!evaluasi && kelasLain(p.user_id) && `, sekarang di ${kelasLain(p.user_id)}`}
                      </span>
                    </label>
                  ))}
                  {!tampil.length && <p className="text-xs text-gray-500">Tidak ada petugas. Atur penugasan di tab Alokasi.</p>}
                </div>
                <button
                  type="button"
                  disabled={proses}
                  className="mt-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
                  onClick={() => void kirim(url, {
                    method: "PATCH",
                    headers: { "Content-Type": "application/json" },
                    // Peserta yang penugasannya sudah dihapus tidak ikut dikirim.
                    body: JSON.stringify({ sesi_id: s.sesi_id, user_ids: ps.petugas.map((p) => p.user_id).filter((i) => pilih.has(i)) }),
                  })}
                >
                  {proses ? "Menyimpan…" : "Simpan peserta"}
                </button>
              </div>
            )}
          </li>
        ))}
      </ul>

      {form && (
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <label className="block text-xs font-medium text-gray-700">
            Jenis pertemuan
            <select value={form.jenis_pertemuan_id} onChange={(e) => setForm({ ...form, jenis_pertemuan_id: e.target.value })} className={`${INPUT} mt-1`}>
              {data.jenis
                .filter((j) => j.is_aktif || j.jenis_pertemuan_id === form.jenis_pertemuan_id)
                .map((j) => <option key={j.jenis_pertemuan_id} value={j.jenis_pertemuan_id}>{j.nama}</option>)}
            </select>
          </label>
          {data.daftar_lokasi.length > 0 ? (
            <div className="space-y-2">
              <label className="block text-xs font-medium text-gray-700">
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
            <button
              type="button"
              disabled={proses}
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
              onClick={() => void kirim(url, {
                method: form.sesi_id ? "PUT" : "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ ...form, kategori }),
              })}
            >
              {proses ? "Menyimpan…" : "Simpan"}
            </button>
            <button type="button" onClick={() => { setForm(null); setGalat(null); }} className="text-sm text-gray-600 hover:underline">Batal</button>
          </div>
        </div>
      )}
      {galat && <p role="alert" className="mt-2 text-xs text-red-600">{galat}</p>}
    </div>
  );
}
