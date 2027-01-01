import { aksesPersediaan } from "@/lib/persediaan/akses";
import KatalogClient from "./KatalogClient";

export default async function Page({ searchParams }: { searchParams: Promise<{ ubah?: string | string[] }> }) {
  const { ubah } = await searchParams;
  const id = typeof ubah === "string" ? ubah : undefined;
  const akses = await aksesPersediaan().catch(() => null);
  return akses ? <KatalogClient key={id ?? "baru"} pengelola={akses.pengelola} ubah={id} /> : null;
}
