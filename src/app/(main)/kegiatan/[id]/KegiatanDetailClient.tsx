"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { DOKUMEN_MAX_BYTES, NAMA_TAHAP, ekstensiFile, periksaFileUpload } from "@/lib/validators";
import { NAMA_STATUS_TAHAP, type ProgresKegiatan, type TahapProgres } from "@/lib/progres";
import { ChecklistTahap, GAYA_STATUS } from "../ProgresKomponen";
import PenugasanPanel from "./PenugasanPanel";
import SuratTugasPanel from "./SuratTugasPanel";
import SampelPanel from "./SampelPanel";
import UpdatingPanel from "./UpdatingPanel";
import SampelTugasPanel from "./SampelTugasPanel";
import SpdPanel from "./SpdPanel";
import VerifikasiPanel from "./VerifikasiPanel";
import RekapTranslokPanel from "./RekapTranslokPanel";
import PenilaianPanel from "./PenilaianPanel";
import CetakPanel from "./CetakPanel";
import PulsaPanel from "./PulsaPanel";

/**
 * P3.2 — Isi halaman detail kegiatan: tab per tahap (sama dengan sub-folder Drive)
 * + panel unggah dokumen sesuai daftar default Admin (master_jenis_upload).
 * Rapat Rutin hanya Tahap 1; Lapangan Tahap 1-5.
 * Tidak mengimpor modul server-only (lib/validators.ts aman di client).
 * P5.3g: Viewer hanya-lihat — `bisaUbah` (server) diteruskan ke semua panel tulis (PenugasanPanel, SuratTugasPanel, SampelPanel) dan
 * Daftar Hadir tidak dimuat bila `bisaUbah=false`; panel sampel petugas memakai `peran.viewer`/`hanyaLihat` sendiri.
 * P6.1d: Tahap 4 (Lapangan) memuat SpdPanel (nomor SPD oleh pengelola; Viewer hanya-lihat).
 * P7.1: Tahap 5 (Lapangan) memuat PenilaianPanel (hak tulis ditentukan API penilaian, bukan `bisaUbah`).
 * P3.3: tab menampilkan progres tahap + checklist, panel Daftar Hadir (Tahap 1), dan ?tahap=N dari halaman /kegiatan.
 */

interface DokumenItem {
  doc_id: string;
  judul_file: string;
  drive_url: string | null;
  mime_type: string | null;
  uploaded_at: string | null;
  uploaded_by_nama: string;
}

interface JenisItem {
  jenis_id: string;
  tahap: number;
  nama_dokumen: string;
  is_wajib: boolean;
  format_izin: string;
  berlaku: boolean;
  dokumen: DokumenItem[];
}

interface DokumenResponse {
  hak: { bisaUbah: boolean };
  maks_byte: number;
  jenis: JenisItem[];
  ringkasan: { wajibTotal: number; wajibTerpenuhi: number; totalFile: number };
}

interface Props {
  kegiatanId: string;
  tipeKegiatan: "RAPAT_RUTIN" | "LAPANGAN";
  /** Dari server (hak.bisaUbah); server tetap memeriksa ulang di setiap permintaan. */
  bisaUbah: boolean;
  /** PL.3 — sakelar pulsa hidup dan user boleh memantau. */
  adaPulsa: boolean;
  /** 10.3 — tanpa translok, Tahap 4 (perjadin & SPJ) hilang. */
  adaTranslok: boolean;
  /** 12.2 — dengan updating, Tahap 2 memuat pembagian & monitoring SLS. */
  adaUpdating: boolean;
}

const TAB_PULSA = 6; // bukan tahap; tidak masuk progres
const TAB_CETAK = 8; // FD.7: menu cetak pengelola; bukan tahap
const TAB_ALOKASI = 7; // AL.2: tampil sebelum Tahap 1; bukan tahap, tidak masuk progres
const BATAS_KOMPRES_BYTE = 2 * 1024 * 1024;
const CARD = "rounded-xl border border-gray-200 bg-white p-4 sm:p-5 shadow-sm";
const INPUT =
  "rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-900 placeholder:text-gray-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20";

function formatWaktu(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString("id-ID", { timeZone: "Asia/Jakarta", dateStyle: "medium", timeStyle: "short" });
}

/** Gambar > 2 MB dikompres di browser (browser-image-compression) agar muat batas upload. */
async function siapkanFile(file: File): Promise<File> {
  const ext = ekstensiFile(file.name);
  if (!["jpg", "jpeg", "png"].includes(ext) || file.size <= BATAS_KOMPRES_BYTE) return file;
  try {
    const { default: imageCompression } = await import("browser-image-compression");
    const hasil = await imageCompression(file, { maxSizeMB: 1.5, maxWidthOrHeight: 2400, useWebWorker: true });
    if (hasil.size >= file.size) return file;
    return new File([hasil], file.name, { type: hasil.type || file.type });
  } catch {
    return file;
  }
}

export default function KegiatanDetailClient({ kegiatanId, tipeKegiatan, bisaUbah, adaPulsa, adaTranslok, adaUpdating }: Props) {
  const [versiVerifikasi, setVersiVerifikasi] = useState(0); // P6.5b: muat ulang panel SPD & Rekap
  const [versiTugas, setVersiTugas] = useState(0);
  const [versiSt, setVersiSt] = useState(0);
  const daftarTahap = tipeKegiatan === "LAPANGAN" ? [1, 2, 3, 4, 5].filter((t) => t !== 4 || adaTranslok) : [1];
  const [tahap, setTahap] = useState(1);
  const [progres, setProgres] = useState<ProgresKegiatan | null>(null);

  // ?tahap=N (tautan dari halaman /kegiatan) -> buka tab itu. Dibaca setelah mount agar tidak beda dengan HTML server.
  useEffect(() => {
    const n = Number(new URLSearchParams(window.location.search).get("tahap"));
    if (Number.isInteger(n) && daftarTahap.includes(n)) setTahap(n);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const muatProgres = useCallback(async () => {
    try {
      const res = await fetch(`/api/kegiatan/progres?ids=${kegiatanId}`, { cache: "no-store" });
      const json = (await res.json().catch(() => null)) as { items?: Record<string, ProgresKegiatan> } | null;
      if (res.ok && json?.items?.[kegiatanId]) setProgres(json.items[kegiatanId]);
    } catch {
      /* progres hanya pelengkap; abaikan galat */
    }
  }, [kegiatanId]);

  useEffect(() => {
    void muatProgres();
  }, [muatProgres]);

  const tahapProgres = (t: number): TahapProgres | null => progres?.tahap.find((x) => x.tahap === t) ?? null;
  const aktifProgres = tahapProgres(tahap);

  return (
    <section className="mt-4 space-y-4">
      {!bisaUbah && (
        <div className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-700">
          <span className="mt-0.5 inline-flex shrink-0 rounded bg-slate-200/80 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-700">
            Hanya Lihat
          </span>
          <p className="leading-relaxed">
            Anda membuka halaman ini dalam mode hanya-lihat. Perubahan data, pembuatan dokumen, dan unggah file tidak tersedia untuk akses Anda.
          </p>
        </div>
      )}

      {progres && progres.persen_total !== null && (
        <div className={CARD}>
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-medium text-gray-700">Kelengkapan keseluruhan</span>
            <span className={`font-semibold ${progres.persen_total === 100 ? "text-green-700" : "text-gray-900"}`}>
              {progres.persen_total}%
            </span>
          </div>
          <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-gray-100">
            <div
              className={`h-full rounded-full transition-all duration-300 ${progres.persen_total === 100 ? "bg-green-500" : "bg-blue-600"}`}
              style={{ width: `${progres.persen_total}%` }}
            />
          </div>
        </div>
      )}

      {(daftarTahap.length > 1 || adaPulsa) && (
        <div className="overflow-x-auto" role="tablist" aria-label="Tahap kegiatan">
          <div className="flex min-w-max gap-1 border-b border-gray-200">
            {tipeKegiatan === "LAPANGAN" && (
              <button
                type="button"
                role="tab"
                aria-selected={tahap === TAB_ALOKASI}
                onClick={() => setTahap(TAB_ALOKASI)}
                className={`whitespace-nowrap rounded-t-lg border-b-2 px-3.5 py-2.5 text-sm font-medium transition-colors ${
                  tahap === TAB_ALOKASI ? "border-blue-600 bg-blue-50/60 text-blue-700" : "border-transparent text-gray-600 hover:bg-gray-50 hover:text-gray-900"
                }`}
              >
                Alokasi
              </button>
            )}
            {daftarTahap.map((t) => {
              const tp = tahapProgres(t);
              const aktif = tahap === t;
              return (
                <button
                  key={t}
                  type="button"
                  role="tab"
                  aria-selected={aktif}
                  onClick={() => setTahap(t)}
                  className={`flex items-center gap-1.5 whitespace-nowrap rounded-t-lg border-b-2 px-3.5 py-2.5 text-sm font-medium transition-colors ${
                    aktif
                      ? "border-blue-600 bg-blue-50/60 text-blue-700"
                      : "border-transparent text-gray-600 hover:bg-gray-50 hover:text-gray-900"
                  }`}
                >
                  {tp && <span className={`inline-block h-2 w-2 rounded-full ${GAYA_STATUS[tp.status].titik}`} aria-hidden="true" />}
                  <span>
                    {t}. {NAMA_TAHAP[t]}
                  </span>
                  {tp && tp.persen !== null && (
                    <span className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${aktif ? "bg-blue-100 text-blue-800" : "bg-gray-100 text-gray-600"}`}>
                      {tp.persen}%
                    </span>
                  )}
                </button>
              );
            })}
            {bisaUbah && adaTranslok && tipeKegiatan === "LAPANGAN" && (
              <button
                type="button"
                role="tab"
                aria-selected={tahap === TAB_CETAK}
                onClick={() => setTahap(TAB_CETAK)}
                className={`whitespace-nowrap rounded-t-lg border-b-2 px-3.5 py-2.5 text-sm font-medium transition-colors ${
                  tahap === TAB_CETAK ? "border-blue-600 bg-blue-50/60 text-blue-700" : "border-transparent text-gray-600 hover:bg-gray-50 hover:text-gray-900"
                }`}
              >
                Cetak Dokumen
              </button>
            )}
            {adaPulsa && (
              <button
                type="button"
                role="tab"
                aria-selected={tahap === TAB_PULSA}
                onClick={() => setTahap(TAB_PULSA)}
                className={`whitespace-nowrap rounded-t-lg border-b-2 px-3.5 py-2.5 text-sm font-medium transition-colors ${
                  tahap === TAB_PULSA ? "border-blue-600 bg-blue-50/60 text-blue-700" : "border-transparent text-gray-600 hover:bg-gray-50 hover:text-gray-900"
                }`}
              >
                Pulsa
              </button>
            )}
          </div>
        </div>
      )}

      {aktifProgres && (
        <div className={CARD}>
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-gray-900">Kelengkapan Tahap {tahap}</h2>
            <span className={`rounded-md bg-gray-50 px-2 py-0.5 text-xs font-semibold ${GAYA_STATUS[aktifProgres.status].teks}`}>
              {NAMA_STATUS_TAHAP[aktifProgres.status]}
              {aktifProgres.persen !== null ? ` · ${aktifProgres.persen}%` : ""}
            </span>
          </div>
          <ChecklistTahap t={aktifProgres} />
        </div>
      )}

      {tahap === 4 && adaTranslok && tipeKegiatan === "LAPANGAN" && (
        <div className="space-y-4">
          <VerifikasiPanel
            kegiatanId={kegiatanId}
            sertakanMilikSaya
            onUbah={() => {
              setVersiVerifikasi((v) => v + 1);
              void muatProgres();
            }}
          />
          <SpdPanel key={`spd-${versiVerifikasi}`} kegiatanId={kegiatanId} bisaUbah={bisaUbah} />
          <RekapTranslokPanel key={`rekap-${versiVerifikasi}`} kegiatanId={kegiatanId} onUbah={() => void muatProgres()} />
          <p className="rounded-xl border border-gray-200 bg-gray-50 px-3.5 py-2.5 text-xs text-gray-600">
            Laporan perjalanan dinas diisi petugas lewat aplikasi (menu Laporan). Dokumen lain dapat diunggah
            di sini sesuai daftar yang ditetapkan Admin.
          </p>
        </div>
      )}

      {tahap === 5 && tipeKegiatan === "LAPANGAN" && <PenilaianPanel ringkas kegiatanId={kegiatanId} onUbah={() => void muatProgres()} />}

      {tahap === TAB_CETAK && bisaUbah && adaTranslok && <CetakPanel kegiatanId={kegiatanId} />}

      {tahap === TAB_ALOKASI && (
        <PenugasanPanel
          kegiatanId={kegiatanId}
          bisaUbah={bisaUbah}
          versi={versiSt}
          adaTranslok={adaTranslok}
          onUbah={() => {
            setVersiTugas((v) => v + 1);
            void muatProgres();
          }}
        />
      )}

      {tahap === 2 && tipeKegiatan === "LAPANGAN" && (
        <div className="space-y-4">
          <SuratTugasPanel
            kegiatanId={kegiatanId}
            bisaUbah={bisaUbah}
            versi={versiTugas}
            onUbah={() => {
              setVersiSt((v) => v + 1);
              void muatProgres();
            }}
          />
          {adaUpdating && <UpdatingPanel kegiatanId={kegiatanId} bisaUbah={bisaUbah} />}
          <SampelPanel kegiatanId={kegiatanId} bisaUbah={bisaUbah} onUbah={() => void muatProgres()} />
          <p className="rounded-xl border border-gray-200 bg-gray-50 px-3.5 py-2.5 text-xs text-gray-600">
            Penugasan petugas diatur di tab Alokasi. Dokumen diunggah di sini sesuai daftar yang ditetapkan Admin.
          </p>
        </div>
      )}

      {tahap === 3 && tipeKegiatan === "LAPANGAN" && (
        <SampelTugasPanel kegiatanId={kegiatanId} onUbah={() => void muatProgres()} />
      )}

      {tahap === 1 && bisaUbah && <DaftarHadirPanel kegiatanId={kegiatanId} />}

      {tahap === TAB_PULSA ? (
        <PulsaPanel kegiatanId={kegiatanId} />
      ) : tahap === TAB_ALOKASI || tahap === TAB_CETAK ? null : (
        <DokumenPanel key={tahap} kegiatanId={kegiatanId} tahap={tahap} bisaUbah={bisaUbah} onUbah={() => void muatProgres()} />
      )}
    </section>
  );
}

interface DaftarHadirData {
  hak: { bisaUbah: boolean };
  template_siap: boolean;
  maks_peserta: number;
  baris_kosong: { default: number; maks: number };
  users: { user_id: string; nama_lengkap: string; jabatan: string; status_pegawai: string }[];
  default_peserta_ids: string[];
}

interface HasilDaftarHadir {
  mode: "KOSONG" | "TERISI";
  jumlah_baris: number;
  pdf_url: string;
  docx_url: string;
  peringatan: string[];
}

/** P3.3 — Ekspor Daftar Hadir (template DAFTAR_HADIR): KOSONG (baris tanpa isi) atau TERISI (peserta dipilih). */
function DaftarHadirPanel({ kegiatanId }: { kegiatanId: string }) {
  const [data, setData] = useState<DaftarHadirData | null>(null);
  const [galatMuat, setGalatMuat] = useState<string | null>(null);
  const [mode, setMode] = useState<"KOSONG" | "TERISI">("KOSONG");
  const [jumlahBaris, setJumlahBaris] = useState("30");
  const [pilih, setPilih] = useState<string[]>([]);
  const [cari, setCari] = useState("");
  const [proses, setProses] = useState(false);
  const [galat, setGalat] = useState<string | null>(null);
  const [hasil, setHasil] = useState<HasilDaftarHadir | null>(null);
  const url = `/api/kegiatan/${kegiatanId}/daftar-hadir`;

  useEffect(() => {
    let batal = false;
    (async () => {
      try {
        const res = await fetch(url, { cache: "no-store" });
        const json = (await res.json().catch(() => null)) as (DaftarHadirData & { error?: string }) | null;
        if (batal) return;
        if (!res.ok || !json) {
          setGalatMuat(json?.error ?? "Gagal memuat panel daftar hadir.");
          return;
        }
        setData(json);
        setJumlahBaris(String(json.baris_kosong.default));
        setPilih(json.default_peserta_ids);
      } catch {
        if (!batal) setGalatMuat("Gagal terhubung ke server.");
      }
    })();
    return () => {
      batal = true;
    };
  }, [url]);

  // Hanya yang berhak mengubah kegiatan yang melihat panel ini.
  if (galatMuat) return <p className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">{galatMuat}</p>;
  if (!data || !data.hak.bisaUbah) return null;

  const terpilih = new Set(pilih);
  const kata = cari.trim().toLowerCase();
  const tersaring = data.users
    .filter((u) => !kata || u.nama_lengkap.toLowerCase().includes(kata) || u.jabatan.toLowerCase().includes(kata))
    .slice(0, 100);

  function ganti(id: string) {
    setPilih((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  }

  async function buat() {
    if (!data) return;
    setProses(true);
    setGalat(null);
    setHasil(null);
    const body = mode === "KOSONG" ? { mode, jumlah_baris: Number(jumlahBaris) } : { mode, peserta_ids: pilih };
    try {
      const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const json = (await res.json().catch(() => null)) as (HasilDaftarHadir & { ok?: boolean; error?: string }) | null;
      if (!res.ok || !json?.ok) setGalat(json?.error ?? "Gagal membuat daftar hadir.");
      else setHasil(json);
    } catch {
      setGalat("Gagal terhubung ke server.");
    } finally {
      setProses(false);
    }
  }

  const tombolMati = proses || !data.template_siap || (mode === "TERISI" && pilih.length === 0);

  return (
    <div className={CARD}>
      <h2 className="text-base font-semibold text-gray-900">Daftar Hadir</h2>
      <p className="mt-1 text-xs leading-relaxed text-gray-500">
        Buat daftar hadir dari template (PDF &amp; DOCX). Hasil disimpan di folder Google Drive kegiatan, sub-folder Pelatihan.
      </p>

      {!data.template_siap && (
        <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
          Template DAFTAR_HADIR belum diisi Admin (menu Template &amp; Upload).
        </p>
      )}

      <div className="mt-3 flex flex-wrap gap-4 text-sm" role="radiogroup" aria-label="Mode daftar hadir">
        <label className="flex cursor-pointer items-center gap-2 text-gray-800">
          <input type="radio" name={`mode-${kegiatanId}`} checked={mode === "KOSONG"} onChange={() => setMode("KOSONG")} />
          Kosong (diisi tangan)
        </label>
        <label className="flex cursor-pointer items-center gap-2 text-gray-800">
          <input type="radio" name={`mode-${kegiatanId}`} checked={mode === "TERISI"} onChange={() => setMode("TERISI")} />
          Terisi nama peserta
        </label>
      </div>

      {mode === "KOSONG" ? (
        <div className="mt-3">
          <label className="mb-1 block text-xs font-medium text-gray-700">Jumlah baris (1–{data.baris_kosong.maks})</label>
          <input
            type="number"
            min={1}
            max={data.baris_kosong.maks}
            value={jumlahBaris}
            onChange={(e) => setJumlahBaris(e.target.value)}
            className={`${INPUT} w-28`}
          />
        </div>
      ) : (
        <div className="mt-3">
          <div className="mb-2 flex flex-wrap items-center gap-3 text-xs">
            <span className="font-medium text-gray-700">
              {pilih.length} peserta dipilih <span className="font-normal text-gray-500">(maks {data.maks_peserta})</span>
            </span>
            <button type="button" onClick={() => setPilih(data.default_peserta_ids)} className="font-medium text-blue-700 hover:underline">
              Pilih tim kegiatan
            </button>
            <button type="button" onClick={() => setPilih([])} className="text-gray-600 hover:underline">
              Kosongkan
            </button>
          </div>
          <input
            value={cari}
            onChange={(e) => setCari(e.target.value)}
            placeholder="Cari nama atau jabatan…"
            className={`${INPUT} mb-2 w-full max-w-xs`}
          />
          <div className="max-h-52 overflow-y-auto rounded-lg border border-gray-200 divide-y divide-gray-100">
            {tersaring.map((u) => (
              <label key={u.user_id} className="flex cursor-pointer items-center gap-2.5 px-3 py-2 text-sm hover:bg-gray-50">
                <input type="checkbox" checked={terpilih.has(u.user_id)} onChange={() => ganti(u.user_id)} />
                <span className="min-w-0 flex-1 truncate text-gray-900">{u.nama_lengkap}</span>
                <span className="truncate text-xs text-gray-400">{[u.jabatan, u.status_pegawai].filter((x) => x && x !== "-").join(" · ")}</span>
              </label>
            ))}
            {tersaring.length === 0 && <p className="px-3 py-3 text-xs text-gray-500">Tidak ada petugas yang cocok.</p>}
          </div>
        </div>
      )}

      {galat && <p className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{galat}</p>}

      {hasil && (
        <div className="mt-3 rounded-lg border border-green-200 bg-green-50 px-3 py-2.5 text-xs text-green-800">
          Daftar hadir {hasil.mode === "KOSONG" ? "kosong" : "terisi"} dibuat ({hasil.jumlah_baris} baris):{" "}
          <a href={hasil.pdf_url} target="_blank" rel="noopener noreferrer" className="font-semibold underline">
            Buka PDF
          </a>
          {" · "}
          <a href={hasil.docx_url} target="_blank" rel="noopener noreferrer" className="font-semibold underline">
            Buka DOCX
          </a>
          {hasil.peringatan.map((w) => (
            <p key={w} className="mt-1 text-amber-800">
              {w}
            </p>
          ))}
        </div>
      )}

      <div className="mt-4">
        <button
          type="button"
          disabled={tombolMati}
          onClick={() => void buat()}
          className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {proses ? "Membuat dokumen…" : "Buat daftar hadir"}
        </button>
      </div>
    </div>
  );
}

function DokumenPanel({
  kegiatanId,
  tahap,
  bisaUbah,
  onUbah,
}: {
  kegiatanId: string;
  tahap: number;
  bisaUbah: boolean;
  /** Dipanggil setelah unggah/hapus selesai (untuk menyegarkan progres). */
  onUbah?: () => void;
}) {
  const [data, setData] = useState<DokumenResponse | null>(null);
  const [memuat, setMemuat] = useState(true);
  const [galatMuat, setGalatMuat] = useState<string | null>(null);
  const [sibukJenis, setSibukJenis] = useState<string | null>(null);
  const [pesan, setPesan] = useState<Record<string, { tipe: "ok" | "err"; teks: string }>>({});
  const [konfirmasiHapus, setKonfirmasiHapus] = useState<string | null>(null);
  const [sibukHapus, setSibukHapus] = useState<string | null>(null);
  const urlDasar = `/api/kegiatan/${kegiatanId}/dokumen`;

  const muat = useCallback(async () => {
    try {
      const res = await fetch(`${urlDasar}?tahap=${tahap}`, { cache: "no-store" });
      const json = (await res.json().catch(() => null)) as (DokumenResponse & { error?: string }) | null;
      if (!res.ok || !json) {
        setGalatMuat(json?.error ?? "Gagal memuat dokumen.");
        return;
      }
      setData(json);
      setGalatMuat(null);
    } catch {
      setGalatMuat("Gagal terhubung ke server.");
    } finally {
      setMemuat(false);
    }
  }, [urlDasar, tahap]);

  useEffect(() => {
    void muat();
  }, [muat]);

  const boleh = bisaUbah && (data?.hak.bisaUbah ?? bisaUbah);

  async function unggah(jenis: JenisItem, daftar: FileList | null, input: HTMLInputElement) {
    const files = daftar ? Array.from(daftar) : [];
    input.value = "";
    if (!files.length) return;

    setSibukJenis(jenis.jenis_id);
    setPesan((p) => ({ ...p, [jenis.jenis_id]: { tipe: "ok", teks: "" } }));
    const sukses: string[] = [];
    const gagal: string[] = [];

    // Berurutan (bukan paralel): pembuatan folder Drive pertama kali tidak boleh balapan.
    for (const asli of files) {
      const siap = await siapkanFile(asli);
      const salah = periksaFileUpload({
        namaFile: siap.name,
        ukuranByte: siap.size,
        formatIzin: jenis.format_izin,
      });
      if (salah) {
        gagal.push(`${asli.name}: ${salah}`);
        continue;
      }
      const form = new FormData();
      form.append("jenis_id", jenis.jenis_id);
      form.append("file", siap, siap.name);
      try {
        const res = await fetch(urlDasar, { method: "POST", body: form });
        const json = (await res.json().catch(() => null)) as { error?: string } | null;
        if (res.ok) sukses.push(asli.name);
        else if (res.status === 413) gagal.push(`${asli.name}: File terlalu besar untuk diunggah.`);
        else gagal.push(`${asli.name}: ${json?.error ?? "Gagal mengunggah."}`);
      } catch {
        gagal.push(`${asli.name}: Gagal terhubung ke server.`);
      }
    }

    await muat();
    onUbah?.();
    setSibukJenis(null);
    if (gagal.length) {
      setPesan((p) => ({
        ...p,
        [jenis.jenis_id]: {
          tipe: "err",
          teks: `${sukses.length ? `${sukses.length} file berhasil. ` : ""}${gagal.join(" ")}`,
        },
      }));
    } else {
      setPesan((p) => ({
        ...p,
        [jenis.jenis_id]: { tipe: "ok", teks: `${sukses.length} file berhasil diunggah.` },
      }));
    }
  }

  async function hapus(jenisId: string, docId: string) {
    setSibukHapus(docId);
    try {
      const res = await fetch(`${urlDasar}?doc_id=${encodeURIComponent(docId)}`, { method: "DELETE" });
      const json = (await res.json().catch(() => null)) as { error?: string; driveDihapus?: boolean } | null;
      if (!res.ok) {
        setPesan((p) => ({ ...p, [jenisId]: { tipe: "err", teks: json?.error ?? "Gagal menghapus dokumen." } }));
      } else {
        setPesan((p) => ({
          ...p,
          [jenisId]: {
            tipe: json?.driveDihapus === false ? "err" : "ok",
            teks:
              json?.driveDihapus === false
                ? "Dokumen dihapus dari daftar, tetapi file di Google Drive belum terhapus (hapus manual bila perlu)."
                : "Dokumen dihapus.",
          },
        }));
      }
    } catch {
      setPesan((p) => ({ ...p, [jenisId]: { tipe: "err", teks: "Gagal terhubung ke server." } }));
    } finally {
      setSibukHapus(null);
      setKonfirmasiHapus(null);
      await muat();
      onUbah?.();
    }
  }

  if (memuat) {
    return (
      <div className="space-y-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-24 animate-pulse rounded-xl border border-gray-200 bg-white shadow-sm" />
        ))}
      </div>
    );
  }
  if (galatMuat || !data) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
        {galatMuat ?? "Gagal memuat dokumen."}{" "}
        <button type="button" onClick={() => { setMemuat(true); void muat(); }} className="font-semibold underline">
          Coba lagi
        </button>
      </div>
    );
  }

  const { ringkasan } = data;
  const maksMb = DOKUMEN_MAX_BYTES / (1024 * 1024);

  return (
    <div className={CARD}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-gray-900">Dokumen {NAMA_TAHAP[tahap]}</h2>
        {ringkasan.wajibTotal > 0 && (
          <span
            className={`rounded-md px-2.5 py-0.5 text-xs font-semibold ${
              ringkasan.wajibTerpenuhi === ringkasan.wajibTotal
                ? "bg-green-100 text-green-700"
                : "bg-amber-100 text-amber-800"
            }`}
          >
            Wajib terpenuhi {ringkasan.wajibTerpenuhi}/{ringkasan.wajibTotal}
          </span>
        )}
      </div>
      <p className="mt-1 text-xs leading-relaxed text-gray-500">
        Maksimal {maksMb} MB per file. Gambar JPG/PNG yang besar dikompres otomatis sebelum diunggah.
        {!boleh && " Mode hanya-lihat aktif."}
      </p>

      {data.jenis.length === 0 ? (
        <div className="mt-3 rounded-lg border border-dashed border-gray-300 bg-gray-50 p-6 text-center text-sm text-gray-600">
          Admin belum menetapkan daftar dokumen untuk tahap ini (menu Template &amp; Upload → Jenis Upload).
        </div>
      ) : (
        <ul className="mt-3 space-y-3">
          {data.jenis.map((j) => {
            const sibuk = sibukJenis === j.jenis_id;
            const info = pesan[j.jenis_id];
            const izin = j.format_izin.split(",").filter(Boolean);
            return (
              <li key={j.jenis_id} className="rounded-lg border border-gray-200 bg-gray-50/40 p-3.5 sm:p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-semibold text-gray-900">{j.nama_dokumen}</h3>
                      <span
                        className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${
                          j.is_wajib ? "bg-red-50 text-red-700" : "bg-gray-100 text-gray-600"
                        }`}
                      >
                        {j.is_wajib ? "Wajib" : "Opsional"}
                      </span>
                      {j.dokumen.length > 0 ? (
                        <span className="rounded bg-green-50 px-1.5 py-0.5 text-[11px] font-medium text-green-700">
                          {j.dokumen.length} file
                        </span>
                      ) : (
                        <span className="rounded bg-gray-100 px-1.5 py-0.5 text-[11px] text-gray-500">Belum ada</span>
                      )}
                      {!j.berlaku && (
                        <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[11px] text-amber-800">
                          Tidak lagi berlaku untuk tipe kegiatan ini
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-xs text-gray-500">Format: {izin.map((x) => x.toUpperCase()).join(", ")}</p>
                  </div>

                  {boleh && j.berlaku && (
                    <UnggahTombol
                      sibuk={sibuk}
                      disabled={sibukJenis !== null}
                      accept={izin.map((x) => `.${x}`).join(",")}
                      onPilih={(files, input) => void unggah(j, files, input)}
                    />
                  )}
                </div>

                {info?.teks && (
                  <p className={`mt-2 rounded-md px-2.5 py-1.5 text-xs ${info.tipe === "err" ? "bg-red-50 text-red-700" : "bg-green-50 text-green-700"}`}>
                    {info.teks}
                  </p>
                )}

                {j.dokumen.length > 0 && (
                  <ul className="mt-3 divide-y divide-gray-200/70 rounded-lg border border-gray-200 bg-white">
                    {j.dokumen.map((d) => (
                      <li key={d.doc_id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5">
                        <div className="min-w-0">
                          {d.drive_url ? (
                            <a
                              href={d.drive_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="break-all text-sm font-medium text-blue-700 hover:underline"
                            >
                              {d.judul_file}
                            </a>
                          ) : (
                            <span className="break-all text-sm font-medium text-gray-900">{d.judul_file}</span>
                          )}
                          <p className="text-xs text-gray-500">
                            {[d.uploaded_by_nama, formatWaktu(d.uploaded_at)].filter(Boolean).join(" · ")}
                          </p>
                        </div>
                        {boleh &&
                          (konfirmasiHapus === d.doc_id ? (
                            <span className="flex items-center gap-2 text-xs">
                              <span className="text-gray-700">Hapus file ini?</span>
                              <button
                                type="button"
                                disabled={sibukHapus === d.doc_id}
                                onClick={() => void hapus(j.jenis_id, d.doc_id)}
                                className="rounded-md bg-red-600 px-2.5 py-1 font-medium text-white hover:bg-red-700 disabled:opacity-50"
                              >
                                {sibukHapus === d.doc_id ? "Menghapus…" : "Ya, hapus"}
                              </button>
                              <button
                                type="button"
                                disabled={sibukHapus === d.doc_id}
                                onClick={() => setKonfirmasiHapus(null)}
                                className="rounded-md border border-gray-300 bg-white px-2.5 py-1 text-gray-700 hover:bg-gray-50"
                              >
                                Batal
                              </button>
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setKonfirmasiHapus(d.doc_id)}
                              className="text-xs font-medium text-red-600 hover:underline"
                            >
                              Hapus
                            </button>
                          ))}
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function UnggahTombol(props: {
  sibuk: boolean;
  disabled: boolean;
  accept: string;
  onPilih: (files: FileList | null, input: HTMLInputElement) => void;
}) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <>
      <input
        ref={ref}
        type="file"
        multiple
        accept={props.accept}
        className="hidden"
        onChange={(e) => props.onPilih(e.target.files, e.currentTarget)}
      />
      <button
        type="button"
        disabled={props.disabled}
        onClick={() => ref.current?.click()}
        className="shrink-0 rounded-lg bg-blue-600 px-3.5 py-1.5 text-sm font-medium text-white shadow-sm hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {props.sibuk ? "Mengunggah…" : "Unggah file"}
      </button>
    </>
  );
}