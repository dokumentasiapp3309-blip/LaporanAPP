"use client";
/** PL.5 — Halaman Pulsa: "Perlu dikirim" di atas, riwayat terlipat. */
import { useState } from "react";
import { Skeleton } from "@/components/umpan-balik";
import PulsaKartu from "../../PulsaKartu";
import { usePulsa, type ItemPulsa } from "../../usePulsa";

function kelompok(items: ItemPulsa[]) {
  const m = new Map<string, { nama: string; termin: string[] }>();
  for (const i of items) {
    const k = m.get(i.kegiatan_id) ?? { nama: i.nama_kegiatan, termin: [] };
    k.termin.push(i.termin);
    m.set(i.kegiatan_id, k);
  }
  return Array.from(m);
}

/** Kartu (dan thumbnail Drive) baru dipasang saat baris ini pertama kali dibuka. */
function Termin({ kegiatanId, nama, termin }: { kegiatanId: string; nama: string; termin: string }) {
  const [pernahBuka, setPernahBuka] = useState(false);
  return (
    <details onToggle={(e) => e.currentTarget.open && setPernahBuka(true)}>
      <summary className="cursor-pointer rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-sm text-slate-700">
        {termin === "PELATIHAN" ? "Pulsa pelatihan" : "Pulsa lapangan"}
      </summary>
      {pernahBuka && (
        <div className="mt-2">
          <PulsaKartu kegiatanId={kegiatanId} nama={nama} hanyaTermin={[termin]} />
        </div>
      )}
    </details>
  );
}

export default function HalamanPulsa() {
  const { items, siap, galat } = usePulsa();
  const perlu = items.filter((i) => !i.sudah);
  const sudah = items.filter((i) => i.sudah);
  const kartu = (daftar: ItemPulsa[]) =>
    kelompok(daftar).map(([id, k]) => <PulsaKartu key={id} kegiatanId={id} judul={k.nama} hanyaTermin={k.termin} />);

  return (
    <div className="space-y-3">
      <h1 className="text-xl font-semibold text-slate-900">Bukti Pulsa</h1>
      {galat && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">Gagal memuat data pulsa. Muat ulang halaman.</p>}
      {!siap && !galat && <Skeleton />}
      {siap && (
        <>
          <h2 className="text-base font-semibold text-slate-900">Perlu dikirim ({perlu.length})</h2>
          {perlu.length ? kartu(perlu) : <p className="text-sm text-slate-500">Tidak ada yang perlu dikirim.</p>}
          {sudah.length > 0 && (
            <details>
              <summary className="cursor-pointer text-sm font-semibold text-blue-700">Sudah dikirim ({sudah.length})</summary>
              <div className="mt-2 space-y-3">
                {kelompok(sudah).map(([id, k]) => (
                  <div key={id} className="space-y-2">
                    <h3 className="text-sm font-semibold text-slate-900">{k.nama}</h3>
                    {k.termin.map((t) => (
                      <Termin key={t} kegiatanId={id} nama={k.nama} termin={t} />
                    ))}
                  </div>
                ))}
              </div>
            </details>
          )}
        </>
      )}
    </div>
  );
}
