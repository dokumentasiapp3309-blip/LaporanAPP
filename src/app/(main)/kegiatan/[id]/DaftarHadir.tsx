"use client";

import { KeadaanGagal } from "@/components/ui";
import { useEffect, useState } from "react";
import { toast, TombolProses, MemuatPanel } from "@/components/umpan-balik";

/**
 * 11.3 — Cetak Daftar Hadir (template DAFTAR_HADIR). Peserta sesi hanya diatur lewat tombol "Peserta".
 *  - Dengan `sesiId`: dipasang di baris sesi (SesiPanel); peserta sesi otomatis + panitia/tamu.
 *  - Tanpa `sesiId`: kartu mandiri untuk kegiatan yang belum punya sesi pelatihan; hilang bila sesi sudah ada.
 */

interface Data {
  sembunyi?: boolean;
  hak: { bisaUbah: boolean };
  template_siap: boolean;
  maks_peserta: number;
  baris_kosong: { default: number; maks: number };
  users: { user_id: string; nama_lengkap: string; jabatan: string }[];
  default_peserta_ids: string[];
  petugas_ids: string[];
  panitia_ids: string[];
  sesi: { sesi_id: string; kategori: string; peserta_ids: string[] }[];
}
interface Hasil {
  pdf_url: string;
  docx_url: string;
  jumlah_baris: number;
  peringatan: string[];
}

const INPUT = "rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900";

export default function DaftarHadir({
  kegiatanId,
  kategori,
  sesiId,
  versi = 0,
}: {
  kegiatanId: string;
  kategori: "PELATIHAN" | "EVALUASI";
  sesiId?: string;
  versi?: number;
}) {
  const url = `/api/kegiatan/${kegiatanId}/daftar-hadir`;
  const [data, setData] = useState<Data | null>(null);
  const [ubahan, setUbahan] = useState<string[] | null>(null); // null = bawaan
  const [cari, setCari] = useState("");
  const [jabatan, setJabatan] = useState<Record<string, string>>({}); // isian manual; kosong = otomatis
  const [baris, setBaris] = useState("30");
  const [proses, setProses] = useState<"TERISI" | "KOSONG" | null>(null);
  const [galat, setGalat] = useState<string | null>(null);
  const [hasil, setHasil] = useState<Hasil | null>(null);
  const [galatMuat, setGalatMuat] = useState<string | null>(null);
  const [ulang, setUlang] = useState(0);

  useEffect(() => {
    let batal = false;
    (async () => {
      try {
        const res = await fetch(sesiId ? url : `${url}?kartu=1`, { cache: "no-store" });
        const json = await res.json();
        if (batal) return;
        if (!res.ok) return setGalatMuat(json.error ?? "Gagal memuat daftar hadir.");
        setData(json);
        setGalatMuat(null);
        if (json.sembunyi) return;
        setBaris(String(json.baris_kosong.default));
        setUbahan(null);
        setHasil(null);
      } catch {
        if (!batal) setGalatMuat("Gagal terhubung ke server.");
      }
    })();
    return () => {
      batal = true;
    };
  }, [url, sesiId, versi, ulang]);

  if (!data) return galatMuat ? (
    <div className="w-full"><KeadaanGagal pesan={galatMuat} onCobaLagi={() => setUlang((v) => v + 1)} /></div>
  ) : sesiId ? (
    <div className="w-full border-l-2 border-blue-200 pl-3">
      <MemuatPanel nama="daftar hadir" />
    </div>
  ) : null;
  if (data.sembunyi) return null;
  const daftarSesi = data.sesi.filter((x) => x.kategori === kategori);
  const sesi = daftarSesi.find((x) => x.sesi_id === sesiId);
  if (!data.hak.bisaUbah || (sesiId ? !sesi : daftarSesi.length > 0)) return null;

  // Sesi tanpa peserta = semua petugas (kecuali pelatihan lebih dari satu sesi).
  const otomatis = !sesi
    ? []
    : sesi.peserta_ids.length
      ? sesi.peserta_ids
      : kategori === "EVALUASI" || daftarSesi.length === 1
        ? data.petugas_ids
        : [];
  const dariSesi = new Set(otomatis);
  const tambahan = (ubahan ?? (sesi ? data.panitia_ids : data.default_peserta_ids)).filter((i) => !dariSesi.has(i));
  const semua = [...otomatis, ...tambahan];
  const nama = new Map(data.users.map((u) => [u.user_id, u.nama_lengkap]));
  const q = cari.trim().toLowerCase();
  const temuan = q
    ? data.users
        .filter((u) => !dariSesi.has(u.user_id) && !tambahan.includes(u.user_id) && `${u.nama_lengkap} ${u.jabatan}`.toLowerCase().includes(q))
        .slice(0, 20)
    : [];
  const belumAdaPeserta = !!sesi && !otomatis.length;
  const mati = !!proses || !data.template_siap;

  async function cetak(isi: { mode: "TERISI"; peserta_ids: string[]; jabatan: Record<string, string> } | { mode: "KOSONG"; jumlah_baris: number }) {
    setProses(isi.mode);
    setGalat(null);
    setHasil(null);
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kategori, sesi_id: sesiId, ...isi }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.ok) setGalat(json?.error ?? "Gagal membuat daftar hadir.");
      else {
        setHasil(json);
        toast("Daftar hadir dibuat");
      }
    } catch {
      setGalat("Gagal terhubung ke server.");
    } finally {
      setProses(null);
    }
  }

  return (
    <div className={sesiId ? "w-full border-l-2 border-blue-200 pl-3" : "rounded-xl border border-slate-200 bg-white p-4"}>
      {!sesiId && <h2 className="mb-2 text-base font-semibold text-slate-900">Daftar Hadir</h2>}
      {!data.template_siap && <p className="mb-2 text-xs text-amber-800">Template DAFTAR_HADIR belum diisi Admin (menu Template &amp; Upload).</p>}

      {sesi && (
        <p className={`text-xs ${belumAdaPeserta ? "text-amber-700" : "text-slate-700"}`}>
          {belumAdaPeserta ? "Sesi ini belum punya peserta. Isi lewat tombol Peserta." : `${otomatis.length} peserta sesi otomatis masuk.`}
        </p>
      )}
      <p className="mt-2 text-xs font-medium text-slate-700">
        {sesi ? "Tambahan (panitia, narasumber, tamu)" : "Peserta"}: {tambahan.length}
      </p>
      <div className="mt-1 max-h-64 max-w-lg space-y-1 overflow-y-auto">
        {tambahan.map((i) => (
          <div key={i} className="flex items-center gap-2">
            <span className="min-w-0 flex-1 truncate text-xs text-slate-800">{nama.get(i)}</span>
            <input
              value={jabatan[i] ?? ""}
              onChange={(e) => setJabatan({ ...jabatan, [i]: e.target.value })}
              list="saran-jabatan-hadir"
              maxLength={50}
              placeholder="Jabatan (otomatis)"
              aria-label={`Jabatan ${nama.get(i)}`}
              className="w-44 rounded-lg border border-slate-300 px-2 py-1 text-xs text-slate-900"
            />
            <button
              type="button"
              aria-label={`Keluarkan ${nama.get(i)}`}
              onClick={() => setUbahan(tambahan.filter((x) => x !== i))}
              className="min-h-11 min-w-11 text-sm text-slate-500 hover:text-red-700 sm:min-h-8 sm:min-w-8"
            >
              ×
            </button>
          </div>
        ))}
      </div>
      <datalist id="saran-jabatan-hadir">
        {["Panitia", "Ketua Tim", "Inda", "Narasumber", "Sit In"].map((x) => <option key={x} value={x} />)}
      </datalist>
      <input value={cari} onChange={(e) => setCari(e.target.value)} placeholder="Tambah orang: cari nama atau jabatan…" className={`${INPUT} mt-2 w-full max-w-sm`} />
      {q && (
        <div className="mt-1 max-h-40 max-w-sm overflow-y-auto rounded-lg border border-slate-200">
          {temuan.map((u) => (
            <button
              key={u.user_id}
              type="button"
              className="block min-h-11 w-full px-3 py-1.5 text-left text-sm text-slate-900 hover:bg-blue-50 sm:min-h-8"
              onClick={() => {
                setUbahan([...tambahan, u.user_id]);
                setCari("");
              }}
            >
              {u.nama_lengkap}
            </button>
          ))}
          {!temuan.length && <p className="px-3 py-2 text-xs text-slate-500">Tidak ada yang cocok.</p>}
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-3">
        <TombolProses
          type="button"
          sibuk={proses === "TERISI"}
          teksSibuk="Membuat dokumen…"
          disabled={mati || belumAdaPeserta || !semua.length || semua.length > data.maks_peserta}
          onClick={() => void cetak({ mode: "TERISI", peserta_ids: semua, jabatan: Object.fromEntries(tambahan.map((i) => [i, jabatan[i] ?? ""])) })}
        >
          Cetak dengan nama ({semua.length})
        </TombolProses>
        <TombolProses
          type="button"
          sibuk={proses === "KOSONG"}
          teksSibuk="Membuat dokumen…"
          className="ui-btn ui-btn-sekunder"
          disabled={mati}
          onClick={() => void cetak({ mode: "KOSONG", jumlah_baris: Number(baris) })}
        >
          Cetak kosong
        </TombolProses>
        <label className="flex items-center gap-2 text-xs text-slate-600">
          <input type="number" min={1} max={data.baris_kosong.maks} value={baris} onChange={(e) => setBaris(e.target.value)} className={`${INPUT} w-20`} />
          baris
        </label>
      </div>
      {semua.length > data.maks_peserta && <p className="mt-1 text-xs text-red-600">Maksimal {data.maks_peserta} peserta.</p>}
      {galat && <p role="alert" className="mt-2 text-xs text-red-600">{galat}</p>}
      {hasil && (
        <div className="mt-2 text-xs text-green-800">
          Dibuat ({hasil.jumlah_baris} baris):{" "}
          <a href={hasil.pdf_url} target="_blank" rel="noopener noreferrer" className="ui-btn ui-btn-sekunder">Buka PDF</a>
          {" "}
          <a href={hasil.docx_url} target="_blank" rel="noopener noreferrer" className="ui-btn ui-btn-sekunder">Buka DOCX</a>
          {hasil.peringatan.map((w) => (
            <p key={w} className="mt-1 text-amber-800">{w}</p>
          ))}
        </div>
      )}
    </div>
  );
}
