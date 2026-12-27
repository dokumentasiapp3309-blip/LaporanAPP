"use client";
// P6.1c — daftar laporan perjalanan dinas satu kegiatan + formulir bertahap + tombol Cetak.
// UI.7: di desktop tampil sebagai tabel; dipakai juga oleh /petugas/laporan (semua kegiatan sekaligus).
// Aturan 20: tanpa nominal untuk petugas; nomor SPD/kwitansi diisi pengelola (P6.1d).
import FotoThumb from "@/app/(main)/kegiatan/[id]/FotoThumb";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Fragment, useCallback, useEffect, useState, type ReactNode } from "react";
import { IkonCetak, IkonSpdBelakang, IkonUbah } from "@/components/ikon";
import LaporanWizard, { type ItemLaporan, type OpsiForm } from "./[id]/LaporanWizard";
import DokumenLainModal, { type SuratTugas } from "./DokumenLainModal";
import PreviewCetakModal from "./PreviewCetakModal";
import { useDesktop } from "../../useDesktop";
import { PERISTIWA_RINGKASAN } from "../../usePerluAlih";
import MenuAksi, { klikBaris, type Aksi } from "@/components/MenuAksi";
import { Sibuk, Skeleton, konfirmasi, toast } from "@/components/umpan-balik";
import { formatTanggalKegiatan } from "@/lib/format-tanggal";
import { NAMA_STATUS_LAPORAN, type StatusLaporan } from "@/lib/perjadin";
import { NAMA_SPJ, bolehCetak } from "@/lib/spj";

interface Data {
  kegiatan: { kegiatan_id: string; nama_kegiatan: string; status_kegiatan: string };
  arsip: boolean;
  peran: { petugas: boolean; pengawas: boolean; lihat_semua: boolean; pengelola?: boolean };
  bisa_tulis: boolean;
  kuota: { maks: number; terpakai: number; sisa: number; perjadin_ke_berikut: number | null; ditutup_at?: string | null; tidak_terealisasi?: number; bisa_tutup?: boolean; alasan_tutup?: string | null } | null;
  opsi: OpsiForm | null;
  items: ItemLaporan[];
}

interface DokSpj {
  kode_template: string;
  pdf_url: string | null;
  docx_url: string | null;
  generated_at: string | null;
  usang?: boolean;
}
interface InfoSpj {
  bisa_cetak: boolean;
  terkunci: Record<string, string>;
  surat_tugas: SuratTugas | null;
  dokumen: DokSpj[];
}
interface HasilCetak {
  berhasil: { kode: string; nama: string; pdf_url: string; docx_url: string }[];
  gagal: { kode: string; nama: string; error: string }[];
  peringatan: string[];
  galat?: string;
}

const WARNA: Record<string, string> = {
  DRAFT: "bg-gray-100 text-gray-700",
  DIAJUKAN: "bg-blue-100 text-blue-800",
  DISETUJUI: "bg-green-100 text-green-800",
  REVISI: "bg-amber-100 text-amber-800",
};
const namaDok = (kode: string) => (NAMA_SPJ as Record<string, string>)[kode] ?? kode;

function lokasi(it: ItemLaporan): string {
  if (it.desa_tujuan_nama) return `Desa ${it.desa_tujuan_nama}, Kecamatan ${it.kec_tujuan_nama ?? "-"}`;
  return [it.lokasi_spesifik, it.kec_tujuan_nama ? `Kecamatan ${it.kec_tujuan_nama}` : ""].filter(Boolean).join(", ") || "-";
}

export default function LaporanKegiatan({
  id,
  gabungan = false,
  hanyaMilik = false,
  tersembunyi = false,
  saring = "",
  onForm,
  onData,
  onPindah,
}: {
  id: string;
  /** Bagian dari halaman "semua kegiatan" (desktop). */
  gabungan?: boolean;
  /** PN.2: tab "Laporan saya" di halaman Pengawas. */
  hanyaMilik?: boolean;
  tersembunyi?: boolean;
  /** Saring menurut status laporan; "" = semua. */
  saring?: string;
  onForm?: (terbuka: boolean) => void;
  onData?: (id: string, items: ItemLaporan[]) => void;
  /** Laporan baru disimpan untuk kegiatan lain. */
  onPindah?: () => void;
}) {
  const router = useRouter();
  const desktop = useDesktop();
  const [data, setData] = useState<Data | null>(null);
  const [galat, setGalat] = useState("");
  const [form, setForm] = useState<{ awal: ItemLaporan | null } | null>(null);
  const [buka, setBuka] = useState<string | null>(null);
  const [spj, setSpj] = useState<Record<string, InfoSpj>>({});
  const [modal, setModal] = useState<string | null>(null);
  const [antre, setAntre] = useState<{ id: string; kode: string[] } | null>(null);
  const [mencetak, setMencetak] = useState<string | null>(null);
  const [hasil, setHasil] = useState<Record<string, HasilCetak>>({});

  const muatSpj = useCallback(async () => {
    try {
      const r = await fetch(`/api/kegiatan/${id}/spj`, { cache: "no-store" });
      const j = await r.json().catch(() => null);
      if (!r.ok || !j?.items) return;
      const peta: Record<string, InfoSpj> = {};
      for (const x of j.items as ({ perjadin_id: string } & InfoSpj)[]) {
        peta[x.perjadin_id] = { bisa_cetak: !!x.bisa_cetak, dokumen: x.dokumen ?? [], terkunci: x.terkunci ?? {}, surat_tugas: x.surat_tugas ?? null };
      }
      setSpj(peta);
    } catch {
      /* info cetak opsional */
    }
  }, [id]);

  const muat = useCallback(async () => {
    try {
      const r = await fetch(`/api/kegiatan/${id}/perjadin`, { cache: "no-store" });
      const j = await r.json();
      if (!r.ok) {
        setGalat(j?.error ?? "Gagal memuat laporan.");
        return;
      }
      setGalat("");
      if (hanyaMilik) j.items = (j as Data).items.filter((x) => x.milik_saya);
      setData(j);
      onData?.(id, (j as Data).items);
      void muatSpj();
    } catch {
      setGalat("Gagal memuat laporan.");
    }
  }, [id, muatSpj, onData, hanyaMilik]);

  useEffect(() => {
    void muat();
  }, [muat]);

  async function hapus(it: ItemLaporan) {
    if (!(await konfirmasi({ judul: `Hapus draf laporan ke-${it.perjadin_ke}?`, pesan: "Isi dan fotonya ikut terhapus.", labelYa: "Hapus", bahaya: true }))) return;
    setMenghapus(it.perjadin_id);
    try {
      const r = await fetch(`/api/kegiatan/${id}/perjadin?perjadin_id=${it.perjadin_id}`, { method: "DELETE" });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) toast(j?.error ?? "Gagal menghapus.", { gagal: true });
      else {
        toast(`Draf laporan ke-${it.perjadin_ke} dihapus`);
        window.dispatchEvent(new Event(PERISTIWA_RINGKASAN));
      }
      await muat();
    } catch {
      toast("Gagal menghapus. Periksa koneksi.", { gagal: true });
    }
    setMenghapus(null);
  }

  /** Alasan dokumen belum bisa dicetak; undefined = bisa (file sudah ada atau bisa dibuat). */
  function terkunciCetak(info: InfoSpj, kode: string) {
    return info.dokumen.find((d) => d.kode_template === kode)?.pdf_url ? undefined : info.terkunci[kode];
  }

  /** Aksi jarang/berisiko; dipakai kartu HP dan baris tabel. */
  function aksiLain(it: ItemLaporan, info: InfoSpj | undefined, boleh: boolean): Aksi[] {
    const aksi: Aksi[] = [{ teks: buka === it.perjadin_id ? "Tutup detail" : "Lihat detail", jalan: () => setBuka(buka === it.perjadin_id ? null : it.perjadin_id) }];
    if (boleh && info) {
      aksi.push({ teks: "Dokumen lain", jalan: () => setModal(it.perjadin_id) });
    }
    if (it.bisa_ubah && it.status_laporan === "DRAFT") aksi.push({ teks: "Hapus draf", nada: "bahaya", jalan: () => void hapus(it) });
    return aksi;
  }

  const [menghapus, setMenghapus] = useState<string | null>(null);
  const [tampilSelesai, setTampilSelesai] = useState(false);
  // 13.2: tandai sisa jatah tidak terealisasi.
  const [menutup, setMenutup] = useState(false);
  async function tutupSisa(jumlah: number) {
    if (!(await konfirmasi({ judul: `Tandai ${jumlah} sisa perjalanan TIDAK terealisasi?`, pesan: "Setelah itu Anda tidak bisa membuat laporan baru untuk kegiatan ini. Hanya pengelola yang dapat membatalkannya.", labelYa: "Tandai", bahaya: true }))) return;
    setMenutup(true);
    let pesan = "";
    try {
      const r = await fetch(`/api/kegiatan/${id}/perjadin`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ aksi: "TUTUP_SISA" }) });
      if (!r.ok) pesan = (await r.json().catch(() => null))?.error ?? "Gagal menyimpan.";
    } catch {
      pesan = "Gagal terhubung ke server.";
    }
    await muat();
    if (pesan) setGalat(pesan);
    else {
      toast("Sisa perjalanan ditandai tidak terealisasi");
      window.dispatchEvent(new Event(PERISTIWA_RINGKASAN));
    }
    setMenutup(false);
  }

  async function cetak(it: ItemLaporan, templates: string[]) {
    setMencetak(it.perjadin_id);
    setHasil((h) => {
      const { [it.perjadin_id]: _lama, ...sisa } = h;
      void _lama;
      return sisa;
    });
    try {
      const r = await fetch(`/api/kegiatan/${id}/spj`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ perjadin_id: it.perjadin_id, templates }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) {
        setHasil((h) => ({ ...h, [it.perjadin_id]: { berhasil: [], gagal: [], peringatan: [], galat: j?.error ?? "Gagal membuat dokumen." } }));
      } else {
        setHasil((h) => ({
          ...h,
          [it.perjadin_id]: { berhasil: j.berhasil ?? [], gagal: j.gagal ?? [], peringatan: j.peringatan ?? [] },
        }));
        await muatSpj();
      }
    } catch {
      setHasil((h) => ({ ...h, [it.perjadin_id]: { berhasil: [], gagal: [], peringatan: [], galat: "Gagal membuat dokumen. Periksa koneksi." } }));
    } finally {
      setMencetak(null);
    }
  }

  /** Tombol ikon: Revisi/Lanjutkan, Cetak Laporan, SPD Halaman Belakang. Sisanya di menu ⋮. */
  function tombolUtama(it: ItemLaporan, info: InfoSpj | undefined, boleh: boolean) {
    const kelas = "inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg border sm:min-h-8 sm:min-w-8";
    const ubah = it.status_laporan === "REVISI" ? "Revisi" : "Lanjutkan";
    const cetakIkon = (kode: string, teks: string, ikon: ReactNode) => {
      if (!boleh || !info) return null;
      const alasan = terkunciCetak(info, kode);
      return (
        <button type="button" aria-label={teks} title={alasan ?? teks} aria-disabled={!!alasan} disabled={!!mencetak}
          onClick={() => (alasan ? toast(alasan, { gagal: true }) : setAntre({ id: it.perjadin_id, kode: [kode] }))}
          className={`${kelas} border-green-600 text-green-700 ${alasan ? "opacity-40" : ""}`}>
          {ikon}
        </button>
      );
    };
    return (
      <>
        {it.bisa_ubah && data?.opsi && (
          <button type="button" aria-label={ubah} title={ubah} onClick={() => bukaForm({ awal: it })} className={`${kelas} border-blue-600 bg-blue-600 text-white`}>
            <IkonUbah />
          </button>
        )}
        {cetakIkon("LAP_PERJADIN", "Cetak Laporan", <IkonCetak />)}
        {cetakIkon("SPD_BELAKANG", "Cetak SPD Halaman Belakang", <IkonSpdBelakang />)}
      </>
    );
  }

  const itModal = data?.items.find((x) => x.perjadin_id === modal);
  const itAntre = data?.items.find((x) => x.perjadin_id === antre?.id);
  const dialog = (
    <>
      {itModal && spj[itModal.perjadin_id] && (
        <DokumenLainModal
          judul={`Dokumen laporan ke-${itModal.perjadin_ke}`}
          {...spj[itModal.perjadin_id]}
          onCetak={(kode) => { setModal(null); setAntre({ id: itModal.perjadin_id, kode }); }}
          onTutup={() => setModal(null)}
        />
      )}
      {antre && itAntre && spj[antre.id] && (
        <PreviewCetakModal
          url={`/api/kegiatan/${id}/spj?perjadin_id=${antre.id}&file=`}
          kode={antre.kode}
          {...spj[antre.id]}
          desktop={!!desktop}
          sibuk={!!mencetak}
          hasil={hasil[antre.id]}
          onBuat={(kode) => cetak(itAntre, kode)}
          onTutup={() => setAntre(null)}
        />
      )}
    </>
  );

  function bukaForm(f: { awal: ItemLaporan | null } | null) {
    setForm(f);
    onForm?.(!!f);
  }

  function selesaiWizard(idDipakai: string) {
    bukaForm(null);
    window.dispatchEvent(new Event(PERISTIWA_RINGKASAN));
    if (idDipakai === id) void muat();
    else if (onPindah) onPindah();
    else router.push(`/petugas/laporan/${idDipakai}`);
  }

  if (galat && !data) return <div className="p-4"><p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{galat}</p></div>;
  if (!data) return <Skeleton baris={4} />;

  const k = data.kuota;
  const kegiatanLain = data.opsi?.kegiatan.find((x) => x.sisa > 0 && x.kegiatan_id !== id) ?? null;
  // Tombol buat hanya untuk kuota kegiatan INI; kuota di kegiatan lain diarahkan lewat tautan.
  const bisaBuat = data.bisa_tulis && !data.arsip && !!data.opsi && (k?.sisa ?? 0) > 0;
  const infoKegiatanLain = !gabungan && !hanyaMilik && data.bisa_tulis && !bisaBuat && kegiatanLain ? (
    <p role="status" className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
      Tidak ada sisa kuota di kegiatan ini. Anda masih punya kuota di{" "}
      <Link href={`/petugas/laporan/${kegiatanLain.kegiatan_id}`} className="font-semibold text-blue-700 underline">
        {kegiatanLain.nama_kegiatan}
      </Link>
      .
    </p>
  ) : null;

  const sisaBelum = k ? Math.max(0, k.maks - k.terpakai) : 0;
  const infoSisa = k?.ditutup_at ? (
    <p role="status" className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700">
      <b>{k.terpakai}</b> perjalanan direalisasikan, <b>{k.tidak_terealisasi}</b> tidak terealisasi. Hubungi pengelola bila ingin membatalkan.
    </p>
  ) : k?.bisa_tutup && data.bisa_tulis ? (
    <button type="button" disabled={menutup} onClick={() => void tutupSisa(sisaBelum)} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 disabled:opacity-50 lg:w-auto">
      {menutup ? <Sibuk>Menyimpan…</Sibuk> : `Sisa ${sisaBelum} perjalanan tidak terealisasi`}
    </button>
  ) : data.bisa_tulis && sisaBelum > 0 && k?.alasan_tutup ? (
    <p className="text-xs text-slate-500">Ada sisa yang tidak akan dijalankan? {k.alasan_tutup}</p>
  ) : null;

  if (form && data.opsi) {
    return (
      <div className="p-4 lg:p-0">
        {gabungan && <p className="mb-3 hidden text-sm font-semibold text-slate-900 lg:block">{data.kegiatan.nama_kegiatan}</p>}
        <LaporanWizard
          namaKegiatan={data.kegiatan.nama_kegiatan}
          kegiatanId={id}
          opsi={data.opsi}
          awal={form.awal}
          nomorKe={k?.perjadin_ke_berikut ?? null}
          onBatal={() => { bukaForm(null); window.dispatchEvent(new Event(PERISTIWA_RINGKASAN)); void muat(); }}
          onSelesai={selesaiWizard}
        />
      </div>
    );
  }

  // ---------------- tampilan desktop: tabel
  const saringan = data.items.filter((it) => !saring || it.status_laporan === saring);
  // Pengawas: yang perlu direvisi di atas, yang sudah disetujui dilipat.
  const jumlahSelesai = hanyaMilik ? saringan.filter((it) => it.status_laporan === "DISETUJUI").length : 0;
  const baris = hanyaMilik
    ? saringan
        .filter((it) => tampilSelesai || it.status_laporan !== "DISETUJUI")
        .sort((a, b) => Number(b.status_laporan === "REVISI") - Number(a.status_laporan === "REVISI"))
    : saringan;
  const tombolSelesai = jumlahSelesai > 0 && (
    <button type="button" aria-expanded={tampilSelesai} onClick={() => setTampilSelesai(!tampilSelesai)} className="flex min-h-11 items-center px-1 text-sm font-semibold text-blue-700">
      {tampilSelesai ? "Sembunyikan yang disetujui" : `Sudah disetujui (${jumlahSelesai})`}
    </button>
  );
  if (desktop) {
    if (saring && saringan.length === 0) return null;
    return (
      <section className={`${tersembunyi ? "hidden" : ""} rounded-2xl border border-slate-200 bg-white shadow-sm`}>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">{data.kegiatan.nama_kegiatan}</h2>
            <p className="text-xs text-slate-500">
              {k ? (k.maks === 0 ? "Penugasan ini tidak memerlukan laporan perjalanan dinas." : k.ditutup_at ? `Kuota ${k.maks}.` : `Kuota terpakai ${k.terpakai} dari ${k.maks}, sisa ${k.sisa}.`) : ""}
              {data.arsip ? " Kegiatan diarsipkan: hanya-lihat." : ""}
            </p>
          </div>
          {bisaBuat && (
            <button type="button" onClick={() => bukaForm({ awal: null })} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700">
              + Buat laporan
            </button>
          )}
        </div>
        {infoSisa && <div className="border-b border-slate-100 px-4 py-2">{infoSisa}</div>}
        {infoKegiatanLain && <div className="border-b border-slate-100 px-4 py-2">{infoKegiatanLain}</div>}
        {dialog}
        {galat && <p role="alert" className="bg-red-50 px-4 py-2 text-sm text-red-700">{galat}</p>}
        {baris.length === 0 ? (
          <p className="px-4 py-4 text-sm text-slate-500">{jumlahSelesai ? "Semua laporan sudah disetujui." : "Belum ada laporan."}</p>
        ) : (
          <div className="overflow-x-auto lg:overflow-visible">
          <table className="ui-kartu w-full text-left text-sm sm:min-w-[36rem]">
            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="w-14 px-4 py-2">Ke</th>
                <th className="px-3 py-2">Tanggal</th>
                <th className="px-3 py-2">Tujuan</th>
                <th className="w-28 px-3 py-2">Status</th>
                <th className="px-3 py-2">Dokumen</th>
                <th className="px-4 py-2 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {baris.map((it) => {
                const info = spj[it.perjadin_id];
                const boleh = it.milik_saya && !data.arsip && (info ? info.bisa_cetak : bolehCetak(it.status_laporan));
                const h = hasil[it.perjadin_id];
                const rinci = buka === it.perjadin_id;
                return (
                  <Fragment key={it.perjadin_id}>
                    <tr className="align-top hover:bg-slate-50/60">
                      <td data-label="Ke" className="px-4 py-3 font-medium text-slate-900">{it.perjadin_ke}</td>
                      <td data-label="Tanggal" className="px-3 py-3 text-slate-800">
                        {formatTanggalKegiatan(it.tgl_berangkat, it.tgl_kembali)}
                        <span className="block text-xs text-slate-500">{it.lama_hari} hari</span>
                      </td>
                      <td data-label="Tujuan" className="px-3 py-3 text-slate-800">
                        {lokasi(it)}
                        {it.petugas_nama && <span className="block text-xs text-slate-500">{it.petugas_nama}</span>}
                      </td>
                      <td data-label="Status" className="px-3 py-3">
                        <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-xs ${WARNA[it.status_laporan] ?? WARNA.DRAFT}`}>
                          {NAMA_STATUS_LAPORAN[it.status_laporan as StatusLaporan] ?? it.status_laporan}
                        </span>
                      </td>
                      <td data-label="Dokumen" className="px-3 py-3 text-xs text-slate-600">
                        {info?.dokumen.length
                          ? info.dokumen.map((d) => (
                              <div key={d.kode_template}>
                                {namaDok(d.kode_template)}:{" "}
                                {d.pdf_url && <a href={d.pdf_url} target="_blank" rel="noreferrer" className="text-blue-700 underline">PDF</a>}
                                {d.pdf_url && d.docx_url && " · "}
                                {d.docx_url && <a href={d.docx_url} target="_blank" rel="noreferrer" className="text-blue-700 underline">DOCX</a>}
                              </div>
                            ))
                          : "-"}
                      </td>
                      <td data-label="Aksi" className="px-4 py-3">
                        <div className="flex items-center justify-end gap-2">
              {tombolUtama(it, info, !!boleh)}
              <MenuAksi label={`Aksi lain laporan ke-${it.perjadin_ke}`} aksi={aksiLain(it, info, !!boleh)} sibuk={menghapus === it.perjadin_id} />
                        </div>
                      </td>
                    </tr>
                    {(rinci || it.status_laporan === "REVISI" || h) && (
                      <tr>
                        <td />
                        <td colSpan={5} className="space-y-2 px-3 pb-3 text-sm text-slate-700">
            {it.status_laporan === "REVISI" && (
              <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
                <p className="font-medium">Catatan dari pemeriksa</p>
                <p className="whitespace-pre-line">{it.catatan_verifikasi || "Tidak ada catatan. Hubungi Operator."}</p>
              </div>
            )}
            {h?.galat && <p role="alert" className="rounded bg-red-50 p-2 text-xs text-red-700">{h.galat}</p>}
            {h && !h.galat && (
              <div className="space-y-1 text-xs">
                {h.berhasil.map((b) => (
                  <div key={b.kode} className="rounded bg-green-50 p-2 text-green-800">
                    {b.nama || namaDok(b.kode)}:{" "}
                    <a href={b.pdf_url} target="_blank" rel="noreferrer" className="font-medium underline">PDF</a>
                    {" · "}
                    <a href={b.docx_url} target="_blank" rel="noreferrer" className="font-medium underline">DOCX</a>
                  </div>
                ))}
                {h.gagal.map((g) => (
                  <div key={g.kode} className="rounded bg-red-50 p-2 text-red-700">{g.nama || namaDok(g.kode)}: {g.error}</div>
                ))}
                {h.peringatan.map((p, i) => (
                  <div key={i} className="rounded bg-amber-50 p-2 text-amber-800">{p}</div>
                ))}
              </div>
            )}
                          {rinci && (
                            <>
                <div className="whitespace-pre-line">Dikunjungi: {it.nama_dikunjungi}</div>
                <ol className="list-decimal space-y-0.5 pl-5">
                  {it.kegiatan.map((b) => (
                    <li key={b.urutan}>{b.jam_mulai.slice(0, 5)}–{b.jam_selesai.slice(0, 5)} {b.uraian}</li>
                  ))}
                </ol>
                <div className="grid grid-cols-3 gap-2 lg:grid-cols-8">
                  {it.foto.map((f) => (
                    <div key={f.foto_id} className="overflow-hidden rounded">
                      <FotoThumb thumbUrl={f.thumb_url} fileUrl={f.drive_url} alt={`Foto ${f.urutan}`} label={`Foto ${f.urutan}`} />
                    </div>
                  ))}
                </div>
                            </>
                          )}
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
          </div>
        )}
        {tombolSelesai && <div className="border-t border-slate-100 px-4">{tombolSelesai}</div>}
      </section>
    );
  }

  return (
    <div className={`space-y-3 lg:mx-auto lg:max-w-3xl lg:p-0 ${hanyaMilik ? "" : "p-4"}`}>
      {!hanyaMilik && <Link href="/petugas/laporan" className="text-sm text-blue-700">← Pilih kegiatan</Link>}
      <h1 className="text-lg font-semibold text-gray-900">{data.kegiatan.nama_kegiatan}</h1>
      {dialog}
      {galat && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{galat}</p>}
      {data.arsip && <p className="rounded-lg bg-gray-100 p-3 text-sm text-gray-700">Kegiatan diarsipkan: hanya-lihat.</p>}
      {k && (
        <div className="rounded-lg border border-gray-200 bg-white p-3 text-sm text-gray-700">
          Kuota laporan: <b>{k.terpakai}/{k.maks}</b> terpakai
          {k.maks === 0 && <div className="mt-1 text-gray-500">Penugasan Anda tidak memerlukan laporan perjalanan dinas.</div>}
        </div>
      )}
      {infoSisa}
      {infoKegiatanLain}
      {bisaBuat && (
        <button type="button" onClick={() => bukaForm({ awal: null })} className="w-full rounded-lg bg-blue-600 px-3 py-3 text-sm font-medium text-white">
          + Buat laporan baru
        </button>
      )}
      {data.items.some((x) => x.milik_saya && x.status_laporan === "REVISI") && (
        <p role="status" className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          Ada laporan yang perlu direvisi. Baca catatannya, tekan Revisi, perbaiki, lalu ajukan lagi.
        </p>
      )}
      {data.items.length === 0 && <p className="rounded-lg bg-gray-100 p-3 text-sm text-gray-600">Belum ada laporan.</p>}
      {data.items.length > 0 && baris.length === 0 && <p className="rounded-lg bg-green-50 p-3 text-sm text-green-800">Semua laporan sudah disetujui.</p>}

      {baris.map((it) => {
        const info = spj[it.perjadin_id];
        const boleh = it.milik_saya && !data.arsip && (info ? info.bisa_cetak : bolehCetak(it.status_laporan));
        const h = hasil[it.perjadin_id];
        return (
          <div key={it.perjadin_id} {...klikBaris(() => setBuka(buka === it.perjadin_id ? null : it.perjadin_id))} className="cursor-pointer space-y-2 rounded-lg border border-gray-200 bg-white p-3 shadow-sm hover:bg-blue-50 hover:shadow-[inset_4px_0_0_var(--color-blue-600)]">
            <div className="flex items-center justify-between gap-2">
              <div className="font-medium text-gray-900">Laporan ke-{it.perjadin_ke}{it.petugas_nama ? ` · ${it.petugas_nama}` : ""}</div>
              <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-xs ${WARNA[it.status_laporan] ?? WARNA.DRAFT}`}>
                {NAMA_STATUS_LAPORAN[it.status_laporan as StatusLaporan] ?? it.status_laporan}
              </span>
            </div>
            <div className="text-sm text-gray-600">
              {formatTanggalKegiatan(it.tgl_berangkat, it.tgl_kembali)} · {it.lama_hari} hari
            </div>
            <div className="text-sm text-gray-800">{lokasi(it)}</div>
            {it.status_laporan === "REVISI" && (
              <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
                <p className="font-medium">Catatan dari pemeriksa</p>
                <p className="whitespace-pre-line">{it.catatan_verifikasi || "Tidak ada catatan. Hubungi Operator."}</p>
              </div>
            )}

            <div className="flex items-center justify-end gap-2">
              {tombolUtama(it, info, !!boleh)}
              <MenuAksi label={`Aksi lain laporan ke-${it.perjadin_ke}`} aksi={aksiLain(it, info, !!boleh)} sibuk={menghapus === it.perjadin_id} />
            </div>

            {h?.galat && <p role="alert" className="rounded bg-red-50 p-2 text-xs text-red-700">{h.galat}</p>}
            {h && !h.galat && (
              <div className="space-y-1 text-xs">
                {h.berhasil.map((b) => (
                  <div key={b.kode} className="rounded bg-green-50 p-2 text-green-800">
                    {b.nama || namaDok(b.kode)}:{" "}
                    <a href={b.pdf_url} target="_blank" rel="noreferrer" className="font-medium underline">PDF</a>
                    {" · "}
                    <a href={b.docx_url} target="_blank" rel="noreferrer" className="font-medium underline">DOCX</a>
                  </div>
                ))}
                {h.gagal.map((g) => (
                  <div key={g.kode} className="rounded bg-red-50 p-2 text-red-700">{g.nama || namaDok(g.kode)}: {g.error}</div>
                ))}
                {h.peringatan.map((p, i) => (
                  <div key={i} className="rounded bg-amber-50 p-2 text-amber-800">{p}</div>
                ))}
              </div>
            )}
            {!h && info && info.dokumen.length > 0 && (
              <div className="space-y-0.5 text-xs text-gray-600">
                <div className="font-medium">Cetakan terakhir:</div>
                {info.dokumen.map((d) => (
                  <div key={d.kode_template}>
                    {namaDok(d.kode_template)}:{" "}
                    {d.pdf_url && <a href={d.pdf_url} target="_blank" rel="noreferrer" className="text-blue-700 underline">PDF</a>}
                    {d.pdf_url && d.docx_url && " · "}
                    {d.docx_url && <a href={d.docx_url} target="_blank" rel="noreferrer" className="text-blue-700 underline">DOCX</a>}
                  </div>
                ))}
              </div>
            )}

            {buka === it.perjadin_id && (
              <div className="space-y-2 border-t border-gray-100 pt-2 text-sm text-gray-700">
                <div className="whitespace-pre-line">Dikunjungi: {it.nama_dikunjungi}</div>
                <ol className="list-decimal space-y-0.5 pl-5">
                  {it.kegiatan.map((b) => (
                    <li key={b.urutan}>{b.jam_mulai.slice(0, 5)}–{b.jam_selesai.slice(0, 5)} {b.uraian}</li>
                  ))}
                </ol>
                <div className="grid grid-cols-3 gap-2">
                  {it.foto.map((f) => (
                    <div key={f.foto_id} className="overflow-hidden rounded">
                      <FotoThumb thumbUrl={f.thumb_url} fileUrl={f.drive_url} alt={`Foto ${f.urutan}`} label={`Foto ${f.urutan}`} />
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        );
      })}
      {tombolSelesai}
    </div>
  );
}
