import { Suspense } from "react";
import MonitoringTab from "../kegiatan/MonitoringTab";

/**
 * UI.6 — /monitoring: ketercapaian pendataan lapangan per Ketua Tim.
 * Login & hak desktop dijaga (main)/layout.tsx; cakupan data dijaga GET /api/kegiatan/monitoring (RL.2).
 */
export default function MonitoringPage() {
  return (
    <main className="mx-auto max-w-6xl space-y-4 p-4 sm:p-6">
      <header>
        <h1 className="text-xl font-semibold text-gray-900">Monitoring</h1>
        <p className="mt-1 text-sm text-gray-600">Ketercapaian pendataan lapangan per Ketua Tim.</p>
      </header>
      <Suspense fallback={<div className="h-40 animate-pulse rounded-lg border border-gray-200 bg-white shadow-sm" />}>
        <MonitoringTab />
      </Suspense>
    </main>
  );
}
