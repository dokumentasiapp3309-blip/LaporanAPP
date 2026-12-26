"use client";

import { useState } from "react";
import { KATALOG_FIELD, KODE_DOKUMEN, NAMA_GRUP, type GrupKatalog, type KodeDokumen } from "@/lib/field-katalog";

const INPUT = "min-h-11 rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500";

export default function KatalogField() {
  const [cari, setCari] = useState("");
  const [kode, setKode] = useState<KodeDokumen | "">("");
  const [grup, setGrup] = useState<GrupKatalog | "">("");
  const [tersalin, setTersalin] = useState("");
  const [galat, setGalat] = useState("");

  const q = cari.trim().toLowerCase().replace(/[{}]/g, "");
  const items = KATALOG_FIELD.filter(
    (f) => (!kode || f.berlaku[kode]) && (!grup || f.grup === grup) && (!q || f.kunci.includes(q) || f.label.toLowerCase().includes(q)),
  );

  async function salin(teks: string) {
    setGalat("");
    try {
      await navigator.clipboard.writeText(teks);
      setTersalin(teks);
      setTimeout(() => setTersalin((x) => (x === teks ? "" : x)), 1500);
    } catch {
      setGalat(`Tidak bisa menyalin otomatis. Salin manual: ${teks}`);
    }
  }

  return (
    <div className="space-y-4">
      <details className="text-sm text-gray-600">
        <summary className="flex min-h-11 cursor-pointer items-center text-blue-700 sm:min-h-8">Cara pakai</summary>
        <p>
        Salin field lalu tempel di Google Docs. Tulis dengan huruf kapital (mis. <code className="rounded bg-white px-1">{"{{NAMA}}"}</code>) agar isinya
        kapital semua. Field yang datanya belum ada akan dikosongkan.
        </p>
      </details>

      <div className="flex flex-col gap-2 sm:flex-row">
        <input value={cari} onChange={(e) => setCari(e.target.value)} placeholder="Cari field..." aria-label="Cari field" className={`${INPUT} flex-1`} />
        <select value={kode} onChange={(e) => setKode(e.target.value as KodeDokumen | "")} aria-label="Template" className={INPUT}>
          <option value="">Semua template</option>
          {KODE_DOKUMEN.map((k) => (
            <option key={k} value={k}>{k}</option>
          ))}
        </select>
        <details className="text-sm">
          <summary className="flex min-h-11 cursor-pointer items-center px-2 text-blue-700">{grup ? "Filter (1)" : "Filter"}</summary>
        <select value={grup} onChange={(e) => setGrup(e.target.value as GrupKatalog | "")} aria-label="Kelompok" className={`${INPUT} w-full`}>
          <option value="">Semua kelompok</option>
          {Object.entries(NAMA_GRUP).map(([k, v]) => (
            <option key={k} value={k}>{v}</option>
          ))}
        </select>
        </details>
      </div>

      {galat && <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">{galat}</div>}
      <p className="text-xs text-gray-500">{items.length} field</p>

      <div className="rounded-lg border border-gray-200 bg-white shadow-sm">
        <table className="ui-daftar w-full text-sm">
          <thead className="bg-gray-50 text-left text-xs font-semibold text-gray-600">
            <tr>
              <th className="px-4 py-3">Field</th>
              <th className="px-4 py-3">Keterangan</th>
              <th className="px-4 py-3">Rincian</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {items.length === 0 && (
              <tr>
                <td colSpan={3} className="px-4 py-6 text-center text-gray-500">Tidak ada field yang cocok.</td>
              </tr>
            )}
            {items.map((f) => {
              const teks = `{{${f.kunci}}}`;
              const daftar = KODE_DOKUMEN.filter((k) => f.berlaku[k]);
              const semua = daftar.length === KODE_DOKUMEN.length && daftar.every((k) => f.berlaku[k] === "bebas");
              return (
                <tr key={f.kunci} className="align-top">
                  <td className="px-4 py-3">
                    <code className="break-all text-xs">{teks}</code>
                    <button onClick={() => salin(teks)} className="ml-2 min-h-11 min-w-16 rounded border border-gray-300 px-2 sm:min-h-8 text-xs text-gray-700 hover:bg-gray-50">
                      {tersalin === teks ? "Tersalin" : "Salin"}
                    </button>
                  </td>
                  <td className="px-4 py-3">
                    {f.label}
                    <span className="block text-xs text-gray-400">{NAMA_GRUP[f.grup]}</span>
                  </td>
                  <td className="px-4 py-3 text-xs text-gray-600">
                    <details>
                      <summary className="flex min-h-11 cursor-pointer items-center text-blue-700 sm:min-h-8">Contoh dan pemakaian</summary>
                      <p>Contoh: {f.contoh}</p>
                      <p>
                    Berlaku di:{" "}
                    {kode ? (
                      f.berlaku[kode] === "tabel" ? "Hanya di baris tabel" : "Di mana saja"
                    ) : semua ? (
                      "Semua template"
                    ) : (
                      daftar.map((k) => (f.berlaku[k] === "tabel" ? `${k} (tabel)` : k)).join(", ")
                    )}
                      </p>
                    </details>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
