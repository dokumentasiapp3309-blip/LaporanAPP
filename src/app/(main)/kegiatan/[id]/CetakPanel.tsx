"use client";

import { Status } from "@/components/ui";
// FD.7 — menu cetak Operator: dikelompokkan per petugas; modal preview/cetak sama dengan sisi petugas (FD.6).
import { useCallback, useEffect, useState } from "react";
import DokumenLainModal, { type SuratTugas } from "@/app/(mobile)/petugas/laporan/DokumenLainModal";
import PreviewCetakModal from "@/app/(mobile)/petugas/laporan/PreviewCetakModal";
import { NAMA_STATUS_LAPORAN, type StatusLaporan } from "@/lib/perjadin";
import { tglIndo } from "@/lib/spj";
import { useDesktop } from "@/app/(mobile)/useDesktop";
import { Skeleton, toast } from "@/components/umpan-balik";

interface Item {
  perjadin_id: string;
  perjadin_ke: number;
  petugas_nama: string;
  user_id: string;
  status_laporan: string;
  tgl_berangkat: string | null;
  bisa_cetak: boolean;
  terkunci: Record<string, string>;
  surat_tugas: SuratTugas | null;
  dokumen: { kode_template: string; pdf_url: string | null; docx_url: string | null; generated_at: string | null; usang?: boolean }[];
}
type Hasil = { berhasil: unknown[]; gagal: { kode: string; nama: string; error: string }[]; peringatan: string[]; galat?: string };

const tombol = "ui-btn ui-btn-sekunder min-h-11 sm:min-h-9";

export default function CetakPanel({ kegiatanId }: { kegiatanId: string }) {
  const desktop = useDesktop();
  const url = `/api/kegiatan/${kegiatanId}/spj`;
  const [items, setItems] = useState<Item[] | null>(null);
  const [galat, setGalat] = useState("");
  const [cari, setCari] = useState("");
  const [semua, setSemua] = useState(false);
  const [modal, setModal] = useState<string | null>(null);
  const [antre, setAntre] = useState<{ id: string; kode: string[] } | null>(null);
  const [sibuk, setSibuk] = useState(false);
  const [hasil, setHasil] = useState<Record<string, Hasil>>({});

  const muat = useCallback(async () => {
    try {
      const r = await fetch(url, { cache: "no-store" });
      const j = await r.json().catch(() => null);
      if (!r.ok || !j?.items) return setGalat(j?.error ?? "Gagal memuat daftar dokumen.");
      setItems(j.items);
      setGalat("");
    } catch {
      setGalat("Gagal terhubung ke server.");
    }
  }, [url]);

  useEffect(() => {
    void muat();
  }, [muat]);

  async function buat(id: string, templates: string[]) {
    setSibuk(true);
    const kosong: Hasil = { berhasil: [], gagal: [], peringatan: [] };
    setHasil((h) => ({ ...h, [id]: kosong }));
    try {
      const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ perjadin_id: id, templates }) });
      const j = await r.json().catch(() => ({}));
      setHasil((h) => ({
        ...h,
        [id]: r.ok ? { berhasil: j.berhasil ?? [], gagal: j.gagal ?? [], peringatan: j.peringatan ?? [] } : { ...kosong, galat: j?.error ?? "Gagal membuat dokumen." },
      }));
      const nama = items?.find((x) => x.perjadin_id === id)?.petugas_nama ?? "petugas";
      if (!r.ok || j.gagal?.length) toast(`Dokumen ${nama} belum berhasil dibuat semua`, { gagal: true });
      else toast(`${j.berhasil?.length ?? 0} dokumen dibuat untuk ${nama}`);
      if (r.ok) await muat();
    } catch {
      setHasil((h) => ({ ...h, [id]: { ...kosong, galat: "Gagal membuat dokumen. Periksa koneksi." } }));
      toast("Gagal membuat dokumen. Periksa koneksi.", { gagal: true });
    } finally {
      setSibuk(false);
    }
  }

  const q = cari.trim().toLowerCase();
  const grup = new Map<string, Item[]>();
  for (const it of items ?? []) {
    if ((semua || it.bisa_cetak) && it.petugas_nama.toLowerCase().includes(q)) grup.set(it.user_id, [...(grup.get(it.user_id) ?? []), it]);
  }
  const itModal = items?.find((x) => x.perjadin_id === modal);
  const itAntre = items?.find((x) => x.perjadin_id === antre?.id);

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm sm:p-5">
      <h2 className="text-base font-semibold text-slate-900">Cetak dokumen petugas</h2>
      <div className="mt-2 flex flex-wrap items-center gap-3 text-sm">
        <input type="search" value={cari} onChange={(e) => setCari(e.target.value)} placeholder="Cari nama petugas" aria-label="Cari nama petugas" className="min-h-11 min-w-52 flex-1 rounded-lg border border-slate-300 px-3 sm:min-h-9" />
        <details>
          <summary className="flex min-h-11 cursor-pointer items-center text-blue-700 sm:min-h-9">Filter{semua ? " (1)" : ""}</summary>
          <label className="flex min-h-11 items-center gap-2 text-slate-700 sm:min-h-8">
            <input type="checkbox" checked={semua} onChange={(e) => setSemua(e.target.checked)} />
            Tampilkan juga yang belum bisa dicetak
          </label>
        </details>
      </div>
      {galat && (
        <p role="alert" className="mt-2 flex flex-wrap items-center gap-2 text-sm text-red-700">
          {galat}
          <button type="button" onClick={() => void muat()} className={tombol}>Coba lagi</button>
        </p>
      )}
      {!items && !galat && <Skeleton baris={4} />}
      {items && grup.size === 0 && <p className="mt-3 text-sm text-slate-600">Tidak ada laporan yang cocok.</p>}
      <div className="mt-3 space-y-2">
        {[...grup].sort((a, b) => a[1][0].petugas_nama.localeCompare(b[1][0].petugas_nama, "id")).map(([uid, daftar]) => (
          <details key={uid} open={!!q || grup.size <= 5} className="rounded-lg border border-slate-200">
            <summary className="min-h-11 cursor-pointer px-3 py-3 text-sm font-semibold text-slate-900">
              {daftar[0].petugas_nama} <span className="font-normal text-slate-500">({daftar.length} laporan)</span>
            </summary>
            <ul className="divide-y divide-slate-100 border-t border-slate-100">
              {daftar.sort((a, b) => a.perjadin_ke - b.perjadin_ke).map((it) => {
                const lap = it.dokumen.find((d) => d.kode_template === "LAP_PERJADIN");
                const alasan = lap?.pdf_url ? undefined : it.terkunci.LAP_PERJADIN;
                return (
                  <li key={it.perjadin_id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm">
                    <div>
                      <p className="text-slate-900">Laporan ke-{it.perjadin_ke} · {it.tgl_berangkat ? tglIndo(it.tgl_berangkat) : "tanpa tanggal"}</p>
                      <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-600">
                        <Status jenis={it.status_laporan === "DISETUJUI" ? "selesai" : it.status_laporan === "DIAJUKAN" ? "menunggu" : it.status_laporan === "REVISI" ? "revisi" : "belum"}>
                          {NAMA_STATUS_LAPORAN[it.status_laporan as StatusLaporan] ?? it.status_laporan}
                        </Status>
                        <span>{it.dokumen.length} dokumen dibuat</span>
                        {it.dokumen.some((d) => d.usang) && <span className="text-amber-800">Ada file lama</span>}
                      </p>
                    </div>
                    {it.bisa_cetak && (
                      <div className="flex flex-wrap gap-2">
                        <button type="button" disabled={sibuk || !!alasan} title={alasan} onClick={() => setAntre({ id: it.perjadin_id, kode: ["LAP_PERJADIN"] })} className={tombol}>Cetak Laporan</button>
                        <button type="button" onClick={() => setModal(it.perjadin_id)} className={tombol}>Dokumen lain</button>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </details>
        ))}
      </div>
      {itModal && (
        <DokumenLainModal
          judul={`${itModal.petugas_nama}, laporan ke-${itModal.perjadin_ke}`}
          dokumen={itModal.dokumen}
          terkunci={itModal.terkunci}
          surat_tugas={itModal.surat_tugas}
          onCetak={(kode) => { setModal(null); setAntre({ id: itModal.perjadin_id, kode }); }}
          onTutup={() => setModal(null)}
        />
      )}
      {antre && itAntre && (
        <PreviewCetakModal
          url={`${url}?perjadin_id=${antre.id}&file=`}
          kode={antre.kode}
          dokumen={itAntre.dokumen}
          terkunci={itAntre.terkunci}
          surat_tugas={itAntre.surat_tugas}
          desktop={!!desktop}
          sibuk={sibuk}
          hasil={hasil[antre.id]}
          onBuat={(kode) => buat(antre.id, kode)}
          onTutup={() => setAntre(null)}
        />
      )}
    </div>
  );
}
