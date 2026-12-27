// Unduh banyak berkas lewat api/berkas (satu iframe tersembunyi per berkas).
import { toast } from "@/components/umpan-balik";

export async function unduhDrive(tautan: (string | null)[]) {
  let dilaporkan = false;
  for (const t of new Set(tautan.filter((x): x is string => !!x))) {
    const bingkai = document.createElement("iframe");
    bingkai.hidden = true;
    bingkai.src = `${t}&unduh=1`;
    // Unduhan yang berhasil tidak mengisi bingkai; isi teks berarti server membalas galat.
    bingkai.onload = () => {
      if (dilaporkan || !bingkai.contentDocument?.body?.textContent?.trim()) return;
      dilaporkan = true;
      toast("Ada berkas yang gagal diunduh. Coba lagi.", { gagal: true });
    };
    document.body.appendChild(bingkai);
    setTimeout(() => bingkai.remove(), 60_000);
    await new Promise((r) => setTimeout(r, 800));
  }
}
