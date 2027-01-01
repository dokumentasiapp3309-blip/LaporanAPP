import HapusClient from "./HapusClient";

export const metadata = { title: "Penghapusan rusak/usang" };

// Hak akses dijaga /api/persediaan/hapus-rusak (wajibPengelola).
export default function HalamanHapus() {
  return <HapusClient />;
}
