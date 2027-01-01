"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { Dialog, JudulHalaman, KeadaanGagal, KeadaanKosong, Segmen, Status, type JenisStatus } from "@/components/ui";
import { konfirmasi, Sibuk, tanyaAlasan, toast } from "@/components/umpan-balik";
import { MemuatPanel } from "../Memuat";
import { ambil, angka, INPUT, json, tanggalWib, tglWib, waktuWib, type GalatApi } from "@/lib/persediaan/klien";

type Saring = "DIAJUKAN" | "DISERAHKAN" | "BATAL";

interface Ringkas {
  permintaan_id: string;
  nomor: string;
  status: Saring;
  pemohon_nama: string;
  tim_nama: string;
  diajukan_at: string;
  tanggal_serah: string | null;
  jumlah_barang: number;
  kurang: boolean;
}

interface Item {
  item_id: string;
  nama: string;
  satuan: string;
  jumlah_diminta: number;
  jumlah_diserahkan: number | null;
  stok: number;
  menunggu: number;
}

interface Rincian {
  permintaan: { status: Saring; diajukan_at: string; tanggal_serah: string | null; pemohon_nama: string; tim_nama: string; alasan_batal: string | null; dibatalkan_at: string | null; dibatalkan_nama: string | null };
  items: Item[];
}

const STATUS: Record<Saring, [JenisStatus, string]> = {
  DIAJUKAN: ["menunggu", "Diajukan"],
  DISERAHKAN: ["selesai", "Diserahkan"],
  BATAL: ["netral", "Batal"],
};

const KOSONG: Record<Saring, string> = {
  DIAJUKAN: "Tidak ada pengajuan yang menunggu.",
  DISERAHKAN: "Belum ada barang yang diserahkan.",
  BATAL: "Tidak ada pengajuan yang dibatalkan.",
};

type Halaman = { items: Ringkas[]; lanjut: boolean };
const muatHalaman = (status: Saring, cari: string, bulan: string, lewati: number) =>
  ambil<Halaman>(`/api/persediaan/serah?status=${status}&cari=${encodeURIComponent(cari)}&bulan=${bulan}&lewati=${lewati}`);

/** 24 bulan terakhir (WIB), terbaru dulu. */
function daftarBulan() {
  const [t, b] = tglWib(new Date()).split("-").map(Number);
  return Array.from({ length: 24 }, (_, i) => {
    const d = new Date(Date.UTC(t, b - 1 - i, 1));
    return { id: d.toISOString().slice(0, 7), nama: d.toLocaleDateString("id-ID", { timeZone: "UTC", month: "long", year: "numeric" }) };
  });
}

const batas = (i: Item) => Math.min(i.jumlah_diminta, i.stok);
/** Lama menunggu dalam hari kalender WIB. */
const menunggu = (iso: string) => {
  const hari = Math.round((Date.parse(tglWib(new Date())) - Date.parse(tglWib(new Date(iso)))) / 86400_000);
  return hari > 0 ? `menunggu ${hari} hari` : "masuk hari ini";
};

/** Isian yang belum dikirim per pengajuan, agar tidak hilang saat pindah pilihan. */
type Draf = { jumlah: Record<string, string>; tgl?: string };

const LAYAR_LEBAR = "(min-width: 1024px)";
function langgananLayar(f: () => void) {
  const m = window.matchMedia(LAYAR_LEBAR);
  m.addEventListener("change", f);
  return () => m.removeEventListener("change", f);
}

/** Laptop: panel kanan. HP: dialog. */
function Wadah({ judul, onTutup, aksi, children }: { judul: string; onTutup: () => void; aksi: ReactNode; children: ReactNode }) {
  const panel = useSyncExternalStore(langgananLayar, () => window.matchMedia(LAYAR_LEBAR).matches, () => false);
  if (!panel) return <Dialog judul={judul} onTutup={onTutup} aksi={aksi}>{children}</Dialog>;
  return (
    <section aria-label={`Rincian ${judul}`} className="sticky top-[4.5rem] max-h-[calc(100dvh-5.5rem)] max-w-3xl overflow-y-auto rounded-xl border border-slate-200 bg-white px-5 pt-5">
      <h2 className="break-all text-base font-semibold text-slate-900">{judul}</h2>
      <div className="mt-3">{children}</div>
      <div className="sticky bottom-0 mt-5 flex flex-wrap justify-end gap-2 border-t border-slate-200 bg-white py-3">{aksi}</div>
    </section>
  );
}

export default function AntreanClient() {
  const [saring, setSaring] = useState<Saring>("DIAJUKAN");
  const [data, setData] = useState<Halaman | null>(null);
  const [galat, setGalat] = useState("");
  const [versi, setVersi] = useState(0);
  const [buka, setBuka] = useState<Ringkas | null>(null);
  const [draf] = useState(() => new Map<string, Draf>());
  const [cari, setCari] = useState("");
  const [kata, setKata] = useState(""); // yang sudah dikirim ke server
  const [bulan, setBulan] = useState("");
  const [bulanOpsi] = useState(daftarBulan);
  const [galatLagi, setGalatLagi] = useState("");
  const [sedangLagi, setSedangLagi] = useState(false);
  const giliran = useRef(0); // jawaban untuk daftar lama diabaikan
  const berjalan = useRef(false);
  const ujung = useRef<HTMLDivElement>(null);
  const bulanDipakai = saring === "DIAJUKAN" ? "" : bulan;

  /** Kosongkan daftar sebelum memuat dengan saringan lain. */
  const ulang = useCallback(() => {
    giliran.current++;
    setData(null);
    setGalat("");
  }, []);

  useEffect(() => {
    if (cari.trim() === kata) return;
    const t = setTimeout(() => {
      ulang();
      setKata(cari.trim());
    }, 400);
    return () => clearTimeout(t);
  }, [cari, kata, ulang]);

  useEffect(() => {
    const g = ++giliran.current;
    berjalan.current = true; // tahan "muat lagi" sampai giliran pertama tiba
    muatHalaman(saring, kata, bulanDipakai, 0)
      .then((j) => {
        if (g !== giliran.current) return;
        berjalan.current = false;
        setSedangLagi(false);
        setGalatLagi("");
        setGalat("");
        // Yang menunggu paling lama di atas; daftar lain mengikuti urutan server.
        setData(saring === "DIAJUKAN" ? { ...j, items: [...j.items].sort((a, b) => Date.parse(a.diajukan_at) - Date.parse(b.diajukan_at)) } : j);
      })
      .catch((e: Error) => {
        if (g !== giliran.current) return;
        berjalan.current = false;
        setGalat(e.message);
      });
  }, [saring, kata, bulanDipakai, versi]);

  const muatLagi = useCallback(async () => {
    if (!data?.lanjut || berjalan.current) return;
    berjalan.current = true;
    const g = giliran.current;
    setSedangLagi(true);
    setGalatLagi("");
    try {
      const j = await muatHalaman(saring, kata, bulanDipakai, data.items.length);
      if (g !== giliran.current) return;
      const ada = new Set(data.items.map((p) => p.permintaan_id));
      const baru = j.items.filter((p) => !ada.has(p.permintaan_id));
      setData({ items: [...data.items, ...baru], lanjut: j.lanjut && baru.length > 0 });
    } catch (e) {
      if (g === giliran.current) setGalatLagi((e as Error).message);
    }
    if (g === giliran.current) {
      berjalan.current = false;
      setSedangLagi(false);
    }
  }, [data, saring, kata, bulanDipakai]);

  // Muat giliran berikutnya saat ujung daftar mendekati layar.
  useEffect(() => {
    const el = ujung.current;
    if (!el || galatLagi) return;
    const amati = new IntersectionObserver((x) => { if (x[0].isIntersecting) void muatLagi(); }, { rootMargin: "200px" });
    amati.observe(el);
    return () => amati.disconnect();
  }, [muatLagi, galatLagi]);

  const daftar = data?.items;
  const disaring = !!(kata || bulanDipakai);

  return (
    <main className="mx-auto max-w-[90rem] space-y-4 p-4">
      <JudulHalaman judul="Antrean" keterangan="Stok berkurang setelah Anda mengonfirmasi penyerahan." />
      <Segmen<Saring>
        label="Status pengajuan"
        aktif={saring}
        pilihan={[{ id: "DIAJUKAN", nama: "Menunggu" }, { id: "DISERAHKAN", nama: "Diserahkan" }, { id: "BATAL", nama: "Batal" }]}
        onPilih={(s) => {
          if (s === saring) return;
          ulang();
          setSaring(s);
          setBuka(null);
        }}
      />
      <div className="flex flex-wrap gap-2">
        <div className="min-w-0 flex-1 sm:max-w-sm">
          <input type="search" value={cari} maxLength={50} onChange={(e) => setCari(e.target.value)} placeholder="Cari nama atau tim" aria-label="Cari nama pemohon atau tim" className={INPUT} />
        </div>
        {saring !== "DIAJUKAN" && (
          <div className="w-full sm:w-52">
            <select value={bulan} onChange={(e) => { ulang(); setBulan(e.target.value); }} aria-label={saring === "DISERAHKAN" ? "Bulan diserahkan" : "Bulan dibatalkan"} className={INPUT}>
              <option value="">Semua bulan</option>
              {bulanOpsi.map((b) => <option key={b.id} value={b.id}>{saring === "DISERAHKAN" ? "Diserahkan" : "Dibatalkan"} {b.nama}</option>)}
            </select>
          </div>
        )}
      </div>
      <div className="space-y-4 lg:grid lg:grid-cols-[minmax(0,24rem)_minmax(0,1fr)] lg:items-start lg:gap-4 lg:space-y-0">
      <div>
      {galat ? (
        <KeadaanGagal pesan={galat} onCobaLagi={() => { ulang(); setVersi((v) => v + 1); }} />
      ) : !daftar ? (
        <MemuatPanel nama="antrean" baris={4} />
      ) : !daftar.length ? (
        <KeadaanKosong>{disaring ? "Tidak ada pengajuan yang cocok." : KOSONG[saring]}</KeadaanKosong>
      ) : (
        <ul className="space-y-3">
          {daftar.map((p) => (
            <li key={p.permintaan_id}>
              <button type="button" onClick={() => setBuka(p)} aria-current={buka?.permintaan_id === p.permintaan_id ? "true" : undefined} className={`w-full rounded-xl border p-4 text-left focus-visible:ring-2 focus-visible:ring-blue-600 ${buka?.permintaan_id === p.permintaan_id ? "border-teal-700 bg-teal-50" : "border-slate-200 bg-white hover:border-slate-400"}`}>
                <span className="flex flex-wrap items-center justify-between gap-2">
                  <span className="break-all text-sm font-semibold text-slate-900">{p.nomor}</span>
                  <span className="flex flex-wrap gap-1">
                    {p.kurang && <Status jenis="belum">Stok kurang</Status>}
                    <Status jenis={STATUS[p.status][0]}>{STATUS[p.status][1]}</Status>
                  </span>
                </span>
                <span className="mt-1 block text-sm text-slate-700">{p.pemohon_nama}, {p.tim_nama}</span>
                <span className="block text-xs text-slate-500">
                  {p.jumlah_barang} barang, diajukan {tanggalWib(p.diajukan_at)}
                  {p.status === "DIAJUKAN" && `, ${menunggu(p.diajukan_at)}`}
                  {p.tanggal_serah && `, diserahkan ${tanggalWib(p.tanggal_serah)}`}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {!galat && data?.lanjut && (
        <div ref={ujung} className="flex flex-col items-center gap-2 py-3 text-sm text-slate-600">
          {galatLagi && <p role="alert" className="text-red-700">{galatLagi}</p>}
          {sedangLagi ? (
            <p role="status">Memuat pengajuan berikutnya…</p>
          ) : (
            <button type="button" onClick={() => void muatLagi()} className="ui-btn ui-btn-sekunder min-h-11">Muat lagi</button>
          )}
        </div>
      )}
      </div>
      {buka ? (
        <Detail
          key={buka.permintaan_id}
          data={buka}
          draf={draf}
          // Jangan menutup pilihan lain bila simpanan lama baru selesai.
          onTutup={() => setBuka((x) => (x?.permintaan_id === buka.permintaan_id ? null : x))}
          onBerubah={() => { setVersi((v) => v + 1); window.dispatchEvent(new Event("antrean-berubah")); }}
        />
      ) : (
        <p className="hidden rounded-xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-600 lg:block">Pilih pengajuan di kiri untuk melihat rinciannya.</p>
      )}
      </div>
    </main>
  );
}

function Detail({ data, draf, onTutup, onBerubah }: { data: Ringkas; draf: Map<string, Draf>; onTutup: () => void; onBerubah: () => void }) {
  const [rinci, setRinci] = useState<Rincian | null>(null);
  const [jumlah, setJumlah] = useState<Record<string, string>>({});
  const [tgl, setTgl] = useState(() => draf.get(data.permintaan_id)?.tgl ?? tglWib(new Date()));
  const [galat, setGalat] = useState("");
  const [versi, setVersi] = useState(0);
  const [sibuk, setSibuk] = useState("");
  const url = `/api/persediaan/serah/${data.permintaan_id}`;

  useEffect(() => {
    let lepas = false;
    ambil<Rincian>(url)
      .then((j) => {
        if (lepas) return;
        setGalat("");
        setRinci(j);
        const isian = draf.get(data.permintaan_id)?.jumlah;
        setJumlah(Object.fromEntries(j.items.map((i) => [i.item_id, isian?.[i.item_id] ?? String(batas(i))])));
      })
      .catch((e: Error) => {
        if (!lepas) setGalat(e.message);
      });
    return () => {
      lepas = true;
    };
  }, [url, versi, draf, data.permintaan_id]);

  const status = rinci?.permintaan.status ?? data.status;
  const antre = status === "DIAJUKAN";
  const items = rinci?.items ?? [];
  const salah = (i: Item) => !/^\d+$/.test(jumlah[i.item_id] ?? "") || Number(jumlah[i.item_id]) > batas(i);
  const hariIni = tglWib(new Date());
  const awal = tglWib(new Date(data.diajukan_at));
  const tglSalah = !tgl || tgl < awal || tgl > hariIni;
  const total = items.reduce((n, i) => n + (Number(jumlah[i.item_id]) || 0), 0);
  const bisaSerah = !!rinci && !tglSalah && total > 0 && !items.some(salah);

  function catat(ubah: Partial<Draf>) {
    const lama = draf.get(data.permintaan_id) ?? { jumlah: {} };
    draf.set(data.permintaan_id, { ...lama, ...ubah, jumlah: { ...lama.jumlah, ...ubah.jumlah } });
  }

  /** siapkan() bertanya dulu; null = tidak jadi. */
  async function kirim(tanda: string, siapkan: () => Promise<RequestInit | null>, sukses: string) {
    const init = await siapkan();
    if (!init) return;
    setSibuk(tanda);
    try {
      await ambil(url, init);
      toast(sukses);
      draf.delete(data.permintaan_id);
      onBerubah();
      onTutup();
    } catch (e) {
      const g = e as GalatApi;
      toast(g.message, { gagal: true });
      // 409 = data berubah: muat ulang rincian dan daftar.
      if (g.status === 409) {
        setRinci(null);
        setVersi((v) => v + 1);
        onBerubah();
      }
    } finally {
      setSibuk("");
    }
  }

  const serah = () =>
    kirim(
      "serah",
      async () => (await konfirmasi({ judul: "Serahkan barang ini?", pesan: `${data.nomor}\n${data.pemohon_nama}\nStok akan berkurang.`, labelYa: "Serahkan" }))
        ? json("POST", { tanggal: tgl, items: items.map((i) => ({ item_id: i.item_id, jumlah: Number(jumlah[i.item_id]) })) })
        : null,
      "Barang diserahkan.",
    );
  const batalAjuan = () =>
    kirim(
      "ajuan",
      async () => {
        const alasan = await tanyaAlasan({ judul: "Batalkan pengajuan ini?", pesan: `${data.nomor}\n${data.pemohon_nama}\nPemohon harus mengajukan lagi.`, labelYa: "Batalkan pengajuan", labelBatal: "Tidak", bahaya: true, isian: { label: "Alasan (wajib, terlihat oleh pemohon)", wajib: true, maks: 200 } });
        return alasan === null ? null : json("PATCH", { aksi: "BATALKAN_PENGAJUAN", alasan });
      },
      "Pengajuan dibatalkan.",
    );
  const batalSerah = () =>
    kirim(
      "batal",
      async () => (await konfirmasi({ judul: "Batalkan serah?", pesan: `${data.nomor}\nStok dikembalikan dan pengajuan masuk antrean lagi.`, labelYa: "Batalkan serah", labelBatal: "Tidak", bahaya: true }))
        ? { method: "DELETE" }
        : null,
      "Penyerahan dibatalkan.",
    );

  return (
    <Wadah
      judul={data.nomor}
      onTutup={() => { if (!sibuk) onTutup(); }}
      aksi={
        <>
          <button type="button" disabled={!!sibuk} onClick={onTutup} className="ui-btn ui-btn-sekunder min-h-11">Tutup</button>
          {rinci && antre && (
            <>
              {/* Tab baru agar jumlah yang sudah diisi tidak hilang. */}
              <a href={`/persediaan/cetak/${data.permintaan_id}?dari=antrean`} target="_blank" rel="noopener" className="ui-btn ui-btn-sekunder min-h-11">Cetak formulir</a>
              <button type="button" disabled={!!sibuk || !bisaSerah} onClick={() => void serah()} className="ui-btn ui-btn-utama min-h-11">{sibuk === "serah" ? <Sibuk>Menyerahkan…</Sibuk> : "Serahkan"}</button>
            </>
          )}
          {rinci && status === "DISERAHKAN" && (
            <a href={`/persediaan/cetak/${data.permintaan_id}?dari=antrean`} target="_blank" rel="noopener" className="ui-btn ui-btn-sekunder min-h-11">Cetak formulir</a>
          )}
        </>
      }
    >
      <div className="space-y-3 text-sm">
        <div className="flex flex-wrap items-center gap-2">
          <Status jenis={STATUS[status][0]}>{STATUS[status][1]}</Status>
          <span className="text-slate-500">Diajukan {tanggalWib(data.diajukan_at)}</span>
        </div>
        <p>{rinci?.permintaan.pemohon_nama ?? data.pemohon_nama}, {rinci?.permintaan.tim_nama ?? data.tim_nama}</p>
        {status === "BATAL" && rinci?.permintaan.dibatalkan_at && (
          <div className="break-words rounded-lg border border-slate-200 bg-slate-50 p-3">
            <p>Dibatalkan {waktuWib(rinci.permintaan.dibatalkan_at)}{rinci.permintaan.dibatalkan_nama && ` oleh ${rinci.permintaan.dibatalkan_nama}`}</p>
            <p>Alasan: {rinci.permintaan.alasan_batal ?? "tidak diisi"}</p>
          </div>
        )}
        {galat ? (
          <KeadaanGagal pesan={galat} onCobaLagi={() => setVersi((v) => v + 1)} />
        ) : !rinci ? (
          <MemuatPanel nama="rincian barang" />
        ) : (
          <>
            {antre && (
              <label className="block">
                <span className="font-medium">Tanggal serah</span>
                <input type="date" value={tgl} min={awal} max={hariIni} disabled={!!sibuk} onChange={(e) => { setTgl(e.target.value); catat({ tgl: e.target.value, jumlah: {} }); }} className="mt-1 block min-h-11 rounded-lg border border-slate-300 px-3 focus-visible:ring-2 focus-visible:ring-blue-600" />
                {tglSalah && <span className="mt-1 block text-xs text-red-700">Pilih tanggal antara tanggal pengajuan dan hari ini.</span>}
              </label>
            )}
            {!antre && rinci.permintaan.tanggal_serah && <p>Diserahkan {tanggalWib(rinci.permintaan.tanggal_serah)}</p>}
            <ul className="divide-y divide-slate-200 rounded-lg border border-slate-200 px-3">
              {items.map((i) => (
                <li key={i.item_id} className="flex items-center justify-between gap-3 py-2">
                  <span className="min-w-0 break-words">
                    {i.nama}
                    <span className="block text-xs text-slate-500">
                      Diminta {angka(i.jumlah_diminta)} {i.satuan}
                      {antre && `, stok ${angka(i.stok)}`}
                    </span>
                    {antre && i.menunggu > i.stok && <span className="block text-xs text-amber-700">⚠ Total menunggu {angka(i.menunggu)}, melebihi stok.</span>}
                    {antre && salah(i) && <span className="block text-xs text-red-700">Isi 0 sampai {angka(batas(i))}.</span>}
                  </span>
                  {antre ? (
                    <input
                      inputMode="numeric"
                      aria-label={`Jumlah diserahkan ${i.nama}`}
                      aria-invalid={salah(i)}
                      value={jumlah[i.item_id] ?? ""}
                      disabled={!!sibuk}
                      onChange={(e) => {
                        const nilai = e.target.value.replace(/\D/g, "").slice(0, 7);
                        setJumlah((j) => ({ ...j, [i.item_id]: nilai }));
                        catat({ jumlah: { [i.item_id]: nilai } });
                      }}
                      className="min-h-11 w-20 shrink-0 rounded-lg border border-slate-300 px-2 text-right focus-visible:ring-2 focus-visible:ring-blue-600"
                    />
                  ) : (
                    i.jumlah_diserahkan !== null && <span className="shrink-0 text-right">Diserahkan {angka(i.jumlah_diserahkan)}</span>
                  )}
                </li>
              ))}
            </ul>
            {antre && total === 0 && <p className="text-xs text-red-700">Semua jumlah 0. Isi minimal satu barang, atau batalkan pengajuan.</p>}
            {antre && items.some((i) => Number(jumlah[i.item_id]) !== i.jumlah_diminta) && (
              <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">Jumlah berbeda dari permintaan. Formulir sudah dicetak? Sesuaikan angkanya, atau cetak ulang setelah diserahkan.</p>
            )}
            {(antre || status === "DISERAHKAN") && (
              <div className="border-t border-slate-200 pt-6">
                <button type="button" disabled={!!sibuk} onClick={() => void (antre ? batalAjuan() : batalSerah())} className="ui-btn ui-btn-bahaya min-h-11">
                  {sibuk === "ajuan" || sibuk === "batal" ? <Sibuk>Membatalkan…</Sibuk> : antre ? "Batalkan pengajuan" : "Batalkan serah"}
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </Wadah>
  );
}
