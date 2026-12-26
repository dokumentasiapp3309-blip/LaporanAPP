"use client";

import { useEffect, useState } from "react";
import MonitoringKegiatanClient from "./MonitoringKegiatanClient";
import MonitoringUpdatingClient from "./MonitoringUpdatingClient";

/** 12.2c — Pilihan tab di halaman monitoring kegiatan yang memakai updating. `?tab=updating` membuka tab updating. */
export default function MonitoringPilihan({ kegiatanId, namaKegiatan }: { kegiatanId: string; namaKegiatan: string }) {
  const [tab, setTab] = useState<"pendataan" | "updating">("pendataan");

  // Dibaca setelah mount agar tidak beda dengan HTML server.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("tab") === "updating") setTab("updating");
  }, []);

  return (
    <div className="space-y-4">
      <div className="flex gap-1 border-b border-gray-200" role="tablist" aria-label="Jenis monitoring">
        {(["pendataan", "updating"] as const).map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
            className={`min-h-11 rounded-t-lg border-b-2 px-3.5 py-2.5 text-sm font-medium ${tab === t ? "border-blue-600 bg-blue-50/60 text-blue-700" : "border-transparent text-gray-600 hover:bg-gray-50"}`}
          >
            {t === "updating" ? "Updating SLS" : "Pendataan lapangan"}
          </button>
        ))}
      </div>
      {tab === "updating" ? <MonitoringUpdatingClient kegiatanId={kegiatanId} namaKegiatan={namaKegiatan} /> : <MonitoringKegiatanClient kegiatanId={kegiatanId} />}
    </div>
  );
}
