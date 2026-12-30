"use client";

import { toast, Skeleton } from "@/components/umpan-balik";
import { useCallback, useEffect, useRef, useState } from "react";
import { JudulHalaman, KeadaanGagal, KeadaanKosong, Status } from "@/components/ui";
import MenuAksi, { klikBaris } from "@/components/MenuAksi";

async function api<T>(method: string, body?: unknown): Promise<T> {
  const r = await fetch("/api/admin/jenis-pertemuan", {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((j as { error?: string })?.error ?? "Terjadi kesalahan.");
  return j as T;
}

const INPUT = "min-h-11 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500 sm:min-h-9";
const KATEGORI: Record<string, string> = { PELATIHAN: "Pelatihan (tab Pelatihan)", EVALUASI: "Evaluasi (tab Lapangan)" };

interface Jenis {
  jenis_pertemuan_id: string;
  nama: string;
  kategori: string;
  is_aktif: boolean;
}

type Form = { jenis_pertemuan_id?: string; nama: string; kategori: string };

export default function JenisPertemuanClient() {
  const [items, setItems] = useState<Jenis[]>([]);
  const [memuat, setMemuat] = useState(true);
  const [sibuk, setSibuk] = useState(false);
  const [galat, setGalat] = useState("");
  const [form, setForm] = useState<Form>({ nama: "", kategori: "PELATIHAN" });

  const inputNama = useRef<HTMLInputElement>(null);
  // Mengisi form di atas dan memindahkan fokus ke sana.
  const ubah = (i: Jenis) => {
    setForm({ jenis_pertemuan_id: i.jenis_pertemuan_id, nama: i.nama, kategori: i.kategori });
    inputNama.current?.focus();
  };

  const muat = useCallback(async () => {
    try {
      setItems((await api<{ items: Jenis[] }>("GET")).items);
    } catch (e) {
      setGalat(e instanceof Error ? e.message : "Gagal memuat.");
    } finally {
      setMemuat(false);
    }
  }, []);

  useEffect(() => {
    muat();
  }, [muat]);

  async function jalankan(method: string, body: unknown, sesudah?: () => void) {
    setSibuk(true);
    setGalat("");
    try {
      await api(method, body);
      sesudah?.();
      const b = body as { nama?: string; jenis_pertemuan_id?: string } | undefined;
      const nama = b?.nama ?? items.find((x) => x.jenis_pertemuan_id === b?.jenis_pertemuan_id)?.nama ?? "";
      toast(`Jenis pertemuan ${nama} tersimpan`);
      await muat();
    } catch (e) {
      toast(e instanceof Error ? e.message : "Gagal menyimpan.", { gagal: true });
    } finally {
      setSibuk(false);
    }
  }

  const kosongkan = () => setForm({ nama: "", kategori: "PELATIHAN" });

  return (
    <main className="mx-auto max-w-[90rem] space-y-4 p-4 sm:p-6">
      <JudulHalaman judul="Jenis Pertemuan" keterangan="Pilihan jenis untuk sesi pelatihan dan rapat evaluasi di dalam kegiatan." />

      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white p-4">
        <input ref={inputNama} value={form.nama} onChange={(e) => setForm({ ...form, nama: e.target.value })} maxLength={80} placeholder="Nama jenis" aria-label="Nama jenis" className={`${INPUT} w-full sm:w-72`} />
        <select value={form.kategori} onChange={(e) => setForm({ ...form, kategori: e.target.value })} aria-label="Kategori" className={INPUT}>
          {Object.entries(KATEGORI).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        <button onClick={() => jalankan(form.jenis_pertemuan_id ? "PUT" : "POST", form, kosongkan)} disabled={sibuk || !form.nama.trim()} className="ui-btn ui-btn-utama">
          {form.jenis_pertemuan_id ? "Simpan" : "Tambah"}
        </button>
        {form.jenis_pertemuan_id && (
          <button onClick={kosongkan} className="ui-btn ui-btn-sekunder">
            Batal
          </button>
        )}
      </div>

      {galat && <KeadaanGagal pesan={galat} onCobaLagi={() => { setGalat(""); void muat(); }} />}

      <div className="rounded-xl border border-slate-200 bg-white shadow-sm">
        <table className="ui-daftar min-w-full text-sm">
          <thead className="bg-slate-50 text-left text-xs font-semibold text-slate-600">
            <tr>
              <th className="px-4 py-3">Nama</th>
              <th className="px-4 py-3">Kategori</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3"><span className="sr-only">Aksi</span></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {(memuat || items.length === 0) && (
              <tr>
                <td colSpan={4} className="p-4">
                  {memuat ? <Skeleton /> : <KeadaanKosong>Belum ada jenis pertemuan.</KeadaanKosong>}
                </td>
              </tr>
            )}
            {items.map((i) => (
              <tr key={i.jenis_pertemuan_id} {...klikBaris(() => ubah(i))} className={i.is_aktif ? "" : "bg-slate-50 text-slate-500"}>
                <td className="px-4 py-3">
                  <button type="button" onClick={() => ubah(i)} className="text-left font-medium">
                    {i.nama}
                  </button>
                </td>
                <td className="px-4 py-3">{KATEGORI[i.kategori] ?? i.kategori}</td>
                <td className="px-4 py-3">{i.is_aktif ? "Aktif" : <Status jenis="netral">Nonaktif</Status>}</td>
                <td data-aksi className="px-4 py-3 text-right">
                  <MenuAksi
                    label={`Lainnya untuk ${i.nama}`}
                    sibuk={sibuk}
                    aksi={[
                      {
                        teks: i.is_aktif ? "Nonaktifkan" : "Aktifkan",
                        nada: i.is_aktif ? "bahaya" : "baik",
                        jalan: () => void jalankan("PUT", { jenis_pertemuan_id: i.jenis_pertemuan_id, is_aktif: !i.is_aktif }),
                      },
                    ]}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </main>
  );
}
