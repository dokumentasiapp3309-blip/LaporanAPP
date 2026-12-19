"use client";

import { useCallback, useEffect, useState } from "react";
import { NAMA_STATUS_TUGAS, type StatusTugas } from "@/lib/validators";

/** P4.2 — Surat Tugas mode PER_ORANG (template ST_INDIVIDU): nomor beda per orang. Di tab Tahap 2. */

interface StInfo {
  st_id: string;
  no_surat: string;
  tgl_surat: string;
  mode_cetak: string;
  pdf_url: string | null;
  docx_url: string | null;
}
interface Item {
  tugas_id: string;
  nama: string;
  status_tugas: StatusTugas;
  st: StInfo | null;
}
interface Data {
  hak: { bisaUbah: boolean };
  template_siap: boolean;
  pejabat_default: { user_id: string; nama: string } | null;
  maks_sekali: number;
  users: { user_id: string; nama_lengkap: string; jabatan: string }[];
  items: Item[];
}
interface Hasil {
  berhasil: { tugas_id: string; nama: string }[];
  gagal: { tugas_id: string; nama: string; error: string }[];
  peringatan: string[];
}

const inp = "rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500";

export default function SuratTugasPanel({ kegiatanId, onUbah }: { kegiatanId: string; onUbah?: () => void }) {
  const url = `/api/kegiatan/${kegiatanId}/surat-tugas`;
  const [data, setData] = useState<Data | null>(null);
  const [galatMuat, setGalatMuat] = useState<string | null>(null);
  const [pilih, setPilih] = useState<string[]>([]);
  const [nomor, setNomor] = useState<Record<string, string>>({});
  const [tgl, setTgl] = useState(() => new Date().toISOString().slice(0, 10));
  const [pejabat, setPejabat] = useState("");
  const [pola, setPola] = useState("");
  const [mulai, setMulai] = useState("1");
  const [proses, setProses] = useState(false);
  const [info, setInfo] = useState<string | null>(null);
  const [galat, setGalat] = useState<string | null>(null);
  const [hasil, setHasil] = useState<Hasil | null>(null);

  const muat = useCallback(async () => {
    try {
      const res = await fetch(url, { cache: "no-store" });
      const json = (await res.json().catch(() => null)) as (Data & { error?: string }) | null;
      if (!res.ok || !json) return setGalatMuat(json?.error ?? "Gagal memuat panel surat tugas.");
      setData(json);
      setGalatMuat(null);
      setNomor((n) => {
        const baru = { ...n };
        for (const i of json.items) if (i.st && baru[i.tugas_id] === undefined) baru[i.tugas_id] = i.st.no_surat;
        return baru;
      });
      setPejabat((p) => p || json.pejabat_default?.user_id || "");
      setPilih((p) => (p.length ? p.filter((id) => json.items.some((i) => i.tugas_id === id)) : json.items.filter((i) => !i.st).map((i) => i.tugas_id)));
    } catch {
      setGalatMuat("Gagal terhubung ke server.");
    }
  }, [url]);

  useEffect(() => {
    void muat();
  }, [muat]);

  if (galatMuat) return <p className="mt-3 rounded border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{galatMuat}</p>;
  if (!data) return null;
  if (data.items.length === 0) {
    return data.hak.bisaUbah ? (
      <div className="mt-3 rounded-lg border border-gray-200 bg-white p-4 text-xs text-gray-600 shadow-sm">
        <h2 className="text-base font-semibold text-gray-900">Surat Tugas</h2>
        <p className="mt-1">Belum ada penugasan petugas. Buat penugasan dulu, lalu surat tugas bisa dibuat di sini.</p>
      </div>
    ) : null;
  }

  const bisaUbah = data.hak.bisaUbah;
  const terpilih = new Set(pilih);
  const dapatDipilih = (i: Item) => !i.st || i.st.mode_cetak === "PER_ORANG";
  const dibuatUlang = data.items.filter((i) => terpilih.has(i.tugas_id) && i.st).length;

  function ganti(id: string) {
    setPilih((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  }

  function isiOtomatis() {
    if (!pola.includes("{n}")) return setGalat("Pola nomor harus memuat {n}, mis. B-{n}/33090/KP.01/12/2026.");
    setGalat(null);
    let n = Math.max(0, Math.floor(Number(mulai) || 1));
    const baru = { ...nomor };
    for (const i of data!.items) {
      if (!terpilih.has(i.tugas_id)) continue;
      baru[i.tugas_id] = pola.replace("{n}", String(n++));
    }
    setNomor(baru);
  }

  async function buat() {
    if (!data) return;
    const daftar = data.items.filter((i) => terpilih.has(i.tugas_id));
    const kosong = daftar.find((i) => !(nomor[i.tugas_id] ?? "").trim());
    if (kosong) return setGalat(`Nomor surat ${kosong.nama} belum diisi.`);
    if (!pejabat) return setGalat("Pilih pejabat penandatangan.");
    if (dibuatUlang > 0 && !window.confirm(`${dibuatUlang} surat tugas lama akan diganti (file lama dipindah ke Sampah Drive). Lanjutkan?`)) return;

    setProses(true);
    setGalat(null);
    setHasil(null);
    const gabung: Hasil = { berhasil: [], gagal: [], peringatan: [] };
    try {
      for (let a = 0; a < daftar.length; a += data.maks_sekali) {
        const bagian = daftar.slice(a, a + data.maks_sekali);
        setInfo(`Membuat surat tugas ${Math.min(a + bagian.length, daftar.length)} dari ${daftar.length}…`);
        const res = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            tgl_surat: tgl,
            pejabat_ttd_id: pejabat,
            items: bagian.map((i) => ({ tugas_id: i.tugas_id, no_surat: nomor[i.tugas_id] })),
          }),
        });
        const json = (await res.json().catch(() => null)) as (Partial<Hasil> & { ok?: boolean; error?: string }) | null;
        if (!res.ok || !json || json.error) {
          setGalat(json?.error ?? "Gagal membuat surat tugas.");
          break;
        }
        gabung.berhasil.push(...(json.berhasil ?? []));
        gabung.gagal.push(...(json.gagal ?? []));
        for (const p of json.peringatan ?? []) if (!gabung.peringatan.includes(p)) gabung.peringatan.push(p);
      }
    } catch {
      setGalat("Gagal terhubung ke server.");
    } finally {
      setProses(false);
      setInfo(null);
      setHasil(gabung);
      await muat();
      if (gabung.berhasil.length) onUbah?.();
    }
  }

  return (
    <div className="mt-3 rounded-lg border border-gray-200 bg-white p-4 shadow-sm">
      <h2 className="text-base font-semibold text-gray-900">Surat Tugas (per orang)</h2>
      <p className="mt-1 text-xs text-gray-500">
        Satu surat tugas per petugas dengan nomor berbeda (PDF &amp; DOCX). Hasil disimpan di folder Drive kegiatan, sub-folder Persiapan. Memilih petugas yang sudah punya surat membuatnya ulang.
      </p>

      {bisaUbah && !data.template_siap && (
        <p className="mt-2 rounded border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
          Template ST_INDIVIDU belum diisi Admin (menu Template &amp; Upload).
        </p>
      )}

      {bisaUbah && (
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-gray-700">Tanggal surat</label>
            <input type="date" value={tgl} onChange={(e) => setTgl(e.target.value)} className={`${inp} w-full`} />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-gray-700">Pejabat penandatangan</label>
            <select value={pejabat} onChange={(e) => setPejabat(e.target.value)} className={`${inp} w-full`}>
              <option value="">— pilih —</option>
              {data.users.map((u) => (
                <option key={u.user_id} value={u.user_id}>
                  {u.nama_lengkap}
                  {u.jabatan && u.jabatan !== "-" ? ` — ${u.jabatan}` : ""}
                </option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-medium text-gray-700">Isi nomor otomatis untuk petugas terpilih (pakai {"{n}"} sebagai nomor urut)</label>
            <div className="flex flex-wrap gap-2">
              <input value={pola} onChange={(e) => setPola(e.target.value)} placeholder="B-{n}/33090/KP.01/12/2026" className={`${inp} min-w-0 flex-1`} />
              <input type="number" min={0} value={mulai} onChange={(e) => setMulai(e.target.value)} className={`${inp} w-24`} aria-label="Nomor awal" />
              <button type="button" onClick={isiOtomatis} className="rounded-lg border border-gray-300 px-3 py-2 text-sm hover:bg-gray-50">
                Isi nomor
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-3 text-xs">
        <span className="font-medium text-gray-700">{bisaUbah ? `${pilih.length} petugas dipilih` : `${data.items.length} petugas`}</span>
        {bisaUbah && (
          <>
            <button type="button" onClick={() => setPilih(data.items.filter((i) => !i.st).map((i) => i.tugas_id))} className="text-blue-700 hover:underline">
              Pilih yang belum punya surat
            </button>
            <button type="button" onClick={() => setPilih(data.items.filter(dapatDipilih).map((i) => i.tugas_id))} className="text-blue-700 hover:underline">
              Pilih semua
            </button>
            <button type="button" onClick={() => setPilih([])} className="text-gray-600 hover:underline">
              Kosongkan
            </button>
          </>
        )}
      </div>

      <div className="mt-2 max-h-80 overflow-y-auto rounded-lg border border-gray-200">
        {data.items.map((i) => (
          <div key={i.tugas_id} className="flex flex-wrap items-center gap-2 border-b border-gray-100 px-3 py-2 text-sm last:border-b-0">
            {bisaUbah && <input type="checkbox" checked={terpilih.has(i.tugas_id)} disabled={!dapatDipilih(i)} onChange={() => ganti(i.tugas_id)} />}
            <div className="min-w-0 flex-1 basis-40">
              <div className="truncate font-medium text-gray-900">{i.nama}</div>
              <div className="text-xs text-gray-500">{NAMA_STATUS_TUGAS[i.status_tugas] ?? i.status_tugas}</div>
            </div>
            {bisaUbah && dapatDipilih(i) && (
              <input
                value={nomor[i.tugas_id] ?? ""}
                onChange={(e) => setNomor((n) => ({ ...n, [i.tugas_id]: e.target.value }))}
                placeholder="Nomor surat"
                maxLength={100}
                className={`${inp} w-56 py-1`}
              />
            )}
            <div className="flex items-center gap-2 text-xs">
              {i.st ? (
                <>
                  {!bisaUbah && <span className="text-gray-600">{i.st.no_surat}</span>}
                  {i.st.mode_cetak !== "PER_ORANG" && <span className="text-gray-500">Mode Lampiran</span>}
                  {i.st.pdf_url && (
                    <a href={i.st.pdf_url} target="_blank" rel="noreferrer" className="text-blue-700 hover:underline">
                      PDF
                    </a>
                  )}
                  {i.st.docx_url && (
                    <a href={i.st.docx_url} target="_blank" rel="noreferrer" className="text-blue-700 hover:underline">
                      DOCX
                    </a>
                  )}
                </>
              ) : (
                <span className="text-gray-400">Belum dibuat</span>
              )}
            </div>
          </div>
        ))}
      </div>

      {bisaUbah && (
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => void buat()}
            disabled={proses || !data.template_siap || pilih.length === 0}
            className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {proses ? "Membuat…" : `Buat ${pilih.length} surat tugas`}
          </button>
          {info && <span className="text-xs text-gray-600">{info}</span>}
        </div>
      )}

      {galat && <p className="mt-3 rounded border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{galat}</p>}
      {hasil && (
        <div className="mt-3 space-y-1 text-xs">
          {hasil.berhasil.length > 0 && <p className="rounded border border-green-200 bg-green-50 px-3 py-2 text-green-800">{hasil.berhasil.length} surat tugas berhasil dibuat.</p>}
          {hasil.gagal.map((g) => (
            <p key={g.tugas_id} className="rounded border border-red-200 bg-red-50 px-3 py-2 text-red-700">
              {g.nama}: {g.error}
            </p>
          ))}
          {hasil.peringatan.map((p) => (
            <p key={p} className="rounded border border-amber-200 bg-amber-50 px-3 py-2 text-amber-800">
              {p}
            </p>
          ))}
        </div>
      )}
    </div>
  );
}
