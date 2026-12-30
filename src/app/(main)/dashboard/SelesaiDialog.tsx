"use client";

import { useEffect, useState } from "react";
import { Dialog, KeadaanGagal } from "@/components/ui";
import { MemuatPanel, TombolProses, toast } from "@/components/umpan-balik";
import { MAKS_ALASAN, periksaAlasan, type InfoSelesai } from "@/lib/kegiatan-selesai";

export default function SelesaiDialog({ id, nama, batal, onTutup, onBerhasil }: { id: string; nama: string; batal: boolean; onTutup: () => void; onBerhasil: () => void }) {
  const [info, setInfo] = useState<InfoSelesai | null>(null);
  const [alasan, setAlasan] = useState<Record<string, string>>({});
  const [galat, setGalat] = useState("");
  const [sibuk, setSibuk] = useState(false);

  useEffect(() => {
    if (batal) return;
    let lepas = false;
    fetch(`/api/kegiatan/${id}/selesai`, { cache: "no-store" })
      .then(async (r) => {
        const j = await r.json();
        if (!r.ok) throw new Error(j.error);
        if (!lepas) setInfo(j);
      })
      .catch((e: Error) => {
        if (!lepas) setGalat(e.message || "Gagal memuat.");
      });
    return () => {
      lepas = true;
    };
  }, [id, batal]);

  const siap = batal || (info !== null && !periksaAlasan(info.tahap, alasan).galat);

  async function simpan() {
    setSibuk(true);
    setGalat("");
    try {
      const r = await fetch(`/api/kegiatan/${id}/selesai`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ aksi: batal ? "BATAL_SELESAI" : "SELESAI", alasan }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      toast(batal ? "Kegiatan kembali Aktif." : "Kegiatan ditandai selesai.");
      onBerhasil();
    } catch (e) {
      setGalat(e instanceof Error && e.message ? e.message : "Gagal menyimpan. Coba lagi.");
      setSibuk(false);
    }
  }

  return (
    <Dialog
      judul={batal ? "Batalkan selesai?" : "Tandai selesai"}
      onTutup={() => {
        if (!sibuk) onTutup();
      }}
      aksi={
        <>
          <button type="button" className="ui-btn ui-btn-sekunder" onClick={onTutup} disabled={sibuk}>Batal</button>
          <TombolProses sibuk={sibuk} disabled={!siap} onClick={() => void simpan()}>{batal ? "Kembalikan ke Aktif" : "Tandai selesai"}</TombolProses>
        </>
      }
    >
      <p className="text-sm font-semibold text-slate-900">{nama}</p>
      {batal ? (
        <p className="mt-2 text-sm text-slate-600">Status kembali Aktif dan alasan penutupan dihapus dari kegiatan (riwayatnya tetap ada di Log Aktivitas).</p>
      ) : !info ? (
        !galat && <MemuatPanel nama="progres kegiatan" baris={3} />
      ) : (
        <div className="mt-2 space-y-4">
          {info.menunggu > 0 && <p className="rounded-lg bg-amber-100 p-3 text-sm text-amber-900">Masih ada {info.menunggu} laporan menunggu verifikasi.</p>}
          {!info.tahap.length ? (
            <p className="text-sm text-slate-600">Semua tahap sudah lengkap.</p>
          ) : (
            info.tahap.map((t) => (
              <label key={t.tahap} className="block">
                <span className="text-sm font-semibold text-slate-900">Tahap {t.tahap} · {t.nama}{t.persen !== null && ` (${t.persen}%)`}</span>
                <span className="block text-xs text-slate-500">Belum: {t.kurang.join(", ")}</span>
                <textarea
                  rows={2}
                  maxLength={MAKS_ALASAN}
                  value={alasan[t.tahap] ?? ""}
                  onChange={(e) => setAlasan((a) => ({ ...a, [t.tahap]: e.target.value }))}
                  placeholder="Alasan belum selesai"
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2 text-sm"
                />
              </label>
            ))
          )}
        </div>
      )}
      {galat && <div className="mt-3">{!info && !batal ? <KeadaanGagal pesan={galat} onCobaLagi={onTutup} /> : <p role="alert" className="text-sm text-red-700">{galat}</p>}</div>}
    </Dialog>
  );
}
