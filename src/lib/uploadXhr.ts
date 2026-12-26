// POST FormData dengan persen unggah. Bentuk hasil meniru fetch (ok, status, json).
export function uploadXhr(url: string, body: FormData, onPersen: (persen: number) => void) {
  return new Promise<{ ok: boolean; status: number; json: () => Promise<unknown> }>((selesai, gagal) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", url);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onPersen(Math.round((e.loaded / e.total) * 100));
    };
    xhr.upload.onload = () => onPersen(100);
    xhr.onload = () =>
      selesai({ ok: xhr.status >= 200 && xhr.status < 300, status: xhr.status, json: async () => JSON.parse(xhr.responseText) });
    xhr.onerror = xhr.onabort = () => gagal(new TypeError("Jaringan terputus"));
    xhr.send(body);
  });
}
