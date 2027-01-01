import type { JenisStatus } from "@/components/ui";

export type StatusOpname = "DRAF" | "SELESAI" | "BATAL";

export const STATUS: Record<StatusOpname, [JenisStatus, string]> = {
  DRAF: ["menunggu", "Draf"],
  SELESAI: ["selesai", "Selesai"],
  BATAL: ["netral", "Batal"],
};
