"use client";
/** PL.3 — Monitoring bukti pulsa per termin. Tombol ubah/hapus hanya bila `bisa_kelola` (server). */
import { useCallback, useEffect, useRef, useState } from "react";
import { useRefreshOtomatis } from "@/lib/refresh-otomatis";
import { BarPersen } from "../MonitoringChart";
import FotoThumb from "./FotoThumb";
import MenuAksi from "@/components/MenuAksi";
import { Skeleton, Spinner, TombolProses, konfirmasi, toast } from "@/components/umpan-balik";

interface Orang {
  user_id: string;
  nama: string;
  pegawai: string;
  tugas: string[];
  wajib: boolean;
  manual: boolean | null;
  tanpaTugas: boolean;
  foto: { bukti_id: string; urutan: number; drive_url: string; thumb_url: string }[];
}
interface Data {
  aktif: string[];
  monitoring: Record<string, { total: number; sudah: number; orang: Orang[] }> | null;
  bisa_kelola?: boolean;
  dikirim?: Record<string, string | null>;
}

const TERMIN: Record<string, string> = { PELATIHAN: "Pelatihan", LAPANGAN: "Lapangan" };
const TUGAS: Record<string, string> = { PENDATAAN: "Pencacah", PENGAWASAN: "Pengawas", SUPERVISI: "Supervisor" };
const TOMBOL = "ui-btn ui-btn-sekunder min-h-11 sm:min-h-9";

export default function PulsaPanel({ kegiatanId }: { kegiatanId: string }) {
  const [data, setData] = useState<Data | null>(null);
  const [pilihan, setPilihan] = useState("");
  const [memuat, setMemuat] = useState(true);
  const [sibuk, setSibuk] = useState("");
  const [cari, setCari] = useState("");
  const [galat, setGalat] = useState("");
  const [diperbarui, setDiperbarui] = useState<Date | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const url = `/api/kegiatan/${kegiatanId}/pulsa`;

  const muat = useCallback(async () => {
    setMemuat(true);
    try {
      const r = await fetch(url, { cache: "no-store" });
      const j = await r.json().catch(() => null);
      if (!r.ok) throw new Error(j?.error);
      setData(j);
      setDiperbarui(new Date());
      setGalat("");
    } catch (e) {
      setGalat((e as Error).message || "Gagal memuat data pulsa.");
    } finally {
      setMemuat(false);
    }
  }, [url]);

  useEffect(() => {
    void muat();
  }, [muat]);
  useRefreshOtomatis({ muat, memuat, galat: !!galat, diperbarui, elemenRef: ref });

  async function tulis(kunci: string, pesan: string, alamat: string, init: RequestInit) {
    setSibuk(kunci);
    try {
      const r = await fetch(alamat, init);
      const j = await r.json().catch(() => null);
      if (!r.ok) throw new Error(j?.error ?? "Perubahan gagal disimpan.");
      toast(pesan);
      await muat();
    } catch (e) {
      toast((e as Error).message || "Gagal terhubung ke server.", { gagal: true });
    } finally {
      setSibuk("");
    }
  }

  const termin = data?.aktif.includes(pilihan) ? pilihan : (data?.aktif[0] ?? "");
  const m = data?.monitoring?.[termin];
  const kelola = !!data?.bisa_kelola;

  const json = (method: string, body: object): RequestInit => ({ method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const ubah = (o: Orang, ikut: boolean | null) =>
    tulis(o.user_id, `${o.nama}: ${ikut === null ? "kembali mengikuti aturan" : ikut ? "ditambahkan sebagai penerima" : "dikeluarkan dari penerima"}`, url, json("PUT", { termin, user_id: o.user_id, ikut }));

  const dikirim = data?.dikirim?.[termin] ?? null;
  const adaFoto = !!m?.orang.some((o) => o.foto.length);

  async function tandai(nilai: boolean) {
    const ya = await konfirmasi(
      nilai
        ? { judul: `Tandai pulsa ${TERMIN[termin]} sudah dikirim?`, pesan: "Penerima akan diminta mengunggah bukti." }
        : { judul: "Batalkan tanda dikirim?", pesan: "Permintaan bukti ke penerima akan hilang.", bahaya: true },
    );
    if (ya) await tulis("tanda", nilai ? `Pulsa ${TERMIN[termin]} ditandai dikirim` : `Tanda dikirim ${TERMIN[termin]} dibatalkan`, url, json("PATCH", { termin, dikirim: nilai }));
  }

  async function hapus(o: Orang, buktiId: string) {
    if (await konfirmasi({ judul: "Hapus foto bukti?", pesan: `Foto bukti milik ${o.nama}.`, labelYa: "Hapus", bahaya: true }))
      await tulis(o.user_id, `Foto bukti ${o.nama} dihapus`, `${url}?bukti_id=${buktiId}`, { method: "DELETE" });
  }

  const kata = cari.trim().toLowerCase();
  const tersaring = (orang: Orang[]) => orang.filter((o) => o.nama.toLowerCase().includes(kata));

  const daftar = (judul: string, orang: Orang[], buka: boolean) => (
    <details open={buka || !!kata} className="rounded-xl border border-gray-200 bg-white px-4 py-1 shadow-sm">
      <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold text-gray-900">
        {judul} ({orang.length})
      </summary>
      <ul className="divide-y divide-gray-100">
        {orang.map((o) => (
          <li key={o.user_id} className="py-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0 text-sm text-gray-900">
                {o.nama}
                <span className="ml-2 text-xs text-gray-500">
                  {o.tanpaTugas ? "Penugasan sudah dihapus" : o.tugas.map((t) => TUGAS[t] ?? t).join(", ")}, {o.pegawai === "MITRA" ? "Mitra" : o.pegawai}
                  {o.manual !== null && (o.manual ? ", ditambahkan manual" : ", dikeluarkan manual")}
                </span>
              </div>
              {kelola && !o.tanpaTugas && (
                <MenuAksi
                  label={`Aksi untuk ${o.nama}`}
                  sibuk={!!sibuk}
                  aksi={[{ teks: o.manual !== null ? "Ikuti aturan" : o.wajib ? "Keluarkan dari penerima" : "Tambahkan sebagai penerima", jalan: () => void ubah(o, o.manual !== null ? null : !o.wajib) }]}
                />
              )}
            </div>
            {o.foto.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-2">
                {o.foto.map((f) => (
                  <div key={f.bukti_id} className="w-24 space-y-1">
                    <FotoThumb thumbUrl={f.thumb_url} fileUrl={f.drive_url} alt={`Bukti ${o.nama} ${f.urutan}`} label={`Foto ${f.urutan}`} />
                    {kelola && (
                      <button type="button" disabled={!!sibuk} className="min-h-11 text-xs text-red-700 hover:underline sm:min-h-8" onClick={() => void hapus(o, f.bukti_id)}>
                        Hapus
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </li>
        ))}
      </ul>
    </details>
  );

  return (
    <div ref={ref} className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        {data?.aktif.map((t) => (
          <button key={t} type="button" aria-pressed={t === termin} onClick={() => setPilihan(t)} className={`${TOMBOL} ${t === termin ? "border-blue-600 bg-blue-50 font-semibold text-blue-700" : ""}`}>
            {TERMIN[t] ?? t}
          </button>
        ))}
        <button type="button" className={`${TOMBOL} ml-auto`} disabled={memuat} onClick={() => void muat()}>
          {memuat && <Spinner />} Muat ulang
        </button>
      </div>
      {galat && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{galat}</p>}
      {!data && !galat && <Skeleton baris={4} />}
      {data && !data.monitoring && <p className="text-sm text-gray-500">Tidak ada data pulsa yang bisa Anda lihat.</p>}
      {m && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
            <p className="text-sm text-gray-900">
              {dikirim
                ? `Pulsa ditandai dikirim ${new Date(dikirim).toLocaleString("id-ID", { timeZone: "Asia/Jakarta", dateStyle: "medium", timeStyle: "short" })}`
                : "Pulsa belum ditandai dikirim. Penerima belum diminta mengunggah bukti."}
            </p>
            {kelola && !dikirim && (
              <TombolProses sibuk={sibuk === "tanda"} disabled={!!sibuk} onClick={() => void tandai(true)} className="ui-btn ui-btn-utama min-h-11 sm:min-h-9">
                Pulsa sudah dikirim
              </TombolProses>
            )}
            {kelola && dikirim && !adaFoto && (
              <TombolProses sibuk={sibuk === "tanda"} disabled={!!sibuk} onClick={() => void tandai(false)} className={TOMBOL}>
                Batalkan tanda
              </TombolProses>
            )}
          </div>
          <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
            <p className="mb-2 text-sm text-gray-900">
              {m.total ? `${m.sudah} dari ${m.total} penerima sudah mengunggah` : "Belum ada penerima. Cek penugasan dan pengaturan pulsa."}
            </p>
            <BarPersen persen={m.total ? Math.round((m.sudah / m.total) * 100) : 0} label="Bukti pulsa terunggah" />
          </div>
          <input type="search" value={cari} onChange={(e) => setCari(e.target.value)} placeholder="Cari nama" aria-label="Cari nama penerima" className="min-h-11 w-full rounded-lg border border-gray-300 bg-white px-3 text-sm sm:min-h-9 sm:w-72" />
          {daftar("Belum mengunggah", tersaring(m.orang.filter((o) => o.wajib && !o.foto.length)), true)}
          {daftar("Sudah mengunggah", tersaring(m.orang.filter((o) => o.wajib && o.foto.length)), false)}
          {daftar("Bukan penerima", tersaring(m.orang.filter((o) => !o.wajib)), m.orang.some((o) => o.tanpaTugas))}
        </>
      )}
    </div>
  );
}
