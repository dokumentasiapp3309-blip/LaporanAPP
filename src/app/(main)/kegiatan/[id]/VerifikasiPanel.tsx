"use client";

import { Status, type JenisStatus } from "@/components/ui";

/** P6.5b — Verifikasi laporan perjadin satu kegiatan (tab Tahap 4 & /pengawas/laporan). Tombol mengikuti `aksi_verifikasi[]` dari server. */
import FotoThumb from "@/app/(main)/kegiatan/[id]/FotoThumb";
import { useCallback, useEffect, useState } from "react";
import type { ItemLaporan } from "@/app/(mobile)/petugas/laporan/[id]/LaporanWizard";
import { klikBaris } from "@/components/MenuAksi";
import { konfirmasi, toast, MemuatPanel } from "@/components/umpan-balik";
import { formatTanggalKegiatan } from "@/lib/format-tanggal";
import {
  MAKS_CATATAN_VERIFIKASI,
  MIN_CATATAN_REVISI,
  NAMA_STATUS_LAPORAN,
  type AksiVerifikasi,
  type RekapPerjalanan,
  type StatusLaporan,
} from "@/lib/perjadin";

type Item = ItemLaporan & { aksi_verifikasi?: AksiVerifikasi[] };

/** 13.4: rekap per perjalanan (hanya dikirim server ke pemantau). */
interface BarisRekap extends RekapPerjalanan {
  tugas_id: string;
  petugas_nama: string;
  bisa_batal: boolean;
}
type Rekap = Pick<RekapPerjalanan, "jatah" | "kirim" | "tidak" | "belum"> & { petugas: BarisRekap[] };

const JENIS_STATUS: Record<string, JenisStatus> = { DIAJUKAN: "menunggu", DISETUJUI: "selesai", REVISI: "revisi" };
const KOLOM = "grid grid-cols-[minmax(0,1.2fr)_minmax(0,1.8fr)_150px_180px_minmax(180px,auto)] items-center gap-x-4 gap-y-2";
const tombol = "ui-btn min-h-11 sm:min-h-9";

export default function VerifikasiPanel({
  kegiatanId,
  judul = "Verifikasi laporan",
  sertakanMilikSaya = false,
  onUbah,
  lebar = false,
  lipatSelesai = false,
}: {
  kegiatanId: string;
  judul?: string;
  sertakanMilikSaya?: boolean;
  onUbah?: () => void;
  /** UI.7: baris bergaya tabel (halaman Pengawas di desktop). Tab Tahap 4 tidak memakainya. */
  lebar?: boolean;
  /** Halaman Pengawas: semua yang belum disetujui tampil, yang disetujui dilipat. */
  lipatSelesai?: boolean;
}) {
  const url = `/api/kegiatan/${kegiatanId}/perjadin`;
  const [items, setItems] = useState<Item[] | null>(null);
  const [sembunyi, setSembunyi] = useState(false);
  const [rekap, setRekap] = useState<Rekap | null>(null);
  const [galat, setGalat] = useState("");
  const [semua, setSemua] = useState(false);
  const [galatMuat, setGalatMuat] = useState("");
  const [saring, setSaring] = useState<"" | "kirim" | "tidak" | "belum">("");
  const [buka, setBuka] = useState<string | null>(null);
  const [revisi, setRevisi] = useState<{ id: string; catatan: string } | null>(null);
  const [sibuk, setSibuk] = useState<string | null>(null);

  const muat = useCallback(async () => {
    try {
      const r = await fetch(url, { cache: "no-store" });
      if (r.status === 403 || r.status === 404) return setSembunyi(true);
      const j = await r.json().catch(() => null);
      if (!r.ok || !j?.items) return setGalatMuat(j?.error ?? "Gagal memuat laporan.");
      setGalatMuat("");
      setItems(j.items as Item[]);
      setRekap((j.rekap ?? null) as Rekap | null);
    } catch {
      setGalatMuat("Gagal terhubung ke server.");
    }
  }, [url]);

  useEffect(() => {
    void muat();
  }, [muat]);

  // PN.1: satu permintaan per laporan, sehingga validasi server sama dengan "Setujui" satuan.
  async function setujuiSemua(daftarSetuju: Item[]) {
    if (!(await konfirmasi({ judul: `Setujui ${daftarSetuju.length} laporan yang menunggu?`, labelYa: "Setujui semua" }))) return;
    setGalat("");
    let gagal = 0;
    const beres: string[] = [];
    let pesan = "";
    for (const [n, it] of daftarSetuju.entries()) {
      setSibuk(`semua ${n + 1}/${daftarSetuju.length}`);
      try {
        const r = await fetch(url, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ aksi: "SETUJUI", perjadin_id: it.perjadin_id }),
        });
        if (r.ok) beres.push(`${it.petugas_nama ?? "-"} (ke-${it.perjadin_ke})`);
        else {
          gagal++;
          pesan = (await r.json().catch(() => null))?.error ?? "Gagal menyimpan.";
        }
      } catch {
        gagal++;
        pesan = "Gagal terhubung ke server.";
      }
    }
    await muat();
    onUbah?.();
    if (beres.length) toast(`${beres.length} laporan disetujui`, { daftar: beres });
    if (gagal) setGalat(`${gagal} dari ${daftarSetuju.length} laporan gagal disetujui. ${pesan}`);
    setSibuk(null);
  }

  async function kirim(it: Item, aksi: AksiVerifikasi, catatan?: string) {
    if (aksi === "SETUJUI" && !(await konfirmasi({ judul: `Setujui laporan ke-${it.perjadin_ke} ${it.petugas_nama ?? ""}?`, labelYa: "Setujui" }))) return;
    setSibuk(it.perjadin_id);
    setGalat("");
    try {
      const r = await fetch(url, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ aksi, perjadin_id: it.perjadin_id, catatan_verifikasi: catatan }),
      });
      const j = await r.json().catch(() => null);
      if (!r.ok) setGalat(j?.error ?? "Gagal menyimpan verifikasi.");
      else {
        setRevisi(null);
        toast(`${aksi === "SETUJUI" ? "Disetujui" : "Dikembalikan untuk revisi"}: ${it.petugas_nama ?? "-"} (ke-${it.perjadin_ke})`);
        onUbah?.();
      }
      await muat();
    } catch {
      setGalat("Gagal terhubung ke server.");
    }
    setSibuk(null);
  }

  async function batalTutup(s: BarisRekap) {
    if (!(await konfirmasi({ judul: `Batalkan "tidak terealisasi" untuk ${s.petugas_nama}?`, pesan: `Petugas bisa membuat ${s.tidak} laporan lagi.`, labelYa: "Batalkan tanda" }))) return;
    setSibuk(s.tugas_id);
    setGalat("");
    try {
      const r = await fetch(url, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ aksi: "BATAL_TUTUP", tugas_id: s.tugas_id }) });
      if (!r.ok) setGalat((await r.json().catch(() => null))?.error ?? "Gagal membatalkan.");
      else {
        toast(`Tanda dibatalkan: ${s.petugas_nama}`);
        onUbah?.();
      }
      await muat();
    } catch {
      setGalat("Gagal terhubung ke server.");
    }
    setSibuk(null);
  }

  if (sembunyi) return null;
  const dasar = (items ?? []).filter((i) => i.status_laporan !== "DRAFT" && (sertakanMilikSaya || !i.milik_saya));
  const menunggu = dasar.filter((i) => i.status_laporan === "DIAJUKAN");
  const disetujui = dasar.filter((i) => i.status_laporan === "DISETUJUI").length;
  const daftar = semua ? dasar : lipatSelesai ? dasar.filter((i) => i.status_laporan !== "DISETUJUI") : menunggu;
  const bisaDisetujui = menunggu.filter((i) => i.aksi_verifikasi?.includes("SETUJUI"));

  return (
    <div className="space-y-4">
    <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-slate-900">{judul}</h2>
          {items && <p className="text-xs text-slate-500">{menunggu.length} menunggu persetujuan dari {dasar.length} laporan</p>}
        </div>
        <button type="button" onClick={() => setSemua(!semua)} className="min-h-11 shrink-0 text-xs font-medium text-blue-700 sm:min-h-8">
          {lipatSelesai ? (semua ? "Sembunyikan yang disetujui" : `Disetujui (${disetujui})`) : semua ? "Yang menunggu saja" : "Tampilkan semua"}
        </button>
      </div>
      {bisaDisetujui.length > 0 && (
        <button type="button" disabled={sibuk !== null} onClick={() => void setujuiSemua(bisaDisetujui)} className={`${tombol} ui-btn-utama mt-2`}>
          {sibuk?.startsWith("semua") ? `Menyetujui ${sibuk.slice(6)}…` : `Setujui semua (${bisaDisetujui.length})`}
        </button>
      )}
      {galat && <p role="alert" className="mt-2 rounded-lg bg-red-50 p-2 text-xs text-red-700">{galat}</p>}
      {galatMuat && (
        <div role="alert" className="mt-2 flex flex-wrap items-center gap-2 rounded-lg bg-red-50 p-2 text-xs text-red-700">
          <span>{galatMuat}</span>
          <button type="button" onClick={() => void muat()} className="ui-btn ui-btn-sekunder">Coba lagi</button>
        </div>
      )}
      {!items && !galatMuat && <MemuatPanel nama="laporan" />}
      {items && daftar.length === 0 && (
        <p className="mt-2 text-sm text-slate-500">{semua || !dasar.length ? "Belum ada laporan yang diajukan." : lipatSelesai ? "Semua laporan yang diajukan sudah disetujui." : "Tidak ada laporan yang menunggu."}</p>
      )}

      {lebar && daftar.length > 0 && (
        <div className={`mt-3 ${KOLOM} rounded-t-lg bg-slate-50 px-3 py-2 text-xs font-semibold uppercase tracking-wide text-slate-500`}>
          <span>Petugas</span>
          <span>Perjalanan</span>
          <span>Status</span>
          <span>Isi laporan</span>
          <span className="text-right">Aksi</span>
        </div>
      )}
      <ul className="divide-y divide-slate-100">
        {daftar.map((it) => {
          const aksi = it.aksi_verifikasi ?? [];
          const kerja = sibuk === it.perjadin_id;
          const isiRevisi = revisi?.id === it.perjadin_id ? revisi.catatan : null;
          return (
            <li key={it.perjadin_id} {...klikBaris(() => setBuka(buka === it.perjadin_id ? null : it.perjadin_id))} className={`cursor-pointer text-sm text-slate-700 hover:shadow-[inset_4px_0_0_var(--color-blue-600)] ${lebar ? `${KOLOM} px-3 py-3 hover:bg-slate-50/60` : "my-2 space-y-2 rounded-lg border border-slate-200 p-3"}`}>
              <div className={lebar ? "contents" : "flex items-start justify-between gap-2"}>
                <p className="font-medium text-slate-900">{it.petugas_nama ?? "-"} · ke-{it.perjadin_ke}</p>
                <span className={`shrink-0 ${lebar ? "order-3 justify-self-start" : ""}`}>
                  <Status jenis={JENIS_STATUS[it.status_laporan] ?? "belum"}>{NAMA_STATUS_LAPORAN[it.status_laporan as StatusLaporan] ?? it.status_laporan}</Status>
                </span>
              </div>
              <p className={lebar ? "order-2" : undefined}>
                {formatTanggalKegiatan(it.tgl_berangkat, it.tgl_kembali)} · {it.lama_hari} hari ·{" "}
                {it.desa_tujuan_nama ? `Desa ${it.desa_tujuan_nama}, ` : ""}Kec. {it.kec_tujuan_nama ?? "-"}
              </p>
              {it.catatan_verifikasi && <p className={`rounded bg-amber-50 p-2 text-xs text-amber-800 ${lebar ? "order-6 col-span-full" : ""}`}>Catatan: {it.catatan_verifikasi}</p>}
              <button type="button" onClick={() => setBuka(buka === it.perjadin_id ? null : it.perjadin_id)} className={`text-xs font-medium text-blue-700 ${lebar ? "order-4 justify-self-start" : ""} inline-flex min-h-11 items-center sm:min-h-8`}>
                {buka === it.perjadin_id ? "Tutup detail" : `Lihat detail (${it.kegiatan.length} butir, ${it.foto.length} foto)`}
              </button>
              {buka === it.perjadin_id && (
                <div data-menu className={`space-y-2 ${lebar ? "order-7 col-span-full rounded-lg bg-slate-50 p-3" : ""}`}>
                  <p className="whitespace-pre-line">Dikunjungi: {it.nama_dikunjungi}</p>
                  <ol className="list-decimal pl-5">
                    {it.kegiatan.map((b) => (
                      <li key={b.urutan}>{b.jam_mulai.slice(0, 5)}–{b.jam_selesai.slice(0, 5)} {b.uraian}</li>
                    ))}
                  </ol>
                  <div className={`grid gap-2 ${lebar ? "grid-cols-6" : "max-w-md grid-cols-3"}`}>
                    {it.foto.map((f) => (
                      <div key={f.foto_id} className="overflow-hidden rounded">
                        <FotoThumb thumbUrl={f.thumb_url} fileUrl={f.drive_url} alt={`Foto ${f.urutan}`} label={`Foto ${f.urutan}`} />
                      </div>
                    ))}
                  </div>
                </div>
              )}
              {isiRevisi !== null ? (
                <div data-menu className={`space-y-2 ${lebar ? "order-8 col-span-full ml-auto w-full max-w-xl" : ""}`}>
                  <label className="block text-xs font-medium">
                    Apa yang harus diperbaiki?
                    <textarea
                      rows={3}
                      autoFocus
                      maxLength={MAKS_CATATAN_VERIFIKASI}
                      value={isiRevisi}
                      onChange={(e) => setRevisi({ id: it.perjadin_id, catatan: e.target.value })}
                      className="mt-1 block w-full rounded-lg border border-slate-300 p-2 text-sm font-normal"
                    />
                  </label>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={sibuk !== null || isiRevisi.replace(/\s+/g, " ").trim().length < MIN_CATATAN_REVISI}
                      onClick={() => void kirim(it, "REVISI", isiRevisi)}
                      className={`${tombol} ui-btn-utama`}
                    >
                      {kerja ? "Mengirim…" : "Kirim revisi"}
                    </button>
                    <button type="button" disabled={kerja} onClick={() => setRevisi(null)} className={`${tombol} ui-btn-sekunder`}>Batal</button>
                  </div>
                </div>
              ) : (
                aksi.length > 0 && (
                  <div className={`flex gap-2 ${lebar ? "order-5 flex-wrap justify-end" : ""}`}>
                    {aksi.includes("SETUJUI") && (
                      <button type="button" disabled={sibuk !== null} onClick={() => void kirim(it, "SETUJUI")} className={`${tombol} ui-btn-sekunder`}>
                        {kerja ? "Menyimpan…" : "✓ Setujui"}
                      </button>
                    )}
                    {aksi.includes("REVISI") && (
                      <button type="button" disabled={sibuk !== null} onClick={() => setRevisi({ id: it.perjadin_id, catatan: "" })} className={`${tombol} ui-btn-sekunder`}>
                        {it.status_laporan === "DISETUJUI" ? "Kembalikan untuk revisi" : "Revisi"}
                      </button>
                    )}
                  </div>
                )
              )}
            </li>
          );
        })}
      </ul>
    </section>
      {rekap && rekap.petugas.length > 0 && (
        <details className="rounded-xl border border-slate-200 bg-white px-4 py-1 shadow-sm">
          <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold text-slate-900">Rekap perjalanan: {rekap.kirim} terkirim, {rekap.belum} belum lapor</summary>
          <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {(
              [
                ["Total alokasi", rekap.jatah, "bg-slate-50 text-slate-800", ""],
                ["Sudah kirim", rekap.kirim, "bg-green-50 text-green-800", "kirim"],
                ["Tidak diambil", rekap.tidak, "bg-slate-100 text-slate-700", "tidak"],
                ["Belum lapor", rekap.belum, "bg-amber-50 text-amber-800", "belum"],
              ] as const
            ).map(([label, n, warna, kunci]) => (
              <button
                key={label}
                type="button"
                aria-pressed={saring === kunci}
                onClick={() => setSaring(saring === kunci ? "" : kunci)}
                className={`rounded-lg p-3 text-left hover:ring-2 hover:ring-blue-400 ${warna} ${saring === kunci && kunci ? "ring-2 ring-blue-600" : ""}`}
              >
                <span className="block text-xs">{label}</span>
                <span className="block text-2xl font-semibold tabular-nums">{n}</span>
              </button>
            ))}
          </div>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-slate-200 text-xs text-slate-500">
                <tr>
                  <th className="py-2 pr-2 text-left font-medium">Petugas</th>
                  <th className="px-2 py-2 text-right font-medium">Kuota</th>
                  <th className="px-2 py-2 text-right font-medium">Sudah kirim</th>
                  <th className="px-2 py-2 text-right font-medium">Tidak diambil</th>
                  <th className="px-2 py-2 text-right font-medium">Belum lapor</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                {rekap.petugas.filter((p) => !saring || p[saring] > 0).map((p) => (
                  <tr key={p.tugas_id} className="align-top">
                    <td className="py-2 pr-2">
                      <span className="font-medium text-slate-900">{p.petugas_nama || "-"}</span>
                      {p.bisa_batal && (
                        <button type="button" disabled={sibuk !== null} onClick={() => void batalTutup(p)} className="mt-1 block text-xs font-medium text-blue-700 disabled:opacity-50 min-h-11 sm:min-h-8">
                          {sibuk === p.tugas_id ? "Menyimpan…" : "Batalkan \"tidak diambil\""}
                        </button>
                      )}
                    </td>
                    <td className="px-2 py-2 text-right tabular-nums">{p.jatah}</td>
                    <td className="px-2 py-2 text-right tabular-nums">{p.kirim}</td>
                    <td className="px-2 py-2 text-right tabular-nums">{p.tidak}</td>
                    <td className="px-2 py-2 text-right tabular-nums">
                      {p.belum}
                      {(p.draf > 0 || p.revisi > 0) && (
                        <span className="block text-xs text-slate-500">{[p.draf > 0 ? `${p.draf} draf` : "", p.revisi > 0 ? `${p.revisi} revisi` : ""].filter(Boolean).join(", ")}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
    </div>
  );
}
