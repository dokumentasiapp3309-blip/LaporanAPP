import MasukClient from "./MasukClient";

export const metadata = { title: "Stok masuk" };

// Hak akses dijaga /api/persediaan/stok/nota (wajibPengelola).
export default function HalamanStokMasuk() {
  return <MasukClient />;
}
