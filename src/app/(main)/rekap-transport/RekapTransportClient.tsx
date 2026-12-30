"use client";

import { Fragment, useCallback, useEffect, useState } from "react";
import { Dialog, JudulHalaman, KeadaanGagal, KeadaanKosong, Status, TabHalaman, type JenisStatus } from "@/components/ui";
import { MemuatPanel } from "@/components/umpan-balik";
import { tglIndo } from "@/lib/spj";
import { NAMA_BULAN, bulanDari, susunMatriks, type BarisMatriks, type DataRekapTransport, type ItemTranslok } from "@/lib/rekap-transport";

type Tab = "petugas" | "kegiatan";
interface Pilih {
  baris: BarisMatriks;
  bulan: number | null; // null = setahun
}
const STATUS_LAPORAN: Record<string, { jenis: JenisStatus; teks: string }> = {
  DIAJUKAN: { jenis: "menunggu", teks: "Menunggu persetujuan" },
  REVISI: { jenis: "revisi", teks: "Revisi" },
  DISETUJUI: { jenis: "selesai", teks: "Disetujui" },
};
const TAHUN_INI = new Date().getFullYear();

export default function RekapTransportClient() {
  const [tahun, setTahun] = useState(TAHUN_INI);
  const [tab, setTab] = useState<Tab>("petugas");
  const [data, setData] = useState<DataRekapTransport | null>(null);
  const [galat, setGalat] = useState("");
  const [cari, setCari] = useState("");
  const [pilih, setPilih] = useState<Pilih | null>(null);
  const [ulang, setUlang] = useState(0);

  useEffect(() => {
    const batal = new AbortController();
    fetch(`/api/rekap-transport?tahun=${tahun}`, { signal: batal.signal, cache: "no-store" })
      .then(async (r) => {
        const j = await r.json();
        if (!r.ok || !j.ok) throw new Error(j.error || "Gagal memuat rekap.");
        setData(j.data);
      })
      .catch((e: Error) => {
        if (!batal.signal.aborted) setGalat(e.message);
      });
    return () => batal.abort();
  }, [tahun, ulang]);

  const muatUlang = useCallback(() => {
    setGalat("");
    setData(null);
    setUlang((n) => n + 1);
  }, []);

  const siap = data && data.tahun === tahun ? data : null;
  const semua = siap ? susunMatriks(siap, tab) : [];
  const baris = semua.filter((b) => b.nama.toLowerCase().includes(cari.trim().toLowerCase()));
  const kelompok =
    tab === "petugas"
      ? [
          { judul: "ASN", isi: baris.filter((b) => !b.mitra) },
          { judul: "Mitra", isi: baris.filter((b) => b.mitra) },
        ].filter((k) => k.isi.length)
      : [{ judul: "", isi: baris }];

  const sel = (b: BarisMatriks, bulan: number | null) => {
    const n = bulan === null ? b.total : b.bulan[bulan];
    if (!n) return <span className="text-slate-300">–</span>;
    return (
      <button type="button" onClick={() => setPilih({ baris: b, bulan })} aria-label={`${b.nama}, ${bulan === null ? "setahun" : NAMA_BULAN[bulan]}: ${n} translok`} className="ui-btn ui-btn-link min-h-11 min-w-11 px-2 sm:min-h-9 sm:min-w-9">
        {n}
      </button>
    );
  };
  const lengket = "sticky left-0 z-[1] border-r border-slate-200";

  return (
    <main className="mx-auto max-w-[90rem] space-y-4 p-4 sm:p-6">
      <JudulHalaman
        judul="Rekap Transport"
        keterangan="Jumlah translok per bulan menurut tanggal berangkat. Draf tidak dihitung."
        aksi={<a href={`/api/rekap-transport?tahun=${tahun}&format=xlsx`} className="ui-btn ui-btn-sekunder">Unduh Excel</a>}
      />
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-sm">
          Tahun
          <select
            value={tahun}
            onChange={(e) => {
              setGalat("");
              setPilih(null);
              setTahun(Number(e.target.value));
            }}
            className="min-h-11 rounded-lg border border-slate-300 bg-white px-3 text-sm"
          >
            {Array.from({ length: 5 }, (_, i) => TAHUN_INI + 1 - i).map((t) => (
              <option key={t} value={t}>{t}</option>
            ))}
          </select>
        </label>
        <input
          type="search"
          value={cari}
          onChange={(e) => setCari(e.target.value)}
          placeholder={tab === "petugas" ? "Cari nama petugas" : "Cari nama kegiatan"}
          aria-label="Cari"
          className="min-h-11 min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 text-sm sm:max-w-xs"
        />
      </div>

      <TabHalaman
        tab={[{ id: "petugas", nama: "Per Petugas" }, { id: "kegiatan", nama: "Per Kegiatan" }]}
        aktif={tab}
        onPilih={(id) => {
          setTab(id as Tab);
          setCari("");
        }}
      />

      {galat ? (
        <KeadaanGagal pesan={galat} onCobaLagi={muatUlang} />
      ) : !siap ? (
        <MemuatPanel nama="rekap transport" baris={6} />
      ) : !baris.length ? (
        <KeadaanKosong>{semua.length ? "Tidak ada yang cocok dengan pencarian." : `Belum ada translok pada ${tahun}.`}</KeadaanKosong>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-slate-600">
              <tr>
                <th className={`${lengket} min-w-40 bg-slate-50 px-3 py-2 text-left`}>{tab === "petugas" ? "Nama" : "Kegiatan"}</th>
                {NAMA_BULAN.map((b) => (
                  <th key={b} className="px-2 py-2 text-center">{b}</th>
                ))}
                <th className="px-3 py-2 text-center">Total</th>
              </tr>
            </thead>
            <tbody>
              {kelompok.map((k) => (
                <Fragment key={k.judul}>
                  {k.judul && (
                    <tr className="border-t border-slate-200 bg-slate-100">
                      <th colSpan={14} className="px-3 py-1.5 text-left text-xs font-semibold text-slate-600">
                        <span className="sticky left-3">{k.judul}</span>
                      </th>
                    </tr>
                  )}
                  {k.isi.map((b) => (
                    <tr key={b.id} className="border-t border-slate-200">
                      <th scope="row" className={`${lengket} bg-white px-3 py-1 text-left font-normal`}>{b.nama}</th>
                      {NAMA_BULAN.map((n, i) => (
                        <td key={n} className="px-1 py-1 text-center">{sel(b, i)}</td>
                      ))}
                      <td className="px-2 py-1 text-center">{sel(b, null)}</td>
                    </tr>
                  ))}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {pilih && siap && <Rincian data={siap} tab={tab} pilih={pilih} onTutup={() => setPilih(null)} />}
    </main>
  );
}

/** Modal: per petugas -> dikelompokkan per kegiatan; per kegiatan -> per petugas (ASN di atas, mitra di bawah). */
function Rincian({ data, tab, pilih, onTutup }: { data: DataRekapTransport; tab: Tab; pilih: Pilih; onTutup: () => void }) {
  const { baris, bulan } = pilih;
  const item = data.item.filter((i) => (tab === "petugas" ? i.user_id : i.kegiatan_id) === baris.id && (bulan === null || bulanDari(i.tgl_berangkat) === bulan));
  const lawan: Tab = tab === "petugas" ? "kegiatan" : "petugas";
  const grup = susunMatriks({ ...data, item }, lawan);
  const milik = (id: string): ItemTranslok[] => item.filter((i) => (lawan === "kegiatan" ? i.kegiatan_id : i.user_id) === id);
  const periode = bulan === null ? `Tahun ${data.tahun}` : `${NAMA_BULAN[bulan]} ${data.tahun}`;

  return (
    <Dialog judul={`${baris.nama} · ${periode}`} onTutup={onTutup} aksi={<button type="button" className="ui-btn ui-btn-sekunder" onClick={onTutup}>Tutup</button>}>
      <p className="text-sm text-slate-600">Total {item.length} translok</p>
      <ul className="mt-2 divide-y divide-slate-200 text-sm">
        {grup.map((g, n) => (
          <li key={g.id} className="py-2">
            {lawan === "petugas" && (n === 0 || grup[n - 1].mitra !== g.mitra) && <p className="mb-2 text-xs font-semibold text-slate-500">{g.mitra ? "Mitra" : "ASN"}</p>}
            <div className="flex justify-between gap-3 font-semibold">
              <span>{g.nama}</span>
              <span>{g.total}</span>
            </div>
            <ul className="mt-1 text-slate-600">
              {milik(g.id).map((i, k) => (
                <li key={k} className="flex items-center justify-between gap-3 py-0.5">
                  <span>{tglIndo(i.tgl_berangkat)}</span>
                  <Status jenis={STATUS_LAPORAN[i.status]?.jenis ?? "netral"}>{STATUS_LAPORAN[i.status]?.teks ?? i.status}</Status>
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
    </Dialog>
  );
}
