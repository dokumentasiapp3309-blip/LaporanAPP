import { aksesPersediaan } from "@/lib/persediaan/akses";
import IsiClient from "./IsiClient";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const akses = await aksesPersediaan().catch(() => null);
  if (!akses) return null;
  const { id } = await params;
  return akses.pengelola ? <IsiClient id={id} /> : <p className="m-4 text-sm text-slate-700">Halaman ini khusus pengelola persediaan.</p>;
}
