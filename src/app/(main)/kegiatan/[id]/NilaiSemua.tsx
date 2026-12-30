"use client";
/** Ketua Tim: satu nilai dasar untuk semua yang belum dinilai; tiap orang bisa dibedakan atau dilewati. Disimpan per kelompok dalam satu transaksi. */
import { useState } from "react";
import BintangPilih from "./BintangPilih";
import { Modal } from "./PenilaianPanel";
import { TombolProses, konfirmasi, toast } from "@/components/umpan-balik";
import { useLapis } from "@/components/tombolKembali";
import { MAKS_SEKALI, SKOR_MAKS, type IndikatorNilai, type KategoriNilai, type TargetNilai } from "@/lib/penilaian";

const LEWATI = "lewati";

export default function NilaiSemua({
  url,
  judul,
  kategori,
  indikator,
  orang,
  onTutup,
  onSelesai,
}: {
  url: string;
  judul: string;
  kategori: KategoriNilai;
  indikator: IndikatorNilai[];
  orang: TargetNilai[];
  onTutup: () => void;
  onSelesai: () => Promise<void>;
}) {
  const [dasar, setDasar] = useState<Record<string, number>>({});
  const [khusus, setKhusus] = useState<Record<string, string>>({});
  const [jalan, setJalan] = useState<{ ke: number; dari: number } | null>(null);
  const lengkap = indikator.every((i) => dasar[i.indikator_id]);
  const dipilih = orang.filter((o) => khusus[o.dinilai_id] !== LEWATI);

  // Tombol Kembali HP menutup dialog (dengan konfirmasi), bukan meninggalkan halaman.
  const lepasLapis = useLapis(true, () => void tutup());

  async function tutup() {
    if (jalan) return;
    const terisi = Object.keys(dasar).length + Object.keys(khusus).length > 0;
    if (terisi && !(await konfirmasi({ judul: "Buang isian nilai?", labelYa: "Buang", bahaya: true }))) return;
    lepasLapis(onTutup);
  }

  async function simpan() {
    if (!(await konfirmasi({ judul: `Simpan nilai untuk ${dipilih.length} orang?`, pesan: "Nilai yang sudah Anda beri sebelumnya tidak diubah." }))) return;
    const daftar = [...dipilih];
    const gagal: string[] = [];
    let pesan = "";
    for (let n = 0; n < daftar.length; n += MAKS_SEKALI) {
      const bagian = daftar.slice(n, n + MAKS_SEKALI);
      setJalan({ ke: n + bagian.length, dari: daftar.length });
      try {
        const res = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            kategori,
            daftar: bagian.map((o) => {
              const sama = Number(khusus[o.dinilai_id] || 0);
              return { dinilai_id: o.dinilai_id, skor: indikator.map((i) => ({ indikator_id: i.indikator_id, skor: sama || dasar[i.indikator_id] })) };
            }),
          }),
        });
        const json = (await res.json().catch(() => null)) as { error?: string; ditolak?: string[] } | null;
        if (!res.ok) {
          pesan = json?.error ?? "";
          // 409: indikator/kegiatan berubah, kelompok berikutnya pasti ditolak juga.
          const sisa = res.status === 409 ? daftar.slice(n) : bagian;
          gagal.push(...sisa.map((o) => o.nama));
          if (res.status === 409) break;
        } else if (json?.ditolak?.length) {
          const ditolak = new Set(json.ditolak);
          gagal.push(...bagian.filter((o) => ditolak.has(o.dinilai_id)).map((o) => o.nama));
          pesan = "Anda tidak berhak menilai orang tersebut.";
        }
      } catch {
        gagal.push(...bagian.map((o) => o.nama));
        pesan = "Gagal terhubung ke server.";
      }
    }
    if (daftar.length > gagal.length) toast(`Nilai ${daftar.length - gagal.length} orang disimpan`);
    if (gagal.length) toast(`${gagal.length} orang gagal disimpan. ${pesan}`, { gagal: true, daftar: gagal });
    lepasLapis(() => void onSelesai());
  }

  return (
    <Modal judul={judul} onTutup={() => void tutup()}>
      <p className="text-sm text-slate-600">Isi nilai dasar, lalu bedakan atau lewati orang yang kinerjanya berbeda.</p>
      <div className="mt-3 space-y-3">
        {indikator.map((i, n) => (
          <fieldset key={i.indikator_id}>
            <legend className="text-sm text-slate-800">
              {n + 1}. {i.pertanyaan}
            </legend>
            <BintangPilih nilai={dasar[i.indikator_id] ?? 0} mati={!!jalan} onPilih={(b) => setDasar((x) => ({ ...x, [i.indikator_id]: b }))} />
          </fieldset>
        ))}
      </div>
      <h3 className="mt-4 text-sm font-semibold text-slate-900">Belum Anda nilai ({orang.length})</h3>
      <ul className="mt-1 divide-y divide-slate-100 rounded-lg border border-slate-200">
        {orang.map((o) => (
          <li key={o.dinilai_id} className="flex items-center justify-between gap-3 px-3 py-1.5 text-sm">
            <span className="min-w-0 truncate">{o.nama}</span>
            <select
              aria-label={`Nilai untuk ${o.nama}`}
              value={khusus[o.dinilai_id] ?? ""}
              disabled={!!jalan}
              onChange={(e) => setKhusus((x) => ({ ...x, [o.dinilai_id]: e.target.value }))}
              className="min-h-11 shrink-0 rounded-lg border border-slate-300 bg-white px-2 sm:min-h-9"
            >
              <option value="">Nilai dasar</option>
              {Array.from({ length: SKOR_MAKS }, (_, x) => SKOR_MAKS - x).map((b) => (
                <option key={b} value={b}>
                  Semua {b}
                </option>
              ))}
              <option value={LEWATI}>Lewati</option>
            </select>
          </li>
        ))}
      </ul>
      {jalan && (
        <div role="status" className="mt-3 text-sm text-slate-700">
          Menyimpan {jalan.ke} dari {jalan.dari}. Jangan tutup halaman.
          <progress value={jalan.ke} max={jalan.dari} className="h-2 w-full accent-blue-600" />
        </div>
      )}
      <div className="mt-3 flex justify-end">
        <TombolProses sibuk={!!jalan} teksSibuk="Menyimpan…" disabled={!lengkap || dipilih.length === 0} onClick={() => void simpan()} className="ui-btn ui-btn-utama min-h-11">
          Simpan {dipilih.length} nilai
        </TombolProses>
      </div>
    </Modal>
  );
}
