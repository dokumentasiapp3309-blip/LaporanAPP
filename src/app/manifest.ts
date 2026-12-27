import type { MetadataRoute } from "next";
import { NAMA_APLIKASI } from "@/components/Logo";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: NAMA_APLIKASI,
    short_name: NAMA_APLIKASI,
    start_url: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#2563eb",
    icons: [
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml" },
      { src: "/apple-icon.png", sizes: "180x180", type: "image/png" },
    ],
  };
}
