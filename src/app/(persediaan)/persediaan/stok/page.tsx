import StokClient from "./StokClient";

export const metadata = { title: "Stok persediaan" };

// Hak akses dijaga /api/persediaan/stok (wajibPengelola).
export default function HalamanStok() {
  return <StokClient />;
}
