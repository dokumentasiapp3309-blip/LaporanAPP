"use client";

import { useCallback, useEffect, useState } from "react";
import { Dialog, JudulHalaman, KeadaanGagal, KeadaanKosong } from "@/components/ui";
import { Skeleton, TombolProses, toast } from "@/components/umpan-balik";
import { TAUTAN_BERUBAH, type Tautan } from "@/components/useTautan";

type Baris = Tautan & { urutan: number; is_aktif: boolean };
type Isian = { tautan_id?: string; nama: string; url: string; keterangan: string; urutan: string; is_aktif: boolean };
const KOSONG: Isian = { nama: "", url: "https://", keterangan: "", urutan: "0", is_aktif: true };
const API = "/api/admin/tautan-aplikasi";
const INPUT = "mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-base sm:text-sm";

export default function TautanClient() {
  const [items, setItems] = useState<Baris[] | null>(null);
  const [gagal, setGagal] = useState("");
  const [isian, setIsian] = useState<Isian | null>(null);
  const [sibuk, setSibuk] = useState(false);

  const muat = useCallback(async () => {
    setGagal("");
    try {
      const r = await fetch(API);
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      setItems(j.items);
    } catch (e) {
      setGagal((e as Error).message || "Daftar tautan belum bisa dimuat.");
    }
  }, []);
  useEffect(() => void muat(), [muat]);

  async function simpan() {
    if (!isian) return;
    setSibuk(true);
    try {
      const r = await fetch(API, { method: isian.tautan_id ? "PUT" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...isian, urutan: Number(isian.urutan) }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      toast("Tautan disimpan.");
      setIsian(null);
      window.dispatchEvent(new Event(TAUTAN_BERUBAH));
      await muat();
    } catch (e) {
      toast((e as Error).message || "Gagal menyimpan.", { gagal: true });
    } finally {
      setSibuk(false);
    }
  }

  const kolom = (label: string, k: "nama" | "url" | "keterangan" | "urutan", maks: number, type = "text") => (
    <label className="block text-sm text-slate-700">
      {label}
      <input type={type} maxLength={maks} value={isian![k]} onChange={(e) => setIsian({ ...isian!, [k]: e.target.value })} className={INPUT} />
    </label>
  );

  return (
    <main className="mx-auto max-w-3xl space-y-4 p-4 sm:p-6">
      <JudulHalaman judul="Tautan Aplikasi" keterangan="Tampil di menu Aplikasi lain, khusus ASN." aksi={<button type="button" onClick={() => setIsian(KOSONG)} className="ui-btn ui-btn-utama">Tambah tautan</button>} />
      {gagal ? <KeadaanGagal pesan={gagal} onCobaLagi={muat} /> : !items ? <Skeleton /> : items.length === 0 ? <KeadaanKosong>Belum ada tautan.</KeadaanKosong> : (
        <ul className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
          {items.map((t) => (
            <li key={t.tautan_id} className="flex items-center gap-3 p-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold">{t.urutan}. {t.nama}{!t.is_aktif && <span className="ml-2 font-normal text-slate-500">(disembunyikan)</span>}</p>
                <p className="truncate text-sm text-slate-600">{t.url}</p>
              </div>
              <button type="button" onClick={() => setIsian({ ...t, keterangan: t.keterangan ?? "", urutan: String(t.urutan) })} className="ui-btn ui-btn-sekunder">Ubah</button>
            </li>
          ))}
        </ul>
      )}
      {isian && (
        <Dialog judul={isian.tautan_id ? "Ubah tautan" : "Tambah tautan"} onTutup={() => setIsian(null)} aksi={<TombolProses sibuk={sibuk} teksSibuk="Menyimpan…" onClick={simpan}>Simpan</TombolProses>}>
          <div className="space-y-3">
            {kolom("Nama", "nama", 40)}
            {kolom("Alamat (https://)", "url", 500, "url")}
            {kolom("Keterangan singkat (opsional)", "keterangan", 100)}
            {kolom("Urutan (kecil tampil dulu)", "urutan", 3, "number")}
            <label className="flex min-h-11 items-center gap-2 text-sm">
              <input type="checkbox" checked={isian.is_aktif} onChange={(e) => setIsian({ ...isian, is_aktif: e.target.checked })} /> Tampilkan di menu
            </label>
          </div>
        </Dialog>
      )}
    </main>
  );
}
