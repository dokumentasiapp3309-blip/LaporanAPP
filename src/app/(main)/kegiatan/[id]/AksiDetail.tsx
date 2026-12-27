"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { konfirmasi, toast } from "@/components/umpan-balik";

/** Kembali ke daftar asal (Kegiatan atau Dashboard), termasuk tab/pencarian/halaman yang terakhir. */
export function TautanKembali() {
  const [href, setHref] = useState("/kegiatan");
  useEffect(() => {
    try {
      const asal = sessionStorage.getItem("asal-kegiatan");
      if (asal?.startsWith("/") && !asal.startsWith("//")) setHref(asal);
    } catch {
      /* penyimpanan tidak tersedia: pakai /kegiatan */
    }
  }, []);
  return (
    <Link href={href} className="text-sm text-blue-700 hover:underline">
      ← Kembali
    </Link>
  );
}

/** Khusus Admin (server memeriksa ulang). */
export function TombolBatalArsip({ kegiatanId }: { kegiatanId: string }) {
  const [sibuk, setSibuk] = useState(false);
  async function batal() {
    if (!(await konfirmasi({ judul: "Batalkan arsip?", pesan: "Kegiatan bisa diubah lagi dengan status SELESAI." }))) return;
    setSibuk(true);
    try {
      const r = await fetch(`/api/kegiatan/${kegiatanId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ aksi: "BATAL_ARSIP" }),
      });
      const j = (await r.json().catch(() => null)) as { error?: string } | null;
      if (r.ok) return window.location.reload();
      toast(j?.error ?? "Gagal membatalkan arsip.", { gagal: true });
    } catch {
      toast("Gagal terhubung ke server.", { gagal: true });
    }
    setSibuk(false);
  }
  return (
    <button type="button" disabled={sibuk} onClick={() => void batal()} className="mt-2 min-h-11 rounded-lg border border-amber-300 bg-white px-3 text-sm font-medium text-amber-800 disabled:opacity-50">
      {sibuk ? "Memproses…" : "Batalkan arsip"}
    </button>
  );
}
