"use client";

import { useCallback, useEffect, useState } from "react";
import { Sibuk, Skeleton, konfirmasi, toast } from "@/components/umpan-balik";
import { LABEL_STATUS_UPDATING, STATUS_UPDATING, type StatusUpdating } from "@/lib/updating";
import { IkonStatus } from "@/components/ui";

/**
 * 12.3 — SLS updating milik petugas (HP): tombol status Belum / Sedang didata / Selesai.
 * Tidak tampil bila updating tidak aktif atau petugas tidak memegang SLS.
 */

interface Item {
  id_sub_sls: string;
  nama_sls: string;
  nama_desa: string;
  nama_kec: string;
  status: StatusUpdating;
  milik: boolean;
  bisa_ubah: boolean;
}

const AKTIF: Record<StatusUpdating, string> = {
  BELUM: "bg-slate-600 text-white",
  SEDANG: "bg-amber-500 text-white",
  SELESAI: "bg-emerald-600 text-white",
};

export default function PetugasUpdating({ kegiatanId }: { kegiatanId: string }) {
  const url = `/api/kegiatan/${kegiatanId}/updating`;
  const [items, setItems] = useState<Item[]>([]);
  const [galat, setGalat] = useState("");
  const [sibuk, setSibuk] = useState<string | null>(null);
  const [buka, setBuka] = useState<boolean | null>(null);
  const [memuat, setMemuat] = useState(true);

  const muat = useCallback(async () => {
    try {
      const res = await fetch(url, { cache: "no-store" });
      // 403/404/409: tidak punya SLS atau updating tidak aktif -> blok tidak ditampilkan.
      if ([403, 404, 409].includes(res.status)) return setItems([]);
      const j = (await res.json().catch(() => null)) as { items?: Item[]; error?: string } | null;
      if (!res.ok || !j?.items) return setGalat(j?.error ?? "Gagal memuat SLS updating.");
      setItems(j.items.filter((x) => x.milik));
      setGalat("");
    } catch {
      setGalat("Gagal memuat SLS updating. Periksa koneksi Anda.");
    } finally {
      setMemuat(false);
    }
  }, [url]);

  useEffect(() => {
    void muat();
  }, [muat]);

  async function ubah(x: Item, status: StatusUpdating) {
    if (status === x.status) return;
    // Selesai dipakai sebagai tanda sampel siap; minta konfirmasi sebelum ditetapkan maupun dibatalkan.
    const nama = x.nama_sls || x.id_sub_sls;
    if (status === "SELESAI" && !(await konfirmasi({ judul: `Tandai "${nama}" selesai didata?`, labelYa: "Tandai selesai" }))) return;
    if (x.status === "SELESAI" && !(await konfirmasi({ judul: `"${nama}" sudah Selesai. Ubah ke ${LABEL_STATUS_UPDATING[status]}?`, labelYa: "Ubah", bahaya: true }))) return;
    setSibuk(x.id_sub_sls);
    setGalat("");
    let pesan = "";
    try {
      const res = await fetch(url, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id_sub_sls: x.id_sub_sls, status }) });
      const j = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!res.ok || !j?.ok) pesan = j?.error ?? "Status gagal disimpan.";
    } catch {
      pesan = "Status gagal disimpan. Periksa koneksi lalu coba lagi.";
    }
    if (pesan) {
      // Muat ulang hanya bila gagal: pembagian bisa saja sudah dipindah pengelola.
      await muat();
      toast(`${nama}: ${pesan}`, { gagal: true });
    } else {
      setItems((lama) => lama.map((i) => (i.id_sub_sls === x.id_sub_sls ? { ...i, status } : i)));
      toast(`${nama}: ${LABEL_STATUS_UPDATING[status]}.`);
    }
    setSibuk(null);
  }

  if (memuat) return <Skeleton baris={1} />;
  if (!items.length) return galat ? <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{galat}</p> : null;

  const selesai = items.filter((x) => x.status === "SELESAI").length;
  const terbuka = buka ?? selesai < items.length;
  const urut = [...items].sort(
    (a, b) => a.nama_kec.localeCompare(b.nama_kec, "id") || a.nama_desa.localeCompare(b.nama_desa, "id") || a.id_sub_sls.localeCompare(b.id_sub_sls),
  );

  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <button type="button" aria-expanded={terbuka} onClick={() => setBuka(!terbuka)} className="flex w-full items-center justify-between gap-3 px-3.5 py-3 text-left">
        <span>
          <span className="block text-sm font-semibold text-slate-900">SLS Updating</span>
          <span className="block text-xs text-slate-500">
            {selesai} / {items.length} selesai
          </span>
        </span>
        <span className={`text-slate-400 transition-transform ${terbuka ? "rotate-90" : ""}`} aria-hidden="true">
          ›
        </span>
      </button>

      {galat && <p role="alert" className="mx-3.5 mb-2 rounded-lg bg-red-50 p-2 text-xs text-red-700">{galat}</p>}

      {terbuka && (
        <ul className="divide-y divide-slate-100 border-t border-slate-100">
          {urut.map((x) => (
            <li key={x.id_sub_sls} className="px-3.5 py-2.5">
              <p className="text-sm font-semibold text-slate-900">{x.nama_sls || x.id_sub_sls}</p>
              <p className="text-xs text-slate-500">
                {[x.nama_desa, x.nama_kec].filter(Boolean).join(", ")} · {x.id_sub_sls}
              </p>
              <div className="mt-2 grid grid-cols-3 gap-1" role="group" aria-label={`Status ${x.nama_sls || x.id_sub_sls}`}>
                {STATUS_UPDATING.map((s) => (
                  <button
                    key={s}
                    type="button"
                    aria-pressed={x.status === s}
                    disabled={!x.bisa_ubah || sibuk !== null}
                    onClick={() => void ubah(x, s)}
                    className={`inline-flex min-h-11 items-center justify-center gap-1 rounded-lg px-1 text-xs font-semibold disabled:opacity-60 ${x.status === s ? AKTIF[s] : "border border-slate-300 bg-white text-slate-600"}`}
                  >
                    {x.status === s && <IkonStatus jenis={s === "SELESAI" ? "selesai" : s === "SEDANG" ? "menunggu" : "belum"} />}
                    {sibuk === x.id_sub_sls && x.status !== s ? <Sibuk>…</Sibuk> : LABEL_STATUS_UPDATING[s]}
                  </button>
                ))}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
