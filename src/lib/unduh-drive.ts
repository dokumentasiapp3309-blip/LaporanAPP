// Unduh banyak berkas lewat api/berkas (satu iframe tersembunyi per berkas).
export async function unduhDrive(tautan: (string | null)[]) {
  for (const t of new Set(tautan.filter((x): x is string => !!x))) {
    const bingkai = document.createElement("iframe");
    bingkai.hidden = true;
    bingkai.src = `${t}&unduh=1`;
    document.body.appendChild(bingkai);
    setTimeout(() => bingkai.remove(), 60_000);
    await new Promise((r) => setTimeout(r, 800));
  }
}
