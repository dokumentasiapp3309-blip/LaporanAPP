"use client";

import { useCallback, useEffect, useState } from "react";
import { JudulHalaman, KeadaanGagal, KeadaanKosong } from "@/components/ui";
import { konfirmasi, Skeleton, toast } from "@/components/umpan-balik";
import { DAFTAR_AKSI, MIN_HARI_PANGKAS, RETENSI_HARI } from "@/lib/audit-aksi";
import { hariIniWIB } from "@/lib/tanggal";

type Item = {
  audit_id: string; created_at: string; nama_user: string; aksi: string;
  ringkasan: string; nama_kegiatan: string; metadata: unknown;
};
type Data = { items: Item[]; total: number; page: number; pageSize: number; kegiatan: { kegiatan_id: string; nama_kegiatan: string }[] };

const inp = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm";

const waktu = (v: string) => new Date(v).toLocaleString("id-ID", { timeZone: "Asia/Jakarta", dateStyle: "medium", timeStyle: "medium" });

export default function AuditClient() {
  const [filter, setFilter] = useState(() => ({
    dari: hariIniWIB(Date.now() - 6 * 86_400_000), sampai: hariIniWIB(), pelaku: "", kegiatan_id: "", aksi: "",
  }));
  const [terapan, setTerapan] = useState(filter);
  const [page, setPage] = useState(1);
  const [data, setData] = useState<Data | null>(null);
  const [galat, setGalat] = useState("");
  const [sibuk, setSibuk] = useState(false);
  const [hari, setHari] = useState(MIN_HARI_PANGKAS);

  const query = useCallback((tambah: Record<string, string>) => new URLSearchParams({ ...terapan, ...tambah }).toString(), [terapan]);

  useEffect(() => {
    let batal = false;
    setGalat("");
    (async () => {
      const res = await fetch(`/api/admin/audit?${query({ page: String(page) })}`, { cache: "no-store" }).catch(() => null);
      const json = await res?.json().catch(() => null);
      if (batal) return;
      if (!res?.ok || !json) setGalat(json?.error ?? "Gagal memuat log.");
      else setData(json as Data);
    })();
    return () => { batal = true; };
  }, [query, page]);

  async function unduh(format: "csv" | "xlsx") {
    setSibuk(true);
    try {
      const res = await fetch(`/api/admin/audit?${query({ format })}`);
      if (!res.ok) {
        const json = await res.json().catch(() => null);
        toast(json?.error ?? "Gagal mengunduh.", { gagal: true });
        return;
      }
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement("a");
      a.href = url;
      a.download = `log-aktivitas_${terapan.dari}_${terapan.sampai}.${format}`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      toast("Gagal mengunduh.", { gagal: true });
    } finally {
      setSibuk(false);
    }
  }

  async function pangkas() {
    setSibuk(true);
    try {
      const kirim = async (ya: boolean) => {
        const res = await fetch("/api/admin/audit/bersihkan", {
          method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ hari, konfirmasi: ya }),
        });
        const json = await res.json().catch(() => null);
        if (!res.ok) throw new Error(json?.error ?? "Gagal memangkas log.");
        return Number(json?.jumlah ?? 0);
      };
      const jumlah = await kirim(false);
      if (!jumlah) return toast(`Tidak ada log yang lebih tua dari ${hari} hari.`);
      const ya = await konfirmasi({ judul: "Pangkas log lama?", pesan: `${jumlah} baris lebih tua dari ${hari} hari akan dihapus permanen.`, bahaya: true });
      if (!ya) return;
      toast(`${await kirim(true)} baris dihapus.`);
      setPage(1);
      setTerapan({ ...terapan });
    } catch (e) {
      toast(e instanceof Error ? e.message : "Gagal memangkas log.", { gagal: true });
    } finally {
      setSibuk(false);
    }
  }

  const ubah = (k: keyof typeof filter, v: string) => setFilter({ ...filter, [k]: v });
  const halaman = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return (
    <main className="mx-auto max-w-[90rem] space-y-4 p-4 sm:p-6">
      <JudulHalaman judul="Log Aktivitas" keterangan="Catatan perubahan data oleh pengguna." />

      <form
        className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-3"
        onSubmit={(e) => { e.preventDefault(); setPage(1); setTerapan({ ...filter }); }}
      >
        <label className="text-xs font-medium text-slate-700">Dari
          <input type="date" className={inp} value={filter.dari} onChange={(e) => ubah("dari", e.target.value)} />
        </label>
        <label className="text-xs font-medium text-slate-700">Sampai
          <input type="date" className={inp} value={filter.sampai} onChange={(e) => ubah("sampai", e.target.value)} />
        </label>
        <label className="text-xs font-medium text-slate-700">Pelaku
          <input className={inp} value={filter.pelaku} placeholder="Nama" onChange={(e) => ubah("pelaku", e.target.value)} />
        </label>
        <label className="text-xs font-medium text-slate-700">Kegiatan
          <select className={inp} value={filter.kegiatan_id} onChange={(e) => ubah("kegiatan_id", e.target.value)}>
            <option value="">Semua</option>
            {data?.kegiatan.map((k) => <option key={k.kegiatan_id} value={k.kegiatan_id}>{k.nama_kegiatan}</option>)}
          </select>
        </label>
        <label className="text-xs font-medium text-slate-700">Aksi
          <select className={inp} value={filter.aksi} onChange={(e) => ubah("aksi", e.target.value)}>
            <option value="">Semua</option>
            {DAFTAR_AKSI.map((a) => <option key={a} value={a}>{a}</option>)}
          </select>
        </label>
        <div className="flex flex-wrap items-end gap-2">
          <button type="submit" className="ui-btn ui-btn-utama">Terapkan</button>
          <button type="button" className="ui-btn ui-btn-sekunder" disabled={sibuk} onClick={() => unduh("xlsx")}>Unduh XLSX</button>
          <button type="button" className="ui-btn ui-btn-sekunder" disabled={sibuk} onClick={() => unduh("csv")}>Unduh CSV</button>
        </div>
      </form>

      {galat ? (
        <KeadaanGagal pesan={galat} onCobaLagi={() => setTerapan({ ...terapan })} />
      ) : !data ? (
        <Skeleton baris={6} />
      ) : (
        <>
          <p className="text-sm text-slate-600">{data.total} baris</p>
          <ul className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
            {data.items.map((b) => (
              <li key={b.audit_id} className="p-3 text-sm">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                  <span className="font-medium">{b.nama_user || "(tanpa nama)"}</span>
                  <span className="text-xs text-slate-500">{waktu(b.created_at)}</span>
                </div>
                <div>{b.ringkasan}</div>
                <div className="text-xs text-slate-500">{b.aksi}{b.nama_kegiatan ? ` · ${b.nama_kegiatan}` : ""}</div>
                {b.metadata ? (
                  <details className="mt-1">
                    <summary className="flex min-h-11 cursor-pointer items-center text-xs font-medium text-blue-700 sm:min-h-8">Rincian</summary>
                    <pre className="mt-1 overflow-x-auto rounded bg-slate-50 p-2 text-xs">{JSON.stringify(b.metadata, null, 2)}</pre>
                  </details>
                ) : null}
              </li>
            ))}
            {data.items.length === 0 ? <li className="p-4"><KeadaanKosong>Tidak ada log pada filter ini.</KeadaanKosong></li> : null}
          </ul>
          <div className="flex items-center justify-between text-sm">
            <button type="button" className="ui-btn ui-btn-sekunder" disabled={page <= 1} onClick={() => setPage(page - 1)}>Sebelumnya</button>
            <span>Halaman {page} dari {halaman}</span>
            <button type="button" className="ui-btn ui-btn-sekunder" disabled={page >= halaman} onClick={() => setPage(page + 1)}>Berikutnya</button>
          </div>
        </>
      )}

      <section className="flex flex-wrap items-end gap-2 rounded-xl border border-slate-200 bg-white p-4">
        <label className="text-xs font-medium text-slate-700">Hapus log lebih tua dari (hari, minimal {MIN_HARI_PANGKAS})
          <input type="number" min={MIN_HARI_PANGKAS} className={inp} value={hari} onChange={(e) => setHari(Number(e.target.value))} />
        </label>
        <button type="button" className="ui-btn ui-btn-bahaya" disabled={sibuk} onClick={pangkas}>Pangkas log</button>
        <p className="w-full text-xs text-slate-500">Log yang lebih tua dari {RETENSI_HARI} hari dihapus otomatis. Unduh lebih dulu bila perlu disimpan.</p>
      </section>
    </main>
  );
}
