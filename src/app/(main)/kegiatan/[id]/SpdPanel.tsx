"use client";

import { Status } from "@/components/ui";

import { useCallback, useEffect, useRef, useState } from "react";
import { bolehCetak, tglIndo } from "@/lib/spj";
import { konfirmasi, toast, MemuatPanel, TombolProses } from "@/components/umpan-balik";
import { unduhDrive } from "@/lib/unduh-drive";
import { PERISTIWA_RINGKASAN } from "@/app/(mobile)/usePerluAlih";

/**
 * P6.1d — Nomor SPD oleh Ketua Tim/Operator (Aturan 20c), di tab Tahap 4 (pola SuratTugasPanel).
 * Daftar laporan perjadin NON-DRAFT: pengelola mengisi no_spd / tgl_spd / tgl_kwitansi per orang (PATCH aksi NOMOR_SPD)
 * dan mencetak paket SPJ (POST .../spj). Viewer / non-pengelola hanya-lihat. `bisaUbah` dari induk dikunci DAN dengan hak dari server.
 * UI.3: mode "Sama untuk semua" menerapkan satu nomor & tanggal SPD ke semua laporan (PATCH `seragam: true`).
 * Mengubah nomor setelah dicetak: cetak ulang dokumennya.
 */

interface Laporan {
  perjadin_id: string;
  perjadin_ke: number;
  petugas_nama: string | null;
  no_spd: string | null;
  tgl_spd: string | null;
  tgl_kwitansi: string | null;
  tgl_berangkat: string;
  tgl_kembali: string;
  lama_hari: number;
  kec_tujuan_nama: string;
  desa_tujuan_nama: string;
  status_laporan: string;
}
interface DataPerjadin {
  arsip: boolean;
  peran: { pengelola: boolean; lihat_semua: boolean; bisa_hapus?: boolean };
  items: Laporan[];
}
interface Dok {
  kode_template: string;
  pdf_url: string | null;
  docx_url: string | null;
  generated_at: string | null;
  usang?: boolean;
}
interface DataSpj {
  items: { perjadin_id: string; dokumen: Dok[]; terkunci?: Record<string, string> }[];
}
interface Baris {
  no: string;
  tglSpd: string;
  tglKw: string;
}
interface HasilCetak {
  berhasil: { kode: string; nama: string; pdf_url: string | null; docx_url: string | null }[];
  gagal: { kode: string; nama: string; error: string }[];
  peringatan: string[];
}

const MAKS_PER_PERMINTAAN = 500;
const PAKET = [
  ["LAP_PERJADIN", "PERNYATAAN_KENDARAAN"],
  ["SPD_DEPAN", "SPD_BELAKANG"],
  ["KWITANSI", "DP_RIIL"],
];
const NAMA_DOK: Record<string, string> = {
  LAP_PERJADIN: "Laporan", PERNYATAAN_KENDARAAN: "Pernyataan kendaraan", SPD_DEPAN: "SPD depan",
  SPD_BELAKANG: "SPD belakang", KWITANSI: "Kwitansi", DP_RIIL: "Daftar pengeluaran riil",
};
const NAMA_STATUS: Record<string, string> = { DRAFT: "Draf", DIAJUKAN: "Diajukan", REVISI: "Revisi", DISETUJUI: "Disetujui" };
const GAYA_STATUS: Record<string, string> = {
  DIAJUKAN: "bg-blue-50 text-blue-700",
  REVISI: "bg-amber-50 text-amber-800",
  DISETUJUI: "bg-green-50 text-green-700",
};
const CARD = "rounded-xl border border-gray-200 bg-white p-4 sm:p-5 shadow-sm";
const inp =
  "rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 text-sm text-gray-900 placeholder:text-gray-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20";
const tgl10 = (x: string | null | undefined) => String(x ?? "").slice(0, 10);
const kunci = (s: string) => s.replace(/\s+/g, " ").trim().toLowerCase();
const rapikan = (s: string) => s.replace(/\s+/g, " ").trim();

function lokasi(l: Laporan): string {
  return [l.desa_tujuan_nama ? `Desa ${l.desa_tujuan_nama}` : "", l.kec_tujuan_nama ? `Kec. ${l.kec_tujuan_nama}` : ""].filter(Boolean).join(", ") || "-";
}
function rentang(l: Laporan): string {
  const a = tglIndo(l.tgl_berangkat);
  const b = tglIndo(l.tgl_kembali);
  return a && b && a !== b ? `${a} – ${b}` : a || "-";
}

export default function SpdPanel({ kegiatanId, bisaUbah: bisaUbahInduk = true, versi = 0, onHapus }: { kegiatanId: string; bisaUbah?: boolean; versi?: number; onHapus?: () => void }) {
  const urlPerjadin = `/api/kegiatan/${kegiatanId}/perjadin`;
  const urlSpj = `/api/kegiatan/${kegiatanId}/spj`;
  const [data, setData] = useState<DataPerjadin | null>(null);
  const [dok, setDok] = useState<Record<string, Dok[]>>({});
  const [sembunyi, setSembunyi] = useState(false);
  const [galatMuat, setGalatMuat] = useState<string | null>(null);
  const [edit, setEdit] = useState<Record<string, Baris>>({});
  const [pola, setPola] = useState("");
  const [mulai, setMulai] = useState("1");
  const [tglMassal, setTglMassal] = useState("");
  const [seragam, setSeragam] = useState(false);
  const [noSeragam, setNoSeragam] = useState("");
  const [tglSeragam, setTglSeragam] = useState("");
  const [proses, setProses] = useState(false);
  const [info, setInfo] = useState<string | null>(null);
  const [galat, setGalat] = useState<string | null>(null);
  const [mengunduh, setMengunduh] = useState(false);
  const [cetakId, setCetakId] = useState<string | null>(null);
  const [hapusId, setHapusId] = useState<string | null>(null);
  const [langkah, setLangkah] = useState(0);
  const [hasil, setHasil] = useState<Record<string, HasilCetak | string>>({});
  const [terkunci, setTerkunci] = useState<Record<string, Record<string, string>>>({});
  const [massal, setMassal] = useState<string | null>(null);
  // Baris yang disunting dan belum tersimpan tidak ditimpa data server.
  const disunting = useRef(new Set<string>());

  const muatDok = useCallback(async () => {
    try {
      const res = await fetch(urlSpj, { cache: "no-store" });
      const json = (await res.json().catch(() => null)) as DataSpj | null;
      if (!res.ok || !json?.items) return; // tidak memblokir panel
      const peta: Record<string, Dok[]> = {};
      const kunciDok: Record<string, Record<string, string>> = {};
      for (const i of json.items) {
        peta[i.perjadin_id] = i.dokumen ?? [];
        kunciDok[i.perjadin_id] = i.terkunci ?? {};
      }
      setDok(peta);
      setTerkunci(kunciDok);
    } catch {
      /* abaikan: tautan cetakan terakhir hanya pelengkap */
    }
  }, [urlSpj]);

  const muat = useCallback(async () => {
    try {
      const res = await fetch(`${urlPerjadin}?ringkas=1`, { cache: "no-store" });
      const json = (await res.json().catch(() => null)) as (DataPerjadin & { error?: string }) | null;
      if (res.status === 403 || res.status === 404) return setSembunyi(true); // tanpa akses ke laporan kegiatan ini
      if (!res.ok || !json) return setGalatMuat(json?.error ?? "Gagal memuat panel nomor SPD.");
      setSembunyi(false);
      setGalatMuat(null);
      setData(json);
      const baru: Record<string, Baris> = {};
      for (const i of json.items) {
        if (i.status_laporan === "DRAFT") continue;
        baru[i.perjadin_id] = { no: i.no_spd ?? "", tglSpd: tgl10(i.tgl_spd), tglKw: tgl10(i.tgl_kwitansi) };
      }
      setEdit((lama) => {
        for (const id of disunting.current) if (baru[id] && lama[id]) baru[id] = lama[id];
        return baru;
      });
      void muatDok();
    } catch {
      setGalatMuat("Gagal terhubung ke server.");
    }
  }, [urlPerjadin, muatDok]);

  useEffect(() => {
    void muat();
  }, [muat, versi]);

  if (sembunyi) return null;
  const pesanMuat = galatMuat && (
    <div role="alert" className="mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
      <span>{galatMuat}</span>
      <button type="button" onClick={() => void muat()} className="ui-btn ui-btn-sekunder">Coba lagi</button>
    </div>
  );
  if (!data) return pesanMuat || <MemuatPanel nama="nomor SPD" />;
  if (!data.peran.lihat_semua && !data.peran.pengelola) return null;

  const daftar = data.items
    .filter((i) => i.status_laporan !== "DRAFT")
    .sort((a, b) => (a.petugas_nama ?? "").localeCompare(b.petugas_nama ?? "", "id") || a.perjadin_ke - b.perjadin_ke);
  const bisaUbah = bisaUbahInduk && data.peran.pengelola && !data.arsip;

  if (daftar.length === 0) {
    return (
      <div className={CARD}>
        <h2 className="text-base font-semibold text-gray-900">Nomor SPD</h2>
        <p className="mt-1 text-xs text-gray-600">
          Belum ada laporan perjalanan dinas yang diajukan petugas. Nomor SPD bisa diisi setelah laporan diajukan.
        </p>
      </div>
    );
  }

  const ubah = (l: Laporan) => {
    const b = edit[l.perjadin_id];
    if (!b) return false;
    return rapikan(b.no) !== rapikan(l.no_spd ?? "") || b.tglSpd !== tgl10(l.tgl_spd) || b.tglKw !== tgl10(l.tgl_kwitansi);
  };
  const berubah = daftar.filter(ubah);

  function setBaris(id: string, tambah: Partial<Baris>) {
    disunting.current.add(id);
    setEdit((e) => ({ ...e, [id]: { ...(e[id] ?? { no: "", tglSpd: "", tglKw: "" }), ...tambah } }));
  }

  function isiNomor() {
    if (!/\{n+\}/.test(pola)) return setGalat("Pola nomor harus memuat {n} ({nnn} untuk 001), mis. SPD-{n}/33090/2026.");
    setGalat(null);
    const n = Math.max(0, Math.floor(Number(mulai) || 1));
    setEdit((e) => {
      const baru = { ...e };
      const terpakai = new Set(daftar.map((l) => kunci(baru[l.perjadin_id]?.no ?? "")).filter(Boolean));
      let x = n; // salinan lokal: updater bisa dijalankan dua kali
      const nomorKe = (v: number) => pola.replace(/\{(n+)\}/g, (_, z: string) => String(v).padStart(z.length, "0"));
      for (const l of daftar) {
        const b = baru[l.perjadin_id];
        if (!b || rapikan(b.no) !== "") continue;
        while (terpakai.has(kunci(nomorKe(x)))) x++; // lewati nomor yang sudah dipakai
        disunting.current.add(l.perjadin_id);
        baru[l.perjadin_id] = { ...b, no: nomorKe(x++) };
      }
      return baru;
    });
  }

  function isiTanggal() {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(tglMassal)) return setGalat("Pilih tanggal terlebih dahulu.");
    setGalat(null);
    setEdit((e) => {
      const baru = { ...e };
      for (const l of daftar) {
        const b = baru[l.perjadin_id];
        if (!b) continue;
        disunting.current.add(l.perjadin_id);
        baru[l.perjadin_id] = { ...b, tglSpd: b.tglSpd || tglMassal, tglKw: b.tglKw || tglMassal };
      }
      return baru;
    });
  }

  function terapkanSeragam() {
    const no = rapikan(noSeragam);
    if (!no || !tglSeragam) return setGalat("Isi nomor dan tanggal SPD yang berlaku untuk semua.");
    setGalat(null);
    setInfo(null);
    setEdit((e) => {
      const baru = { ...e };
      for (const l of daftar) {
        const b = baru[l.perjadin_id];
        if (!b) continue;
        disunting.current.add(l.perjadin_id);
        baru[l.perjadin_id] = { ...b, no, tglSpd: tglSeragam };
      }
      return baru;
    });
  }

  async function simpan() {
    if (berubah.length === 0) return;
    // Server memeriksa ulang. Mode pola: nomor yang diubah harus unik. Mode seragam: nomor & tanggal harus sama.
    if (seragam) {
      const nomor = new Set(daftar.map((l) => kunci(edit[l.perjadin_id]?.no ?? "")).filter(Boolean));
      const tanggal = new Set(daftar.map((l) => edit[l.perjadin_id]?.tglSpd ?? "").filter(Boolean));
      if (nomor.size > 1 || tanggal.size > 1) {
        return setGalat('Nomor/tanggal SPD belum sama. Klik "Terapkan ke semua", atau pilih mode berurutan.');
      }
    } else {
      for (const l of berubah) {
        const n = rapikan(edit[l.perjadin_id]?.no ?? "");
        if (!n || kunci(n) === kunci(l.no_spd ?? "")) continue;
        if (daftar.some((x) => x.perjadin_id !== l.perjadin_id && kunci(edit[x.perjadin_id]?.no ?? "") === kunci(n))) {
          return setGalat(`Nomor SPD "${n}" dipakai lebih dari satu laporan. Untuk nomor yang sama, pilih "Sama untuk semua".`);
        }
      }
    }
    setProses(true);
    setGalat(null);
    setInfo(null);
    let tersimpan = 0;
    try {
      for (let a = 0; a < berubah.length; a += MAKS_PER_PERMINTAAN) {
        const bagian = berubah.slice(a, a + MAKS_PER_PERMINTAAN);
        setInfo(`Menyimpan ${Math.min(a + bagian.length, berubah.length)} dari ${berubah.length}…`);
        const res = await fetch(urlPerjadin, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            aksi: "NOMOR_SPD",
            seragam,
            items: bagian.map((l) => {
              const b = edit[l.perjadin_id];
              return { perjadin_id: l.perjadin_id, no_spd: rapikan(b.no), tgl_spd: b.tglSpd, tgl_kwitansi: b.tglKw };
            }),
          }),
        });
        const json = (await res.json().catch(() => null)) as { ok?: boolean; error?: string; diubah?: number } | null;
        if (!res.ok || !json?.ok) {
          setGalat(json?.error ?? "Gagal menyimpan nomor SPD.");
          setInfo(null);
          setProses(false);
          if (tersimpan > 0) await muat();
          return;
        }
        tersimpan += json.diubah ?? bagian.length;
        for (const l of bagian) disunting.current.delete(l.perjadin_id);
      }
      toast(`Nomor SPD ${tersimpan} laporan tersimpan`);
      setInfo(`Bila dokumen sudah pernah dicetak, cetak ulang agar nomornya ikut berubah.`);
      await muat();
    } catch {
      setGalat("Gagal terhubung ke server.");
      setInfo(null);
    }
    setProses(false);
  }

  // D1: Admin / Ketua Tim kegiatan menghapus laporan yang perjalanannya batal.
  async function hapus(l: Laporan) {
    if (berubah.length > 0) return toast("Simpan dulu perubahan nomor SPD.", { gagal: true });
    const nomor = l.no_spd ? ` Nomor SPD ${l.no_spd} ikut dilepas.` : "";
    const ya = await konfirmasi({
      judul: `Hapus laporan ${l.petugas_nama ?? ""} (perjalanan ke-${l.perjadin_ke})?`,
      pesan: `Tanggal ${rentang(l)}. Isi laporan, foto, dan dokumen SPJ-nya ikut terhapus dan tidak bisa dikembalikan dari aplikasi.${nomor} Bila sudah masuk rekap translok, buat ulang rekapnya.`,
      labelYa: "Hapus laporan",
      bahaya: true,
    });
    if (!ya) return;
    setHapusId(l.perjadin_id);
    setGalat(null);
    try {
      const res = await fetch(`${urlPerjadin}?perjadin_id=${l.perjadin_id}`, { method: "DELETE" });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; error?: string; driveDihapus?: boolean } | null;
      if (!res.ok || !json?.ok) {
        toast(json?.error ?? "Gagal menghapus laporan.", { gagal: true });
        await muat();
      } else {
        toast(json.driveDihapus === false ? "Laporan dihapus, tetapi sebagian file Drive gagal dibuang." : "Laporan dihapus");
        window.dispatchEvent(new Event(PERISTIWA_RINGKASAN));
        if (onHapus) onHapus();
        else await muat();
      }
    } catch {
      toast("Gagal menghapus. Periksa koneksi.", { gagal: true });
    }
    setHapusId(null);
  }

  // P6.5b: satu POST per pasangan `templates` agar tidak terpotong batas 60 detik.
  // Kode yang tidak terkunci menurut GET spj (nomor, surat tugas, PPK, template).
  const siapCetak = (id: string) => PAKET.map((p) => p.filter((k) => !terkunci[id]?.[k])).filter((p) => p.length > 0);

  async function cetak(l: Laporan) {
    const id = l.perjadin_id;
    setCetakId(id);
    setGalat(null);
    setHasil((h) => {
      const baru = { ...h };
      delete baru[id];
      return baru;
    });
    const total: HasilCetak = { berhasil: [], gagal: [], peringatan: [] };
    const paket = siapCetak(id);
    for (let i = 0; i < paket.length; i++) {
      setLangkah(i + 1);
      let pesan: string | null = null;
      try {
        const res = await fetch(urlSpj, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ perjadin_id: id, templates: paket[i] }),
        });
        const json = (await res.json().catch(() => null)) as (Partial<HasilCetak> & { ok?: boolean; error?: string }) | null;
        // ok:false tanpa `error` = semua dokumen paket ini gagal; alasannya ada di `gagal`.
        if (!res.ok || !json || json.error || (!json.ok && !json.gagal?.length)) pesan = json?.error ?? `Gagal mencetak ${paket[i].join(", ")}.`;
        else {
          total.berhasil.push(...(json.berhasil ?? []));
          total.gagal.push(...(json.gagal ?? []));
          total.peringatan.push(...(json.peringatan ?? []));
        }
      } catch {
        pesan = `Gagal terhubung ke server saat mencetak ${paket[i].join(", ")}.`;
      }
      if (pesan) total.peringatan.push(pesan);
      const salin = { berhasil: [...total.berhasil], gagal: [...total.gagal], peringatan: Array.from(new Set(total.peringatan)) };
      setHasil((h) => ({ ...h, [id]: salin }));
    }
    await muatDok();
    setCetakId(null);
  }

  // Dokumen terkini saja: bukan usang dan bukan milik laporan yang sedang direvisi.
  const terkini = (l: Laporan) => (bolehCetak(l.status_laporan) ? (dok[l.perjadin_id] ?? []).filter((d) => !d.usang) : []);
  const adaDilewati = daftar.some((l) => (dok[l.perjadin_id] ?? []).length > terkini(l).length);
  const perluCetak = daftar.filter((l) => {
    if (!bolehCetak(l.status_laporan) || ubah(l)) return false;
    const ada = dok[l.perjadin_id] ?? [];
    return siapCetak(l.perjadin_id).flat().some((k) => !ada.some((d) => d.kode_template === k && !d.usang));
  });

  async function cetakSemua() {
    if (!(await konfirmasi({ judul: `Cetak SPJ ${perluCetak.length} laporan?`, pesan: "Diproses satu per satu; jangan tutup halaman ini sampai selesai.", labelYa: "Cetak" }))) return;
    for (const [i, l] of perluCetak.entries()) {
      setMassal(`${i + 1}/${perluCetak.length}`);
      await cetak(l);
    }
    setMassal(null);
    toast("Cetak massal selesai. Periksa pesan di tiap baris.");
  }

  return (
    <div className={CARD}>
      {pesanMuat}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-gray-900">Nomor SPD</h2>
        {!bisaUbah && (
          <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
            Hanya-lihat
          </span>
        )}
      </div>
      <p className="mt-1 text-xs leading-relaxed text-gray-500">
        {bisaUbah
          ? `Isi nomor SPD, tanggal SPD, dan tanggal kwitansi untuk laporan yang sudah diajukan petugas. ${seragam ? "Satu nomor dan tanggal SPD dipakai semua laporan." : "Nomor SPD harus unik dalam kegiatan ini."}`
          : "Daftar nomor SPD laporan perjalanan dinas."}
      </p>

      {bisaUbah && (
        <details className="mt-3 rounded-lg border border-gray-200 bg-gray-50 px-3">
          <summary className="min-h-11 cursor-pointer py-3 text-sm font-medium text-gray-800">Isi otomatis</summary>
        <div className="flex flex-wrap items-end gap-3 pb-3">
          <fieldset className="flex w-full flex-wrap gap-4 text-sm text-gray-800">
            <legend className="sr-only">Cara penomoran SPD</legend>
            {([[false, "Berurutan (pola {n})"], [true, "Sama untuk semua"]] as const).map(([nilai, label]) => (
              <label key={label} className="flex items-center gap-1.5">
                <input
                  type="radio"
                  name={`mode-spd-${kegiatanId}`}
                  checked={seragam === nilai}
                  disabled={proses}
                  onChange={() => {
                    setSeragam(nilai);
                    setGalat(null);
                  }}
                />
                {label}
              </label>
            ))}
          </fieldset>
          {seragam ? (
            <>
              <label className="text-xs font-medium text-gray-700">
                Nomor SPD
                <input className={`${inp} mt-1 block w-full sm:w-64 font-normal`} maxLength={100} value={noSeragam} onChange={(e) => setNoSeragam(e.target.value)} />
              </label>
              <label className="text-xs font-medium text-gray-700">
                Tanggal SPD
                <input type="date" className={`${inp} mt-1 block font-normal`} value={tglSeragam} onChange={(e) => setTglSeragam(e.target.value)} />
              </label>
              <button
                type="button"
                onClick={terapkanSeragam}
                disabled={proses}
                className="rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
              >
                Terapkan ke semua
              </button>
            </>
          ) : (
            <>
            <label className="text-xs font-medium text-gray-700">
              Pola nomor
              <input className={`${inp} mt-1 block w-full sm:w-64 font-normal`} placeholder="SPD-{n}/33090/2026" value={pola} onChange={(e) => setPola(e.target.value)} />
            </label>
            <label className="text-xs font-medium text-gray-700">
              Mulai dari
              <input type="number" min={0} className={`${inp} mt-1 block w-20 font-normal`} value={mulai} onChange={(e) => setMulai(e.target.value)} />
            </label>
            <button
              type="button"
              onClick={isiNomor}
              disabled={proses}
              className="rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
            >
              Isi nomor yang kosong
            </button>
            </>
          )}
          <label className="text-xs font-medium text-gray-700">
            {seragam ? "Tanggal kwitansi" : "Tanggal (SPD & kwitansi)"}
            <input type="date" className={`${inp} mt-1 block font-normal`} value={tglMassal} onChange={(e) => setTglMassal(e.target.value)} />
          </label>
          <button
            type="button"
            onClick={isiTanggal}
            disabled={proses}
            className="rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
          >
            Isi tanggal yang kosong
          </button>
        </div>
        </details>
      )}

      {(["pdf_url", "docx_url"] as const).some((j) => daftar.some((l) => terkini(l).some((d) => d[j]))) && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="text-xs text-gray-600">Unduh semua SPJ yang sudah dicetak:</span>
          {(["pdf_url", "docx_url"] as const).map((j) => (
            <button
              key={j}
              type="button"
              disabled={mengunduh}
              className="ui-btn ui-btn-sekunder"
              onClick={() => {
                const tautan = daftar.flatMap((l) => terkini(l).map((d) => d[j])).filter(Boolean);
                setMengunduh(true);
                toast(`Memulai unduhan ${tautan.length} berkas. Izinkan bila browser meminta.`);
                void unduhDrive(tautan).finally(() => setMengunduh(false));
              }}
            >
              {j === "pdf_url" ? "PDF" : "DOCX"}
            </button>
          ))}
        </div>
      )}
      {adaDilewati && <p className="mt-1.5 text-xs text-amber-700">Dokumen usang atau milik laporan berstatus Revisi tidak ikut diunduh.</p>}
      {bisaUbah && perluCetak.length > 0 && (
        <button type="button" onClick={() => void cetakSemua()} disabled={proses || cetakId !== null || massal !== null} className="ui-btn ui-btn-utama mt-3">
          {massal ? `Mencetak ${massal}…` : `Cetak semua yang belum/usang (${perluCetak.length})`}
        </button>
      )}
      <div className="mt-3 overflow-x-auto rounded-lg border border-gray-200">
        <table className="ui-daftar w-full text-left text-sm sm:min-w-[680px]">
          <thead className="bg-gray-50 text-xs uppercase tracking-wide text-gray-500">
            <tr>
              <th className="px-3 py-2.5 font-semibold">Pelaksana</th>
              <th className="px-3 py-2.5 font-semibold">Perjalanan</th>
              <th className="px-3 py-2.5 font-semibold">No. SPD</th>
              <th className="px-3 py-2.5 font-semibold">Tgl SPD</th>
              <th className="px-3 py-2.5 font-semibold">Tgl Kwitansi</th>
              {bisaUbah && <th className="px-3 py-2.5 font-semibold">Cetak SPJ</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100 bg-white">
            {daftar.map((l) => {
              const b = edit[l.perjadin_id] ?? { no: "", tglSpd: "", tglKw: "" };
              const kotor = ubah(l);
              const h = hasil[l.perjadin_id];
              const terakhir = dok[l.perjadin_id] ?? [];
              const dapatCetak = bolehCetak(l.status_laporan);
              return (
                <tr key={l.perjadin_id} className="align-top hover:bg-gray-50/50">
                  <td className="px-3 py-2.5">
                    <div className="font-medium text-gray-900">{l.petugas_nama ?? "-"}</div>
                    <div className="mt-0.5 text-xs text-gray-500">
                      Perjalanan ke-{l.perjadin_ke}{" "}
                      <span className={`ml-1 rounded px-1.5 py-0.5 text-[11px] font-medium ${GAYA_STATUS[l.status_laporan] ?? "bg-gray-100 text-gray-600"}`}>
                        {NAMA_STATUS[l.status_laporan] ?? l.status_laporan}
                      </span>
                    </div>
                    {bisaUbah && data.peran.bisa_hapus && (
                      <button
                        type="button"
                        onClick={() => void hapus(l)}
                        disabled={proses || cetakId !== null || hapusId !== null}
                        className="mt-1.5 min-h-8 text-xs font-medium text-red-700 hover:underline disabled:opacity-50"
                      >
                        {hapusId === l.perjadin_id ? "Menghapus…" : "Hapus laporan"}
                      </button>
                    )}
                  </td>
                  <td data-label="Perjalanan" className="px-3 py-2.5 text-xs text-gray-700">
                    <div>{rentang(l)} ({l.lama_hari} hari)</div>
                    <div className="mt-0.5 text-gray-500">{lokasi(l)}</div>
                  </td>
                  {bisaUbah ? (
                    <>
                      <td className="px-3 py-2.5">
                        <input
                          className={`${inp} w-52`}
                          value={b.no}
                          maxLength={100}
                          onChange={(e) => setBaris(l.perjadin_id, { no: e.target.value })}
                          aria-label={`Nomor SPD ${l.petugas_nama ?? ""}`}
                        />
                      </td>
                      <td className="px-3 py-2.5">
                        <input
                          type="date"
                          className={inp}
                          value={b.tglSpd}
                          onChange={(e) => setBaris(l.perjadin_id, { tglSpd: e.target.value })}
                          aria-label={`Tanggal SPD ${l.petugas_nama ?? ""}`}
                        />
                      </td>
                      <td className="px-3 py-2.5">
                        <input
                          type="date"
                          className={inp}
                          value={b.tglKw}
                          onChange={(e) => setBaris(l.perjadin_id, { tglKw: e.target.value })}
                          aria-label={`Tanggal kwitansi ${l.petugas_nama ?? ""}`}
                        />
                      </td>
                    </>
                  ) : (
                    <>
                      <td data-label="No. SPD" className="px-3 py-2.5 text-gray-800">{l.no_spd || <span className="text-gray-400">belum diisi</span>}</td>
                      <td data-label="Tgl SPD" className="px-3 py-2.5 text-gray-700">{tglIndo(l.tgl_spd) || <span className="text-gray-400">-</span>}</td>
                      <td data-label="Tgl kwitansi" className="px-3 py-2.5 text-gray-700">{tglIndo(l.tgl_kwitansi) || <span className="text-gray-400">-</span>}</td>
                    </>
                  )}
                  {bisaUbah && (
                    <td className="px-3 py-2.5 text-xs">
                      <button
                        type="button"
                        onClick={() => void cetak(l)}
                        disabled={!dapatCetak || kotor || proses || cetakId !== null || massal !== null || siapCetak(l.perjadin_id).length === 0}
                        title={!dapatCetak ? "Laporan berstatus Revisi belum bisa dicetak." : kotor ? "Simpan perubahan nomor dulu." : undefined}
                        className="ui-btn ui-btn-sekunder"
                      >
                        {cetakId === l.perjadin_id ? `Mencetak ${langkah}/${siapCetak(l.perjadin_id).length}…` : terakhir.length ? "Cetak ulang" : "Cetak"}
                      </button>
                      {(!dapatCetak || kotor) && <p className="mt-1 text-amber-700">{!dapatCetak ? "Laporan berstatus Revisi belum bisa dicetak." : "Simpan perubahan nomor dulu."}</p>}
                      {dapatCetak && Object.keys(terkunci[l.perjadin_id] ?? {}).length > 0 && (
                        <details className="mt-1.5 max-w-[16rem]">
                          <summary className="cursor-pointer">
                            <Status jenis="belum">{siapCetak(l.perjadin_id).length ? "Sebagian belum bisa" : "Belum bisa dicetak"}</Status>
                            <span className="mt-1 block text-blue-700">Lihat yang kurang</span>
                          </summary>
                          <ul className="mt-1 list-disc space-y-1 pl-4 text-slate-700">
                            {Array.from(new Set(Object.values(terkunci[l.perjadin_id]))).map((a) => (
                              <li key={a}>{a}</li>
                            ))}
                          </ul>
                        </details>
                      )}
                      {typeof h === "string" && <p className="mt-1.5 max-w-[16rem] text-red-700">{h}</p>}
                      {h && typeof h !== "string" && (
                        <div className="mt-1.5 max-w-[16rem] space-y-0.5">
                          {h.berhasil.map((x) => (
                            <p key={x.kode} className="text-green-700">
                              {x.nama}:{" "}
                              {x.pdf_url && (
                                <a href={x.pdf_url} target="_blank" rel="noreferrer" className="ui-btn ui-btn-sekunder">
                                  PDF
                                </a>
                              )}{" "}
                              {x.docx_url && (
                                <a href={x.docx_url} target="_blank" rel="noreferrer" className="ui-btn ui-btn-sekunder">
                                  DOCX
                                </a>
                              )}
                            </p>
                          ))}
                          {h.gagal.map((x) => (
                            <p key={x.kode} className="text-red-700">
                              {x.nama}: {x.error}
                            </p>
                          ))}
                          {h.peringatan.map((p, i) => (
                            <p key={i} className="text-amber-700">
                              {p}
                            </p>
                          ))}
                        </div>
                      )}
                      {!h && terakhir.length > 0 && (
                        <p className="mt-1.5 text-gray-500">
                          Terakhir:{" "}
                          {terakhir.map((d) => (
                            <span key={d.kode_template} className="mr-1.5">
                              {d.pdf_url ? (
                                <a href={d.pdf_url} target="_blank" rel="noreferrer" className="font-medium text-blue-700 hover:underline">
                                  {NAMA_DOK[d.kode_template] ?? d.kode_template}
                                </a>
                              ) : (
                                NAMA_DOK[d.kode_template] ?? d.kode_template
                              )}
                              {(d.usang || !dapatCetak) && <span className="ml-1 rounded bg-amber-100 px-1 text-[11px] text-amber-800">usang</span>}
                            </span>
                          ))}
                        </p>
                      )}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {bisaUbah && (
        <div className={`mt-4 flex flex-wrap items-center gap-3 ${berubah.length ? "sticky bottom-20 z-10 rounded-lg border border-blue-200 bg-white p-2 shadow-lg lg:bottom-2" : ""}`}>
          <TombolProses type="button" sibuk={proses} teksSibuk="Menyimpan…" onClick={() => void simpan()} disabled={berubah.length === 0}>
            {berubah.length ? `Simpan ${berubah.length} perubahan` : "Simpan"}
          </TombolProses>
          {info && <span className="text-xs text-green-700">{info}</span>}
        </div>
      )}
      {galat && <p className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{galat}</p>}
    </div>
  );
}