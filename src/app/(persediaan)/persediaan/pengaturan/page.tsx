import { redirect } from "next/navigation";
import { aksesPersediaan } from "@/lib/persediaan/akses";
import PengaturanClient from "./PengaturanClient";

export default async function Page() {
  const akses = await aksesPersediaan().catch(() => null);
  if (akses && !akses.pengelola) redirect("/persediaan");
  return akses ? <PengaturanClient /> : null;
}
