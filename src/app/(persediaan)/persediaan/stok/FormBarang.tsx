"use client";

import { useState, type FormEvent } from "react";
import { Dialog } from "@/components/ui";
import { TombolProses, toast } from "@/components/umpan-balik";
import { ambil, INPUT, json } from "@/lib/persediaan/klien";

export interface IsiBarang { barang_id: string; nama: string; satuan: string; kelompok: string; kode: string | null }

/** Tambah barang (tanpa `barang`) atau ubah barang. `terkunci` = satuan dan kelompok tidak boleh diubah. */
export default function FormBarang({ barang, terkunci = false, onTutup, onSimpan }: { barang?: IsiBarang; terkunci?: boolean; onTutup: () => void; onSimpan: (b: IsiBarang) => void }) {
  const [isi, setIsi] = useState({ nama: barang?.nama ?? "", satuan: barang?.satuan ?? "", kelompok: barang?.kelompok ?? "REGULER", kode: barang?.kode ?? "" });
  const [galat, setGalat] = useState("");
  const [sibuk, setSibuk] = useState(false);
  const ubah = (x: Partial<typeof isi>) => { setGalat(""); setIsi({ ...isi, ...x }); };

  async function simpan(e: FormEvent) {
    e.preventDefault();
    if (sibuk) return;
    setSibuk(true);
    setGalat("");
    try {
      const j = await ambil<{ barang: IsiBarang; diaktifkan?: boolean }>(
        "/api/persediaan/stok",
        json(barang ? "PATCH" : "POST", barang ? { barang_id: barang.barang_id, ...isi } : isi),
      );
      toast(barang ? "Barang diubah." : j.diaktifkan ? "Barang lama yang nonaktif diaktifkan lagi." : "Barang ditambahkan.");
      onSimpan(j.barang);
    } catch (err) {
      setGalat((err as Error).message);
      setSibuk(false);
    }
  }

  return (
    <Dialog
      judul={barang ? "Ubah barang" : "Barang baru"}
      onTutup={() => { if (!sibuk) onTutup(); }}
      aksi={
        <>
          <button type="button" className="ui-btn ui-btn-sekunder min-h-11" disabled={sibuk} onClick={onTutup}>Batal</button>
          <TombolProses type="submit" form="form-barang" className="ui-btn ui-btn-utama min-h-11" sibuk={sibuk} teksSibuk="Menyimpan…">Simpan</TombolProses>
        </>
      }
    >
      <form id="form-barang" onSubmit={simpan} className="space-y-3">
        <label className="block text-sm text-slate-700">Nama barang
          <input type="text" required autoFocus maxLength={150} value={isi.nama} onChange={(e) => ubah({ nama: e.target.value })} className={`mt-1 ${INPUT}`} />
        </label>
        {barang && isi.nama.trim() !== barang.nama && (
          <p className="rounded-lg border border-amber-300 bg-amber-50 p-2 text-sm text-amber-900">Nama baru juga akan tampil di laporan bulan lalu dan kartu stok.</p>
        )}
        <label className="block text-sm text-slate-700">Satuan (mis. Buah, Rim, Dos)
          <input type="text" required maxLength={30} disabled={terkunci} value={isi.satuan} onChange={(e) => ubah({ satuan: e.target.value })} className={`mt-1 ${INPUT} disabled:bg-slate-100`} />
        </label>
        <label className="block text-sm text-slate-700">Kelompok
          <select disabled={terkunci} value={isi.kelompok} onChange={(e) => ubah({ kelompok: e.target.value })} className={`mt-1 ${INPUT} disabled:bg-slate-100`}>
            <option value="REGULER">Reguler</option>
            <option value="SISA_KEGIATAN">Sisa kegiatan</option>
          </select>
        </label>
        {terkunci && <p className="text-xs text-slate-500">Satuan dan kelompok terkunci karena barang sudah punya transaksi.</p>}
        <label className="block text-sm text-slate-700">Kode (boleh kosong)
          <input type="text" maxLength={50} value={isi.kode} onChange={(e) => ubah({ kode: e.target.value })} className={`mt-1 ${INPUT}`} />
        </label>
        {galat && <p role="alert" className="text-sm text-red-700">{galat}</p>}
      </form>
    </Dialog>
  );
}
