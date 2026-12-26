"use client";

/** Backlog 21: kategori dokumentasi umum, bagian dari tab "Jenis Upload". */
import { useCallback, useEffect, useState } from "react";
import { konfirmasi, toast, TombolProses, Skeleton } from "@/components/umpan-balik";

interface Item { kategori_id: string; nama: string; contoh_isian: string; urutan: number; is_aktif: boolean }
type Form = { kategori_id?: string; nama: string; contoh_isian: string; urutan: string; is_aktif: boolean };

const INPUT = "min-h-11 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500";
const URL_API = "/api/admin/kategori-dokumentasi";

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, init);
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((j as { error?: string })?.error ?? "Terjadi kesalahan.");
  return j as T;
}

export default function KategoriDokumentasi() {
  const [items, setItems] = useState<Item[] | null>(null);
  const [galat, setGalat] = useState("");
  const [form, setForm] = useState<Form | null>(null);
  const [sibuk, setSibuk] = useState(false);

  const muat = useCallback(async () => {
    try {
      setItems((await api<{ items: Item[] }>(URL_API)).items);
      setGalat("");
    } catch (e) {
      setItems([]);
      setGalat(e instanceof Error ? e.message : "Gagal memuat.");
    }
  }, []);

  useEffect(() => {
    muat();
  }, [muat]);

  async function simpan(e: React.FormEvent) {
    e.preventDefault();
    if (!form) return;
    setSibuk(true);
    try {
      await api(URL_API, { method: form.kategori_id ? "PUT" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(form) });
      toast(`Kategori "${form.nama}" tersimpan`);
      setForm(null);
      await muat();
    } catch (er) {
      setGalat(er instanceof Error ? er.message : "Gagal menyimpan.");
    } finally {
      setSibuk(false);
    }
  }

  async function hapus(k: Item) {
    if (!(await konfirmasi({ judul: "Hapus kategori?", pesan: `Kategori "${k.nama}" akan dihapus.`, bahaya: true }))) return;
    try {
      await api(`${URL_API}?kategori_id=${k.kategori_id}`, { method: "DELETE" });
      toast("Kategori dihapus");
      setForm(null);
      await muat();
    } catch (er) {
      setGalat(er instanceof Error ? er.message : "Gagal menghapus.");
    }
  }

  const ubah = (k: Item) => {
    setGalat("");
    setForm({ ...k, urutan: String(k.urutan) });
  };

  return (
    <section className="mt-8 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-gray-900">Kategori Dokumentasi</h2>
          <p className="text-sm text-gray-500">Pilihan kategori untuk foto dokumentasi umum di lapangan.</p>
        </div>
        <button type="button" className="ui-btn ui-btn-utama min-h-11 sm:min-h-9" onClick={() => { setGalat(""); setForm({ nama: "", contoh_isian: "", urutan: String((items?.length ?? 0) + 1), is_aktif: true }); }}>
          Tambah kategori
        </button>
      </div>

      {galat && <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{galat}</div>}

      {form && (
        <form onSubmit={simpan} className="grid gap-3 rounded-lg border border-blue-200 bg-blue-50/40 p-4 sm:grid-cols-2">
          <label className="block text-sm text-gray-700">
            Nama kategori
            <input required maxLength={50} value={form.nama} onChange={(e) => setForm({ ...form, nama: e.target.value })} className={INPUT} />
          </label>
          <label className="block text-sm text-gray-700">
            Urutan
            <input inputMode="numeric" value={form.urutan} onChange={(e) => setForm({ ...form, urutan: e.target.value })} className={INPUT} />
          </label>
          <label className="block text-sm text-gray-700 sm:col-span-2">
            Contoh isian cepat (pisahkan dengan koma)
            <input maxLength={200} value={form.contoh_isian} onChange={(e) => setForm({ ...form, contoh_isian: e.target.value })} className={INPUT} placeholder="mis. Kantor Desa, Ketua RT" />
          </label>
          <label className="flex min-h-11 items-center gap-2 text-sm text-gray-700">
            <input type="checkbox" checked={form.is_aktif} onChange={(e) => setForm({ ...form, is_aktif: e.target.checked })} />
            Aktif (bisa dipilih)
          </label>
          <div className="flex justify-end gap-2">
            <button type="button" className="ui-btn ui-btn-sekunder min-h-11 sm:min-h-9" onClick={() => setForm(null)}>Batal</button>
            <TombolProses type="submit" sibuk={sibuk} teksSibuk="Menyimpan..." className="ui-btn ui-btn-utama min-h-11 sm:min-h-9">Simpan</TombolProses>
          </div>
        </form>
      )}

      <ul className="divide-y divide-gray-100 rounded-lg border border-gray-200 bg-white shadow-sm">
        {items === null && <li className="p-4"><Skeleton /></li>}
        {items?.length === 0 && <li className="p-4 text-center text-sm text-gray-500">Belum ada kategori.</li>}
        {items?.map((k) => (
          <li key={k.kategori_id} className="flex items-center justify-between gap-3 px-4 py-2">
            <div className="min-w-0">
              <p className="break-words text-sm font-medium text-gray-900">
                {k.nama}
                {!k.is_aktif && <span className="ml-2 rounded bg-gray-100 px-2 py-0.5 text-xs text-gray-600">Nonaktif</span>}
              </p>
              {k.contoh_isian && <p className="break-words text-xs text-gray-500">{k.contoh_isian}</p>}
            </div>
            <div className="flex shrink-0 gap-1">
              <button type="button" className="min-h-11 px-2 text-sm font-medium text-blue-700" onClick={() => ubah(k)}>Ubah</button>
              <button type="button" className="min-h-11 px-2 text-sm font-medium text-red-700" onClick={() => hapus(k)}>Hapus</button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
