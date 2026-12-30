import { Suspense } from "react";
import { JudulHalaman } from "@/components/ui";
import MonitoringTab from "../kegiatan/MonitoringTab";

/**
 * UI.6 — /monitoring: ketercapaian pendataan lapangan per Ketua Tim.
 * Login & hak desktop dijaga (main)/layout.tsx; cakupan data dijaga GET /api/kegiatan/monitoring (RL.2).
 */
export default function MonitoringPage() {
  return (
    <main className="mx-auto max-w-[90rem] space-y-4 p-4 sm:p-6">
      <JudulHalaman judul="Monitoring" keterangan="Ketercapaian pendataan lapangan per Ketua Tim." />
      <Suspense fallback={<div className="h-40 animate-pulse rounded-lg bg-slate-200" />}>
        <MonitoringTab />
      </Suspense>
    </main>
  );
}
