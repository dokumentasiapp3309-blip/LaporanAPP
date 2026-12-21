"use client";

import { useCallback, useEffect, useState } from "react";
import { NAMA_STATUS_TUGAS, type StatusTugas } from "@/lib/validators";

/**
 * P4.2 — Surat Tugas mode PER_ORANG (template ST_INDIVIDU): nomor beda per orang.
 * P4.3 — Surat Tugas mode LAMPIRAN (template ST_LAMPIRAN): satu ST per status tugas, nomor beda per kategori.
 * Di tab Tahap 2.
 */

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
interface Kelompok {
  status_tugas: StatusTugas;
  jumlah: number;
  nama: string[];
  belum_masuk: number;
  per_orang: number;
  st: StInfo | null;
}
interface Data {
  hak: { bisaUbah: boolean };
  template_siap: boolean;
  template_lampiran_siap: boolean;
  pejabat_default: { user_id: string; nama: string } | null;
  maks_sekali: number;
  users: { user_id: string; nama_lengkap: string; jabatan: string }[];
  items: Item[];
  kelompok: Kelompok[];
}
interface Hasil {
  berhasil: { tugas_id?: string; kunci?: string; nama: string }[];
  gagal: { tugas_id?: string; kunci?: string; nama: string; error: string }[];
  peringatan: string[];
}
type Mode = "PER_ORANG" | "LAMPIRAN";

const CARD = "rounded-xl border border-gray-200 bg-white p-4 sm:p-5 shadow-sm";
const inp =
  "rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 placeholder:text-gray-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20";

function TautanBerkas({ st }: { st: StInfo }) {
  return (
    <>
      {st.pdf_url && (
        <a href={st.pdf_url} target="_blank" rel="noreferrer" className="font-medium text-blue-700 hover:underline">
          PDF
        </a>
      )}
      {st.docx_url && (
        <a href={st.docx_url} target="_blank" rel="noreferrer" className="font-medium text-blue-700 hover:underline">
          DOCX
        </a>
      )}
    </>
  );
}

/** `bisaUbah` (opsional, dari server lewat halaman detail) dikunci DAN dengan `data.hak.bisaUbah` (P5.3g: Viewer hanya-lihat). */
export default function SuratTugasPanel({ kegiatanId, onUbah, bisaUbah: bisaUbahInduk = true }: { kegiatanId: string; onUbah?: () => void; bisaUbah?: boolean }) {
  const url = `/api/kegiatan/${kegiatanId}/surat-tugas`;
  const [data, setData] = useState<Data | null>(null);
  const [galatMuat, setGalatMuat] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>("PER_ORANG");
  const [pilih, setPilih] = useState<string[]>([]);
  const [nomor, setNomor] = useState<Record<string, string>>({});
  const [pilihLamp, setPilihLamp] = useState<string[]>([]);
  const [nomorLamp, setNomorLamp] = useState<Record<string, string>>({});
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
      const kel = json.kelompok ?? [];
      setData({ ...json, kelompok: kel });
      setGalatMuat(null);
      setNomor((n) => {
        const baru = { ...n };
        for (const i of json.items) if (i.st && i.st.mode_cetak === "PER_ORANG" && baru[i.tugas_id] === undefined) baru[i.tugas_id] = i.st.no_surat;
        return baru;
      });
      setNomorLamp((n) => {
        const baru = { ...n };
        for (const k of kel) if (k.st && baru[k.status_tugas] === undefined) baru[k.status_tugas] = k.st.no_surat;
        return baru;
      });
      setPejabat((p) => p || json.pejabat_default?.user_id || "");
      setPilih((p) => (p.length ? p.filter((id) => json.items.some((i) => i.tugas_id === id)) : json.items.filter((i) => !i.st).map((i) => i.tugas_id)));
      setPilihLamp((p) =>
        p.length
          ? p.filter((s) => kel.some((k) => k.status_tugas === s))
          : kel.filter((k) => k.per_orang === 0 && (!k.st || k.belum_masuk > 0)).map((k) => k.status_tugas),
      );
    } catch {
      setGalatMuat("Gagal terhubung ke server.");
    }
  }, [url]);

  useEffect(() => {
    void muat();
  }, [muat]);

  if (galatMuat) return <p className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">{galatMuat}</p>;
  if (!data) return null;
  if (data.items.length === 0) {
    return bisaUbahInduk && data.hak.bisaUbah ? (
      <div className={CARD}>
        <h2 className="text-base font-semibold text-gray-900">Surat Tugas</h2>
        <p className="mt-1 text-xs text-gray-600">Belum ada penugasan petugas. Buat penugasan dulu, lalu surat tugas bisa dibuat di sini.</p>
      </div>
    ) : null;
  }

  const bisaUbah = bisaUbahInduk && data.hak.bisaUbah;
  const lampiran = mode === "LAMPIRAN";
  const terpilih = new Set(pilih);
  const terpilihLamp = new Set(pilihLamp);
  const dapatDipilih = (i: Item) => !i.st || i.st.mode_cetak === "PER_ORANG";
  const dapatDipilihLamp = (k: Kelompok) => k.per_orang === 0;
  const dibuatUlang = data.items.filter((i) => terpilih.has(i.tugas_id) && i.st).length;
  const dibuatUlangLamp = data.kelompok.filter((k) => terpilihLamp.has(k.status_tugas) && k.st).length;

  function ganti(id: string) {
    setPilih((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  }
  function gantiLamp(s: string) {
    setPilihLamp((p) => (p.includes(s) ? p.filter((x) => x !== s) : [...p, s]));
  }

  function isiOtomatis() {
    if (!pola.includes("{n}")) return setGalat("Pola nomor harus memuat {n}, mis. B-{n}/33090/KP.01/12/2026.");
    setGalat(null);
    let n = Math.max(0, Math.floor(Number(mulai) || 1));
    if (lampiran) {
      const baru = { ...nomorLamp };
      for (const k of data!.kelompok) {
        if (!terpilihLamp.has(k.status_tugas)) continue;
        baru[k.status_tugas] = pola.replace("{n}", String(n++));
      }
      setNomorLamp(baru);
      return;
    }
    const baru = { ...nomor };
    for (const i of data!.items) {
      if (!terpilih.has(i.tugas_id)) continue;
      baru[i.tugas_id] = pola.replace("{n}", String(n++));
    }
    setNomor(baru);
  }

  async function selesai(gabung: Hasil) {
    setProses(false);
    setInfo(null);
    setHasil(gabung);
    await muat();
    if (gabung.berhasil.length) onUbah?.();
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
      await selesai(gabung);
    }
  }

  async function buatLampiran() {
    if (!data) return;
    const daftar = data.kelompok.filter((k) => terpilihLamp.has(k.status_tugas));
    const kosong = daftar.find((k) => !(nomorLamp[k.status_tugas] ?? "").trim());
    if (kosong) return setGalat(`Nomor surat ${NAMA_STATUS_TUGAS[kosong.status_tugas]} belum diisi.`);
    if (!pejabat) return setGalat("Pilih pejabat penandatangan.");
    if (dibuatUlangLamp > 0 && !window.confirm(`${dibuatUlangLamp} surat tugas lampiran lama akan diganti (file lama dipindah ke Sampah Drive). Lanjutkan?`)) return;

    setProses(true);
    setGalat(null);
    setHasil(null);
    const gabung: Hasil = { berhasil: [], gagal: [], peringatan: [] };
    try {
      setInfo(`Membuat ${daftar.length} surat tugas lampiran…`);
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "LAMPIRAN",
          tgl_surat: tgl,
          pejabat_ttd_id: pejabat,
          items: daftar.map((k) => ({ status_tugas: k.status_tugas, no_surat: nomorLamp[k.status_tugas] })),
        }),
      });
      const json = (await res.json().catch(() => null)) as (Partial<Hasil> & { ok?: boolean; error?: string }) | null;
      if (!res.ok || !json || json.error) {
        setGalat(json?.error ?? "Gagal membuat surat tugas.");
      } else {
        gabung.berhasil.push(...(json.berhasil ?? []));
        gabung.gagal.push(...(json.gagal ?? []));
        gabung.peringatan.push(...(json.peringatan ?? []));
      }
    } catch {
      setGalat("Gagal terhubung ke server.");
    } finally {
      await selesai(gabung);
    }
  }

  const templateSiap = lampiran ? data.template_lampiran_siap : data.template_siap;
  const kodeTemplate = lampiran ? "ST_LAMPIRAN" : "ST_INDIVIDU";

  return (
    <div className={CARD}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-gray-900">Surat Tugas</h2>
        {!bisaUbah && (
          <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
            Hanya-lihat
          </span>
        )}
      </div>

      <div className="mt-3 inline-flex rounded-lg border border-gray-200 bg-gray-50 p-1 text-sm" role="tablist" aria-label="Mode surat tugas">
        {(["PER_ORANG", "LAMPIRAN"] as const).map((m) => (
          <button
            key={m}
            type="button"
            role="tab"
            aria-selected={mode === m}
            onClick={() => {
              setMode(m);
              setGalat(null);
              setHasil(null);
            }}
            className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors ${
              mode === m ? "bg-blue-600 text-white shadow-sm" : "text-gray-700 hover:bg-white hover:text-gray-900"
            }`}
          >
            {m === "PER_ORANG" ? "Per orang" : "Lampiran"}
          </button>
        ))}
      </div>

      <p className="mt-2.5 text-xs leading-relaxed text-gray-500">
        {lampiran
          ? "Satu surat tugas per status tugas (Pendataan / Pengawasan / Supervisi) dengan nomor berbeda per kategori; semua petugas berstatus itu dicantumkan di tabel lampiran (PDF & DOCX). Memilih kelompok yang sudah punya surat membuatnya ulang dengan daftar petugas terbaru."
          : "Satu surat tugas per petugas dengan nomor berbeda (PDF & DOCX). Memilih petugas yang sudah punya surat membuatnya ulang."}{" "}
        Hasil disimpan di folder Drive kegiatan, sub-folder Persiapan.
      </p>

      {bisaUbah && !templateSiap && (
        <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
          Template {kodeTemplate} belum diisi Admin (menu Template &amp; Upload).
        </p>
      )}

      {bisaUbah && (
        <div className="mt-3 grid gap-3 rounded-lg border border-gray-200 bg-gray-50 p-3 sm:grid-cols-2">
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
            <label className="mb-1 block text-xs font-medium text-gray-700">
              Isi nomor otomatis untuk {lampiran ? "kelompok" : "petugas"} terpilih (pakai {"{n}"} sebagai nomor urut)
            </label>
            <div className="flex flex-wrap gap-2">
              <input value={pola} onChange={(e) => setPola(e.target.value)} placeholder="B-{n}/33090/KP.01/12/2026" className={`${inp} min-w-0 flex-1`} />
              <input type="number" min={0} value={mulai} onChange={(e) => setMulai(e.target.value)} className={`${inp} w-24`} aria-label="Nomor awal" />
              <button
                type="button"
                onClick={isiOtomatis}
                className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
              >
                Isi nomor
              </button>
            </div>
          </div>
        </div>
      )}

      {!lampiran && (
        <>
          <div className="mt-3 flex flex-wrap items-center gap-3 text-xs">
            <span className="font-medium text-gray-700">{bisaUbah ? `${pilih.length} petugas dipilih` : `${data.items.length} petugas`}</span>
            {bisaUbah && (
              <>
                <button type="button" onClick={() => setPilih(data.items.filter((i) => !i.st).map((i) => i.tugas_id))} className="font-medium text-blue-700 hover:underline">
                  Pilih yang belum punya surat
                </button>
                <button type="button" onClick={() => setPilih(data.items.filter(dapatDipilih).map((i) => i.tugas_id))} className="font-medium text-blue-700 hover:underline">
                  Pilih semua
                </button>
                <button type="button" onClick={() => setPilih([])} className="text-gray-600 hover:underline">
                  Kosongkan
                </button>
              </>
            )}
          </div>

          <div className="mt-2 max-h-80 overflow-y-auto rounded-lg border border-gray-200 divide-y divide-gray-100">
            {data.items.map((i) => (
              <div key={i.tugas_id} className="flex flex-wrap items-center gap-2.5 px-3 py-2.5 text-sm hover:bg-gray-50/50">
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
                    className={`${inp} w-56 py-1.5`}
                  />
                )}
                <div className="flex items-center gap-2 text-xs">
                  {i.st ? (
                    <>
                      {!bisaUbah && <span className="text-gray-600">{i.st.no_surat}</span>}
                      {i.st.mode_cetak !== "PER_ORANG" && <span className="rounded bg-gray-100 px-1.5 py-0.5 text-gray-500">Mode Lampiran</span>}
                      <TautanBerkas st={i.st} />
                    </>
                  ) : (
                    <span className="text-gray-400">Belum dibuat</span>
                  )}
                </div>
              </div>
            ))}
          </div>

          {bisaUbah && (
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => void buat()}
                disabled={proses || !data.template_siap || pilih.length === 0}
                className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {proses ? "Membuat…" : `Buat ${pilih.length} surat tugas`}
              </button>
              {info && <span className="text-xs text-gray-600">{info}</span>}
            </div>
          )}
        </>
      )}

      {lampiran && (
        <>
          <div className="mt-3 flex flex-wrap items-center gap-3 text-xs">
            <span className="font-medium text-gray-700">{bisaUbah ? `${pilihLamp.length} kelompok dipilih` : `${data.kelompok.length} kelompok`}</span>
            {bisaUbah && (
              <>
                <button
                  type="button"
                  onClick={() => setPilihLamp(data.kelompok.filter((k) => dapatDipilihLamp(k) && (!k.st || k.belum_masuk > 0)).map((k) => k.status_tugas))}
                  className="font-medium text-blue-700 hover:underline"
                >
                  Pilih yang belum lengkap
                </button>
                <button type="button" onClick={() => setPilihLamp(data.kelompok.filter(dapatDipilihLamp).map((k) => k.status_tugas))} className="font-medium text-blue-700 hover:underline">
                  Pilih semua
                </button>
                <button type="button" onClick={() => setPilihLamp([])} className="text-gray-600 hover:underline">
                  Kosongkan
                </button>
              </>
            )}
          </div>

          <div className="mt-2 rounded-lg border border-gray-200 divide-y divide-gray-100">
            {data.kelompok.map((k) => (
              <div key={k.status_tugas} className="flex flex-wrap items-center gap-2.5 px-3 py-2.5 text-sm hover:bg-gray-50/50">
                {bisaUbah && (
                  <input type="checkbox" checked={terpilihLamp.has(k.status_tugas)} disabled={!dapatDipilihLamp(k)} onChange={() => gantiLamp(k.status_tugas)} />
                )}
                <div className="min-w-0 flex-1 basis-48">
                  <div className="font-medium text-gray-900">
                    {NAMA_STATUS_TUGAS[k.status_tugas]} <span className="font-normal text-gray-500">· {k.jumlah} petugas</span>
                  </div>
                  <div className="truncate text-xs text-gray-500" title={k.nama.join(", ")}>
                    {k.nama.slice(0, 4).join(", ")}
                    {k.nama.length > 4 ? `, +${k.nama.length - 4} lainnya` : ""}
                  </div>
                  {k.per_orang > 0 && (
                    <div className="mt-0.5 text-xs text-amber-700">{k.per_orang} petugas sudah punya surat per orang; tidak bisa dicampur dengan Lampiran.</div>
                  )}
                  {k.st && k.belum_masuk > 0 && k.per_orang === 0 && (
                    <div className="mt-0.5 text-xs text-amber-700">{k.belum_masuk} petugas belum tercantum di lampiran; buat ulang agar masuk.</div>
                  )}
                </div>
                {bisaUbah && dapatDipilihLamp(k) && (
                  <input
                    value={nomorLamp[k.status_tugas] ?? ""}
                    onChange={(e) => setNomorLamp((n) => ({ ...n, [k.status_tugas]: e.target.value }))}
                    placeholder="Nomor surat"
                    maxLength={100}
                    className={`${inp} w-56 py-1.5`}
                  />
                )}
                <div className="flex items-center gap-2 text-xs">
                  {k.st ? (
                    <>
                      {!bisaUbah && <span className="text-gray-600">{k.st.no_surat}</span>}
                      <TautanBerkas st={k.st} />
                    </>
                  ) : (
                    <span className="text-gray-400">Belum dibuat</span>
                  )}
                </div>
              </div>
            ))}
          </div>

          {bisaUbah && (
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => void buatLampiran()}
                disabled={proses || !data.template_lampiran_siap || pilihLamp.length === 0}
                className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {proses ? "Membuat…" : `Buat ${pilihLamp.length} surat tugas lampiran`}
              </button>
              {info && <span className="text-xs text-gray-600">{info}</span>}
            </div>
          )}
        </>
      )}

      {galat && <p className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{galat}</p>}
      {hasil && (
        <div className="mt-3 space-y-1.5 text-xs">
          {hasil.berhasil.length > 0 && <p className="rounded-lg border border-green-200 bg-green-50 px-3 py-2 text-green-800">{hasil.berhasil.length} surat tugas berhasil dibuat.</p>}
          {hasil.gagal.map((g, idx) => (
            <p key={g.kunci ?? g.tugas_id ?? idx} className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-red-700">
              {g.nama}: {g.error}
            </p>
          ))}
          {hasil.peringatan.map((p) => (
            <p key={p} className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-amber-800">
              {p}
            </p>
          ))}
        </div>
      )}
    </div>
  );
}