// POST FormData dengan persen unggah. Bentuk hasil meniru fetch (ok, status, json).
export function uploadXhr(url: string, body: FormData, onPersen: (persen: number) => void) {
  return new Promise<{ ok: boolean; status: number; json: () => Promise<unknown> }>((selesai, gagal) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", url);
    // Batas diam, bukan batas total: unggahan lambat yang masih berjalan tidak diputus.
    let timer: ReturnType<typeof setTimeout>;
    let pesanHabis = "";
    const jaga = (ms: number, pesan: string) => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        pesanHabis = pesan;
        xhr.abort();
      }, ms);
    };
    const MACET = "Unggahan macet. Periksa sinyal lalu coba lagi.";
    xhr.upload.onprogress = (e) => {
      jaga(60_000, MACET);
      if (e.lengthComputable) onPersen(Math.round((e.loaded / e.total) * 100));
    };
    xhr.upload.onload = () => {
      onPersen(100);
      jaga(90_000, "Server tidak menjawab. Periksa daftar dulu sebelum mengunggah ulang.");
    };
    xhr.onload = () => {
      clearTimeout(timer);
      selesai({ ok: xhr.status >= 200 && xhr.status < 300, status: xhr.status, json: async () => JSON.parse(xhr.responseText) });
    };
    xhr.onerror = xhr.onabort = () => {
      clearTimeout(timer);
      gagal(pesanHabis ? new Error(pesanHabis) : new TypeError("Jaringan terputus"));
    };
    jaga(60_000, MACET);
    xhr.send(body);
  });
}
