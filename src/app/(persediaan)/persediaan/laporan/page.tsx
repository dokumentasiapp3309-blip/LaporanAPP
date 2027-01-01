import { aksesPersediaan } from "@/lib/persediaan/akses";
import LaporanClient from "./LaporanClient";

export default async function Page() {
  const akses = await aksesPersediaan().catch(() => null);
  if (!akses) return null;
  return akses.pengelola ? <LaporanClient /> : <p className="m-4 text-sm text-slate-700">Halaman ini khusus pengelola persediaan.</p>;
}
