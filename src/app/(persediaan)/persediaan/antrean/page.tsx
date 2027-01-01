import { aksesPersediaan } from "@/lib/persediaan/akses";
import AntreanClient from "./AntreanClient";

export default async function Page() {
  const akses = await aksesPersediaan().catch(() => null);
  if (!akses) return null;
  return akses.pengelola ? <AntreanClient /> : <p className="m-4 text-sm text-slate-700">Halaman ini khusus pengelola persediaan.</p>;
}
