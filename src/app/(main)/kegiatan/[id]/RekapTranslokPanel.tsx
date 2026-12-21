"use client";

/** P6.5b — Panel Rekap Translok (tab Tahap 4). Hanya pengelola: server menjawab 403 untuk yang lain, panel tersembunyi. */
import { useCallback, useEffect, useState } from "react";
import { formatRupiah, tglIndo } from "@/lib/spj";

interface Data {
  hak: { bisaUbah: boolean; bisa_buat: boolean };
  template_siap: boolean;
  siap: { ppk: boolean; bendahara: boolean; pembuat: boolean };
  ringkasan: { jumlah_baris: number; total_biaya: number; belum_disetujui: number };
  pembuat: { default: string | null; opsi: { user_id: string; nama_lengkap: string; peran: string }[] };
  dokumen: { pdf_url: string | null; docx_url: string | null; generated_at: string | null } | null;
  peringatan: string[];
}

const tombol = "rounded-lg px-4 py-2 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-50";

export default function RekapTranslokPanel({ kegiatanId, onUbah }: { kegiatanId: string; onUbah?: () => void }) {
  const url = `/api/kegiatan/${kegiatanId}/rekap-translok`;
  const [data, setData] = useState<Data | null>(null);
  const [sembunyi, setSembunyi] = useState(false);
  const [pembuat, setPembuat] = useState("");
  const [sibuk, setSibuk] = useState<"DOKUMEN" | "XLSX" | null>(null);
  const [galat, setGalat] = useState("");
  const [peringatanBuat, setPeringatanBuat] = useState<string[]>([]);

  const muat = useCallback(async () => {
    try {
      const r = await fetch(url, { cache: "no-store" });
      if ([403, 404, 409].includes(r.status)) return setSembunyi(true);
      const j = await r.json().catch(() => null);
      if (!r.ok || !j?.ringkasan) return setGalat(j?.error ?? "Gagal memuat rekap.");
      setData(j as Data);
      setPembuat((p) => p || (j as Data).pembuat.default || "");
    } catch {
      setGalat("Gagal terhubung ke server.");
    }
  }, [url]);

  useEffect(() => {
    void muat();
  }, [muat]);

  async function buat(format: "DOKUMEN" | "XLSX") {
    setSibuk(format);
    setGalat("");
    setPeringatanBuat([]);
    try {
      // XLSX: GET (boleh juga untuk kegiatan arsip); PDF & DOCX: POST
      const res =
        format === "XLSX"
          ? await fetch(`${url}?format=xlsx${pembuat ? `&pembuat_daftar_id=${pembuat}` : ""}`, { cache: "no-store" })
          : await fetch(url, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ pembuat_daftar_id: pembuat || undefined, format }),
            });
      if (!res.ok) {
        const j = await res.json().catch(() => null);
        setGalat(j?.error ?? "Gagal membuat rekap.");
      } else if (format === "XLSX") {
        const a = document.createElement("a");
        a.href = URL.createObjectURL(await res.blob());
        const nama = /filename\*?=(?:UTF-8'')?"?([^";]+)/i.exec(res.headers.get("Content-Disposition") ?? "")?.[1];
        a.download = nama ? decodeURIComponent(nama) : "Rekap Translok.xlsx";
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      } else {
        const j = await res.json();
        setPeringatanBuat(j.peringatan ?? []);
        await muat();
        onUbah?.();
      }
    } catch {
      setGalat("Gagal terhubung ke server.");
    }
    setSibuk(null);
  }

  if (sembunyi) return null;
  if (!data) return galat ? <p role="alert" className="rounded-xl bg-red-50 p-3 text-xs text-red-700">{galat}</p> : null;

  const { ringkasan: n, siap, dokumen } = data;
  const kurang = [
    n.jumlah_baris === 0 && "Belum ada laporan berstatus Disetujui.",
    !siap.ppk && "PPK belum diatur (menu Admin > Instansi).",
    !siap.bendahara && "Bendahara belum diatur (menu Admin > Instansi).",
    !siap.pembuat && "Kegiatan belum memiliki Ketua Tim atau Operator aktif.",
  ].filter(Boolean) as string[];
  const peringatan = Array.from(new Set([...data.peringatan, ...peringatanBuat]));

  return (
    <section className="space-y-3 rounded-xl border border-gray-200 bg-white p-4 shadow-sm sm:p-5">
      <h2 className="text-base font-semibold text-gray-900">Rekap Translok</h2>
      <p className="text-sm text-gray-700">
        {n.jumlah_baris} baris disetujui, total <b>{formatRupiah(n.total_biaya)}</b>. Belum disetujui: {n.belum_disetujui}.
      </p>
      {[...kurang, ...(data.template_siap ? [] : ["Template Rekap Translok belum diisi (PDF/DOCX belum bisa dibuat)."]), ...peringatan].map((p) => (
        <p key={p} className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">{p}</p>
      ))}
      <label className="block text-xs font-medium text-gray-700">
        Pembuat Daftar
        <select value={pembuat} onChange={(e) => setPembuat(e.target.value)} className="mt-1 block w-full rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 text-sm font-normal sm:w-80">
          {data.pembuat.opsi.map((o) => (
            <option key={o.user_id} value={o.user_id}>{o.nama_lengkap} ({o.peran === "KETUA_TIM" ? "Ketua Tim" : "Operator"})</option>
          ))}
        </select>
      </label>
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={sibuk !== null || !data.hak.bisa_buat || !data.template_siap || kurang.length > 0} onClick={() => void buat("DOKUMEN")} className={`${tombol} bg-blue-600 text-white`}>
          {sibuk === "DOKUMEN" ? "Membuat dokumen…" : dokumen ? "Buat ulang PDF & DOCX" : "Buat PDF & DOCX"}
        </button>
        <button type="button" disabled={sibuk !== null || kurang.length > 0} onClick={() => void buat("XLSX")} className={`${tombol} border border-green-600 text-green-700`}>
          {sibuk === "XLSX" ? "Menyiapkan…" : "Unduh Excel"}
        </button>
      </div>
      {galat && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">{galat}</p>}
      {dokumen && (
        <p className="text-xs text-gray-600">
          Dokumen terakhir{dokumen.generated_at ? ` (${tglIndo(dokumen.generated_at.slice(0, 10))}, UTC)` : ""}:{" "}
          {dokumen.pdf_url && <a href={dokumen.pdf_url} target="_blank" rel="noreferrer" className="font-medium text-blue-700 underline">PDF</a>}{" "}
          {dokumen.docx_url && <a href={dokumen.docx_url} target="_blank" rel="noreferrer" className="font-medium text-blue-700 underline">DOCX</a>}
          . Buat ulang bila status atau nominal laporan berubah.
        </p>
      )}
    </section>
  );
}
