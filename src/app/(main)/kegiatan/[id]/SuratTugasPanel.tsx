"use client";

import { useCallback, useEffect, useRef, useState } from "react";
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
  status_pegawai: string | null;
  st: StInfo | null;
}
interface Kelompok {
  kunci: string;
  jenis: string;
  nama_kelompok: string;
  konflik: number;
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
  kelompok_gabung: Kelompok[];
}
interface Hasil {
  berhasil: { tugas_id?: string; kunci?: string; nama: string }[];
  gagal: { tugas_id?: string; kunci?: string; nama: string; error: string }[];
  peringatan: string[];
}
type Mode = "PER_ORANG" | "LAMPIRAN";

const dapatDipilih = (i: Item) => !i.st || i.st.mode_cetak === "PER_ORANG";
const dapatDipilihLamp = (k: Kelompok) => k.per_orang === 0 && k.konflik === 0;
const bawaanOrang = (items: Item[]) => items.filter((i) => !i.st).map((i) => i.tugas_id);
const bawaanLamp = (kel: Kelompok[]) =>
  kel.filter((k) => dapatDipilihLamp(k) && (!k.st || k.belum_masuk > 0)).map((k) => k.kunci);
const aktifDari = (d: Pick<Data, "kelompok" | "kelompok_gabung">, gabung: boolean) => (gabung ? d.kelompok_gabung : d.kelompok);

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
export default function SuratTugasPanel({ kegiatanId, onUbah, bisaUbah: bisaUbahInduk = true, versi = 0 }: { kegiatanId: string; onUbah?: () => void; bisaUbah?: boolean; versi?: number }) {
  const url = `/api/kegiatan/${kegiatanId}/surat-tugas`;
  const [data, setData] = useState<Data | null>(null);
  const [galatMuat, setGalatMuat] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>("PER_ORANG");
  const [pilih, setPilih] = useState<string[]>([]);
  const [nomor, setNomor] = useState<Record<string, string>>({});
  const [pilihLamp, setPilihLamp] = useState<string[]>([]);
  const [nomorLamp, setNomorLamp] = useState<Record<string, string>>({});
  const [gabung, setGabung] = useState(false);
  const gabungRef = useRef(false);
  const [tgl, setTgl] = useState(() => new Date().toISOString().slice(0, 10));
  const [pejabat, setPejabat] = useState("");
  const [pola, setPola] = useState("");
  const [mulai, setMulai] = useState("1");
  const [proses, setProses] = useState(false);
  const [info, setInfo] = useState<string | null>(null);
  const [galat, setGalat] = useState<string | null>(null);
  const [hasil, setHasil] = useState<Hasil | null>(null);

  // false = muat berikutnya mengisi centang bawaan; true = hanya membuang centang yang tidak berlaku lagi.
  const sudahAwal = useRef(false);
  const [saringTugas, setSaringTugas] = useState("");
  const [saringPegawai, setSaringPegawai] = useState("");

  const muat = useCallback(async () => {
    try {
      const res = await fetch(url, { cache: "no-store" });
      const json = (await res.json().catch(() => null)) as (Data & { error?: string }) | null;
      if (!res.ok || !json) return setGalatMuat(json?.error ?? "Gagal memuat panel surat tugas.");
      const kel = json.kelompok ?? [];
      const kelG = json.kelompok_gabung ?? [];
      setData({ ...json, kelompok: kel, kelompok_gabung: kelG });
      const aktif = gabungRef.current ? kelG : kel;
      const semua = [...kel, ...kelG];
      setGalatMuat(null);
      setNomor((n) => {
        const baru = { ...n };
        for (const i of json.items) if (i.st && i.st.mode_cetak === "PER_ORANG" && baru[i.tugas_id] === undefined) baru[i.tugas_id] = i.st.no_surat;
        return baru;
      });
      setNomorLamp((n) => {
        const baru = { ...n };
        for (const k of semua) if (k.st && baru[k.kunci] === undefined) baru[k.kunci] = k.st.no_surat;
        return baru;
      });
      setPejabat((p) => p || json.pejabat_default?.user_id || "");
      const awal = !sudahAwal.current;
      sudahAwal.current = true;
      setPilih((p) => (awal ? bawaanOrang(json.items) : p.filter((id) => json.items.some((i) => i.tugas_id === id && dapatDipilih(i)))));
      setPilihLamp((p) => (awal ? bawaanLamp(aktif) : p.filter((s) => aktif.some((k) => k.kunci === s && dapatDipilihLamp(k)))));
    } catch {
      setGalatMuat("Gagal terhubung ke server.");
    }
  }, [url]);

  // `versi` naik saat penugasan berubah: muat ulang dan isi lagi centang bawaan.
  useEffect(() => {
    sudahAwal.current = false;
    void muat();
  }, [muat, versi]);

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
  // Saringan mode Per orang. Yang diproses hanya petugas tercentang DAN sedang tampil.
  const tampil = data.items.filter((i) => (!saringTugas || i.status_tugas === saringTugas) && (!saringPegawai || i.status_pegawai === saringPegawai));
  const terpilihTampil = tampil.filter((i) => terpilih.has(i.tugas_id));
  const dibuatUlang = terpilihTampil.filter((i) => i.st).length;
  const aktifLamp = aktifDari(data, gabung);
  const dibuatUlangLamp = aktifLamp.filter((k) => terpilihLamp.has(k.kunci) && k.st).length;

  function ganti(id: string) {
    setPilih((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  }
  function gantiLamp(s: string) {
    setPilihLamp((p) => (p.includes(s) ? p.filter((x) => x !== s) : [...p, s]));
  }

  /** Ganti mode: centang kembali ke bawaan dan data dimuat ulang dari server. */
  function gantiMode(m: Mode) {
    if (m === mode) return;
    setMode(m);
    setGalat(null);
    setHasil(null);
    setPilih(bawaanOrang(data!.items));
    setPilihLamp(bawaanLamp(aktifDari(data!, gabung)));
    sudahAwal.current = false;
    void muat();
  }

  /** Ganti pola Lampiran (pisah Mitra/ASN <-> gabung): daftar & centang bawaan mengikuti pola baru. */
  function gantiGabung(g: boolean) {
    if (g === gabung) return;
    gabungRef.current = g;
    setGabung(g);
    setGalat(null);
    setHasil(null);
    setPilihLamp(bawaanLamp(aktifDari(data!, g)));
  }

  async function hapus(st: StInfo, label: string) {
    if (!window.confirm(`Hapus surat tugas ${st.no_surat} (${label})?\nFile PDF/DOCX dipindah ke Sampah Drive. SPD/SPJ yang sudah dicetak dengan nomor ini tidak ikut berubah.`)) return;
    setProses(true);
    setGalat(null);
    setHasil(null);
    try {
      const res = await fetch(`${url}?st_id=${encodeURIComponent(st.st_id)}`, { method: "DELETE" });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!res.ok || !json?.ok) return setGalat(json?.error ?? "Gagal menghapus surat tugas.");
      sudahAwal.current = false;
      await muat();
      onUbah?.();
    } catch {
      setGalat("Gagal terhubung ke server.");
    } finally {
      setProses(false);
    }
  }

  const tombolHapus = (st: StInfo, label: string) => (
    <button type="button" onClick={() => void hapus(st, label)} disabled={proses} className="font-medium text-red-600 hover:underline disabled:opacity-50">
      Hapus
    </button>
  );

  function isiOtomatis() {
    if (!pola.includes("{n}")) return setGalat("Pola nomor harus memuat {n}, mis. B-{n}/33090/KP.01/12/2026.");
    setGalat(null);
    let n = Math.max(0, Math.floor(Number(mulai) || 1));
    if (lampiran) {
      const baru = { ...nomorLamp };
      for (const k of aktifLamp) {
        if (!terpilihLamp.has(k.kunci)) continue;
        baru[k.kunci] = pola.replace("{n}", String(n++));
      }
      setNomorLamp(baru);
      return;
    }
    const baru = { ...nomor };
    for (const i of terpilihTampil) {
      baru[i.tugas_id] = pola.replace("{n}", String(n++));
    }
    setNomor(baru);
  }

  async function selesai(gabung: Hasil) {
    setProses(false);
    setInfo(null);
    setHasil(gabung);
    // Yang berhasil dibuat dilepas centangnya; yang gagal tetap tercentang untuk dicoba lagi.
    const jadi = new Set(gabung.berhasil.map((b) => b.tugas_id ?? b.kunci));
    setPilih((p) => p.filter((id) => !jadi.has(id)));
    setPilihLamp((p) => p.filter((s) => !jadi.has(s)));
    await muat();
    if (gabung.berhasil.length) onUbah?.();
  }

  async function buat() {
    if (!data) return;
    const daftar = terpilihTampil;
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
    const daftar = aktifLamp.filter((k) => terpilihLamp.has(k.kunci));
    const kosong = daftar.find((k) => !(nomorLamp[k.kunci] ?? "").trim());
    if (kosong) return setGalat(`Nomor surat ${kosong.nama_kelompok} belum diisi.`);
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
          gabung,
          tgl_surat: tgl,
          pejabat_ttd_id: pejabat,
          items: daftar.map((k) => ({ status_tugas: k.status_tugas, jenis: k.jenis, no_surat: nomorLamp[k.kunci] })),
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
            onClick={() => gantiMode(m)}
            disabled={proses}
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
          ? "Default: satu surat per status tugas (Pendataan / Pengawasan / Supervisi) untuk Mitra dan ASN secara terpisah, masing-masing bernomor sendiri; centang \"Gabungkan\" untuk satu surat per status tugas. Petugas dicantumkan di tabel lampiran (PDF & DOCX). Memilih kelompok yang sudah punya surat membuatnya ulang dengan daftar petugas terbaru."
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
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <select value={saringTugas} onChange={(e) => setSaringTugas(e.target.value)} className={`${inp} py-1.5 text-xs`} aria-label="Saring status tugas">
              <option value="">Semua status tugas</option>
              {Object.entries(NAMA_STATUS_TUGAS).map(([kode, nama]) => (
                <option key={kode} value={kode}>
                  {nama}
                </option>
              ))}
            </select>
            <select value={saringPegawai} onChange={(e) => setSaringPegawai(e.target.value)} className={`${inp} py-1.5 text-xs`} aria-label="Saring ASN atau Mitra">
              <option value="">ASN dan Mitra</option>
              <option value="ASN">ASN</option>
              <option value="MITRA">Mitra</option>
            </select>
            <span className="text-xs text-gray-500">
              Tampil {tampil.length} dari {data.items.length}
            </span>
          </div>

          <div className="mt-2 flex flex-wrap items-center gap-3 text-xs">
            <span className="font-medium text-gray-700">{bisaUbah ? `${terpilihTampil.length} petugas dipilih` : `${tampil.length} petugas`}</span>
            {bisaUbah && (
              <>
                <button type="button" onClick={() => setPilih(bawaanOrang(tampil))} className="font-medium text-blue-700 hover:underline">
                  Pilih yang belum punya surat
                </button>
                <button type="button" onClick={() => setPilih(tampil.filter(dapatDipilih).map((i) => i.tugas_id))} className="font-medium text-blue-700 hover:underline">
                  Pilih semua
                </button>
                <button type="button" onClick={() => setPilih([])} className="text-gray-600 hover:underline">
                  Kosongkan
                </button>
              </>
            )}
          </div>

          <div className="mt-2 max-h-80 overflow-y-auto rounded-lg border border-gray-200 divide-y divide-gray-100">
            {tampil.length === 0 && <p className="px-3 py-3 text-xs text-gray-500">Tidak ada petugas yang cocok dengan saringan.</p>}
            {tampil.map((i) => (
              <div key={i.tugas_id} className="flex flex-wrap items-center gap-2.5 px-3 py-2.5 text-sm hover:bg-gray-50/50">
                {bisaUbah && <input type="checkbox" checked={terpilih.has(i.tugas_id)} disabled={!dapatDipilih(i)} onChange={() => ganti(i.tugas_id)} />}
                <div className="min-w-0 flex-1 basis-40">
                  <div className="truncate font-medium text-gray-900">{i.nama}</div>
                  <div className="text-xs text-gray-500">
                    {NAMA_STATUS_TUGAS[i.status_tugas] ?? i.status_tugas}
                    {i.status_pegawai ? ` · ${i.status_pegawai === "ASN" ? "ASN" : "Mitra"}` : ""}
                  </div>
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
                      {bisaUbah && i.st.mode_cetak === "PER_ORANG" && tombolHapus(i.st, i.nama)}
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
                disabled={proses || !data.template_siap || terpilihTampil.length === 0}
                className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {proses ? "Membuat…" : `Buat ${terpilihTampil.length} surat tugas`}
              </button>
              {info && <span className="text-xs text-gray-600">{info}</span>}
            </div>
          )}
        </>
      )}

      {lampiran && (
        <>
          <label className="mt-3 flex items-center gap-2 text-xs text-gray-700">
            <input type="checkbox" checked={gabung} disabled={proses} onChange={(e) => gantiGabung(e.target.checked)} />
            Gabungkan ASN &amp; Mitra dalam satu surat per status tugas
          </label>
          <div className="mt-3 flex flex-wrap items-center gap-3 text-xs">
            <span className="font-medium text-gray-700">{bisaUbah ? `${pilihLamp.length} kelompok dipilih` : `${aktifLamp.length} kelompok`}</span>
            {bisaUbah && (
              <>
                <button
                  type="button"
                  onClick={() => setPilihLamp(bawaanLamp(aktifLamp))}
                  className="font-medium text-blue-700 hover:underline"
                >
                  Pilih yang belum lengkap
                </button>
                <button type="button" onClick={() => setPilihLamp(aktifLamp.filter(dapatDipilihLamp).map((k) => k.kunci))} className="font-medium text-blue-700 hover:underline">
                  Pilih semua
                </button>
                <button type="button" onClick={() => setPilihLamp([])} className="text-gray-600 hover:underline">
                  Kosongkan
                </button>
              </>
            )}
          </div>

          <div className="mt-2 rounded-lg border border-gray-200 divide-y divide-gray-100">
            {aktifLamp.map((k) => (
              <div key={k.kunci} className="flex flex-wrap items-center gap-2.5 px-3 py-2.5 text-sm hover:bg-gray-50/50">
                {bisaUbah && (
                  <input type="checkbox" checked={terpilihLamp.has(k.kunci)} disabled={!dapatDipilihLamp(k)} onChange={() => gantiLamp(k.kunci)} />
                )}
                <div className="min-w-0 flex-1 basis-48">
                  <div className="font-medium text-gray-900">
                    {k.nama_kelompok} <span className="font-normal text-gray-500">· {k.jumlah} petugas</span>
                  </div>
                  <div className="truncate text-xs text-gray-500" title={k.nama.join(", ")}>
                    {k.nama.slice(0, 4).join(", ")}
                    {k.nama.length > 4 ? `, +${k.nama.length - 4} lainnya` : ""}
                  </div>
                  {k.per_orang > 0 && (
                    <div className="mt-0.5 text-xs text-amber-700">{k.per_orang} petugas sudah punya surat per orang; tidak bisa dicampur dengan Lampiran.</div>
                  )}
                  {k.konflik > 0 && (
                    <div className="mt-0.5 text-xs text-amber-700">
                      Sudah ada {k.konflik} surat lampiran {gabung ? "terpisah (ASN/Mitra)" : "gabungan"} untuk status ini. Hapus dulu (pindah ke mode{" "}
                      {gabung ? "pisah" : "gabung"} untuk melihat dan menghapusnya), baru buat surat di sini.
                    </div>
                  )}
                  {k.st && k.belum_masuk > 0 && k.per_orang === 0 && k.konflik === 0 && (
                    <div className="mt-0.5 text-xs text-amber-700">{k.belum_masuk} petugas belum tercantum di lampiran; buat ulang agar masuk.</div>
                  )}
                </div>
                {bisaUbah && dapatDipilihLamp(k) && (
                  <input
                    value={nomorLamp[k.kunci] ?? ""}
                    onChange={(e) => setNomorLamp((n) => ({ ...n, [k.kunci]: e.target.value }))}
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
                      {bisaUbah && tombolHapus(k.st, `lampiran ${k.nama_kelompok}, semua anggotanya`)}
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