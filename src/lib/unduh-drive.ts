// Unduh banyak berkas langsung dari Google Drive (satu iframe tersembunyi per berkas).
export async function unduhDrive(tautan: (string | null)[]) {
  const ids = [...new Set(tautan.map((t) => t?.match(/\/d\/([^/?]+)|[?&]id=([^&]+)/)).map((m) => m?.[1] ?? m?.[2]).filter((id): id is string => !!id))];
  for (const id of ids) {
    const bingkai = document.createElement("iframe");
    bingkai.hidden = true;
    bingkai.src = `https://drive.google.com/uc?export=download&id=${encodeURIComponent(id)}`;
    document.body.appendChild(bingkai);
    setTimeout(() => bingkai.remove(), 60_000);
    await new Promise((r) => setTimeout(r, 800));
  }
}
