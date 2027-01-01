import { aksesPersediaan } from "@/lib/persediaan/akses";
import RiwayatClient from "./RiwayatClient";

export default async function Page() {
  const akses = await aksesPersediaan().catch(() => null);
  return akses ? <RiwayatClient /> : null;
}
