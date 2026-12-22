"use client";
// P6.1c — /petugas/laporan/[id] : daftar laporan perjalanan dinas saya + formulir bertahap + tombol Cetak.
// Aturan 20: tanpa nominal untuk petugas; nomor SPD/kwitansi diisi pengelola (P6.1d).
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import LaporanWizard, { type ItemLaporan, type OpsiForm } from "./LaporanWizard";
import { formatTanggalKegiatan } from "@/lib/format-tanggal";
import { NAMA_STATUS_LAPORAN, type StatusLaporan } from "@/lib/perjadin";
import { NAMA_SPJ, bolehCetak } from "@/lib/spj";

interface Data {
  kegiatan: { kegiatan_id: string; nama_kegiatan: string; status_kegiatan: string };
  arsip: boolean;
  peran: { petugas: boolean; pengawas: boolean; lihat_semua: boolean; pengelola?: boolean };
  bisa_tulis: boolean;
  kuota: { maks: number; terpakai: number; sisa: number; perjadin_ke_berikut: number | null } | null;
  opsi: OpsiForm | null;
  items: ItemLaporan[];
}

interface DokSpj {
  kode_template: string;
  pdf_url: string | null;
  docx_url: string | null;
  generated_at: string | null;
}
interface InfoSpj {
  bisa_cetak: boolean;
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

export default function LaporanKegiatanPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [data, setData] = useState<Data | null>(null);
  const [galat, setGalat] = useState("");
  const [form, setForm] = useState<{ awal: ItemLaporan | null } | null>(null);
  const [buka, setBuka] = useState<string | null>(null);
  const [spj, setSpj] = useState<Record<string, InfoSpj>>({});
  const [mencetak, setMencetak] = useState<string | null>(null);
  const [hasil, setHasil] = useState<Record<string, HasilCetak>>({});

  const muatSpj = useCallback(async () => {
    try {
      const r = await fetch(`/api/kegiatan/${id}/spj`, { cache: "no-store" });
      const j = await r.json().catch(() => null);
      if (!r.ok || !j?.items) return;
      const peta: Record<string, InfoSpj> = {};
      for (const x of j.items as { perjadin_id: string; bisa_cetak: boolean; dokumen: DokSpj[] }[]) {
        peta[x.perjadin_id] = { bisa_cetak: !!x.bisa_cetak, dokumen: x.dokumen ?? [] };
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
      setData(j);
      void muatSpj();
    } catch {
      setGalat("Gagal memuat laporan.");
    }
  }, [id, muatSpj]);

  useEffect(() => {
    void muat();
  }, [muat]);

  async function hapus(it: ItemLaporan) {
    if (!window.confirm(`Hapus draf laporan ke-${it.perjadin_ke}?`)) return;
    const r = await fetch(`/api/kegiatan/${id}/perjadin?perjadin_id=${it.perjadin_id}`, { method: "DELETE" });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) setGalat(j?.error ?? "Gagal menghapus.");
    await muat();
  }

  async function cetak(it: ItemLaporan) {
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
        body: JSON.stringify({ perjadin_id: it.perjadin_id }),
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

  function selesaiWizard(idDipakai: string) {
    setForm(null);
    if (idDipakai !== id) router.push(`/petugas/laporan/${idDipakai}`);
    else void muat();
  }

  if (galat && !data) return <div className="p-4"><p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{galat}</p></div>;
  if (!data) return <div className="p-4 text-sm text-gray-500">Memuat…</div>;

  const k = data.kuota;
  const kegiatanLain = data.opsi?.kegiatan.find((x) => x.sisa > 0 && x.kegiatan_id !== id) ?? null;
  const bisaBuat = data.bisa_tulis && !data.arsip && !!data.opsi && ((k?.sisa ?? 0) > 0 || !!kegiatanLain);

  if (form && data.opsi) {
    const idAwal = form.awal || (k?.sisa ?? 0) > 0 ? id : (kegiatanLain?.kegiatan_id ?? id);
    return (
      <div className="p-4 lg:mx-auto lg:max-w-2xl lg:p-0">
        <LaporanWizard
          kegiatanId={idAwal}
          opsi={data.opsi}
          awal={form.awal}
          nomorKe={idAwal === id ? (k?.perjadin_ke_berikut ?? null) : null}
          onBatal={() => { setForm(null); void muat(); }}
          onSelesai={selesaiWizard}
        />
      </div>
    );
  }

  return (
    <div className="space-y-3 p-4 lg:mx-auto lg:max-w-3xl lg:p-0">
      <Link href="/petugas/laporan" className="text-sm text-blue-700">← Pilih kegiatan</Link>
      <h1 className="text-lg font-semibold text-gray-900">{data.kegiatan.nama_kegiatan}</h1>
      {galat && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{galat}</p>}
      {data.arsip && <p className="rounded-lg bg-gray-100 p-3 text-sm text-gray-700">Kegiatan diarsipkan: hanya-lihat.</p>}
      {k && (
        <div className="rounded-lg border border-gray-200 bg-white p-3 text-sm text-gray-700">
          Kuota laporan: <b>{k.terpakai}/{k.maks}</b> terpakai
          {k.maks === 0 && <div className="mt-1 text-gray-500">Penugasan Anda tidak memerlukan laporan perjalanan dinas.</div>}
        </div>
      )}
      {bisaBuat && (
        <button type="button" onClick={() => setForm({ awal: null })} className="w-full rounded-lg bg-blue-600 px-3 py-3 text-sm font-medium text-white">
          + Buat laporan baru
        </button>
      )}
      {data.items.some((x) => x.milik_saya && x.status_laporan === "REVISI") && (
        <p role="status" className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          Ada laporan yang perlu direvisi. Baca catatannya, tekan Revisi, perbaiki, lalu ajukan lagi.
        </p>
      )}
      {data.items.length === 0 && <p className="rounded-lg bg-gray-100 p-3 text-sm text-gray-600">Belum ada laporan.</p>}

      {data.items.map((it) => {
        const info = spj[it.perjadin_id];
        const boleh = it.milik_saya && !data.arsip && (info ? info.bisa_cetak : bolehCetak(it.status_laporan));
        const h = hasil[it.perjadin_id];
        return (
          <div key={it.perjadin_id} className="space-y-2 rounded-lg border border-gray-200 bg-white p-3 shadow-sm">
            <div className="flex items-center justify-between gap-2">
              <div className="font-medium text-gray-900">Laporan ke-{it.perjadin_ke}{it.petugas_nama ? ` · ${it.petugas_nama}` : ""}</div>
              <span className={`rounded-full px-2 py-0.5 text-xs ${WARNA[it.status_laporan] ?? WARNA.DRAFT}`}>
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
                <p className="whitespace-pre-line">{it.catatan_verifikasi || "Tidak ada catatan. Hubungi Pengawas Anda."}</p>
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              {it.bisa_ubah && data.opsi && (
                <button type="button" onClick={() => setForm({ awal: it })} className="flex-1 rounded-lg bg-blue-600 px-3 py-2 text-sm font-medium text-white">
                  {it.status_laporan === "REVISI" ? "Revisi" : "Lanjutkan"}
                </button>
              )}
              {it.bisa_ubah && it.status_laporan === "DRAFT" && (
                <button type="button" onClick={() => hapus(it)} className="rounded-lg border border-red-300 px-3 py-2 text-sm text-red-700">Hapus</button>
              )}
              {boleh && (
                <button
                  type="button"
                  disabled={mencetak === it.perjadin_id}
                  onClick={() => cetak(it)}
                  className="flex-1 rounded-lg border border-green-600 px-3 py-2 text-sm font-medium text-green-700 disabled:opacity-50"
                >
                  {mencetak === it.perjadin_id ? "Membuat dokumen…" : info?.dokumen.length ? "Cetak ulang" : "Cetak"}
                </button>
              )}
              <button type="button" onClick={() => setBuka(buka === it.perjadin_id ? null : it.perjadin_id)} className="rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-700">
                {buka === it.perjadin_id ? "Tutup" : "Detail"}
              </button>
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
                    // eslint-disable-next-line @next/next/no-img-element
                    <img key={f.foto_id} src={f.thumb_url} alt={`Foto ${f.urutan}`} className="aspect-square w-full rounded object-cover" />
                  ))}
                </div>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
