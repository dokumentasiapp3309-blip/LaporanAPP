import type { Metadata } from "next";
import "./globals.css";
import { KEPANJANGAN, NAMA_APLIKASI } from "@/components/Logo";

export const metadata: Metadata = {
  title: NAMA_APLIKASI,
  description: `${NAMA_APLIKASI}: ${KEPANJANGAN}`,
  applicationName: NAMA_APLIKASI,
  appleWebApp: { title: NAMA_APLIKASI },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="id">
      <body>{children}</body>
    </html>
  );
}