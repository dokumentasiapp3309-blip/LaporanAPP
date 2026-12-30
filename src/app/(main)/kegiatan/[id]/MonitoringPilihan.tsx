"use client";

import { useEffect, useState } from "react";
import MonitoringKegiatanClient from "./MonitoringKegiatanClient";
import MonitoringUpdatingClient from "./MonitoringUpdatingClient";
import { TabHalaman } from "@/components/ui";

/** 12.2c — Pilihan tab di halaman monitoring kegiatan yang memakai updating. `?tab=updating` membuka tab updating. */
export default function MonitoringPilihan({ kegiatanId, namaKegiatan }: { kegiatanId: string; namaKegiatan: string }) {
  const [tab, setTab] = useState<"pendataan" | "updating">("pendataan");

  // Dibaca setelah mount agar tidak beda dengan HTML server.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("tab") === "updating") setTab("updating");
  }, []);

  return (
    <div className="space-y-4">
      <TabHalaman
        tab={[
          { id: "pendataan", nama: "Pendataan lapangan" },
          { id: "updating", nama: "Updating SLS" },
        ]}
        aktif={tab}
        onPilih={(id) => setTab(id as "pendataan" | "updating")}
      />
      {tab === "updating" ? <MonitoringUpdatingClient kegiatanId={kegiatanId} namaKegiatan={namaKegiatan} /> : <MonitoringKegiatanClient kegiatanId={kegiatanId} />}
    </div>
  );
}
