import { redirect } from "next/navigation";

// middleware.ts sudah mengarahkan "/" sesuai sesi; ini hanya cadangan.
export default function Beranda() {
  redirect("/login");
}
