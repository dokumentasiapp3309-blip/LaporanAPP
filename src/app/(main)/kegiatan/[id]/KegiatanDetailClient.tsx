"use client";

import DokumentasiUmumPanel from "@/components/DokumentasiUmumPanel";
import { useCallback, useEffect, useRef, useState } from "react";
import { DOKUMEN_MAX_BYTES, NAMA_TAHAP, ekstensiFile, periksaFileUpload } from "@/lib/validators";
import { NAMA_STATUS_TAHAP, type ProgresKegiatan, type TahapProgres } from "@/lib/progres";
import { BarTahap } from "../ProgresKomponen";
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
import SesiPanel from "./SesiPanel";
import DaftarHadir from "./DaftarHadir";
import { ProgressUpload, konfirmasi, toast, Sibuk } from "@/components/umpan-balik";
import { uploadXhr } from "@/lib/uploadXhr";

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
  sesi_id: string;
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
  sesi: { sesi_id: string; label: string }[];
}

interface Props {
  kegiatanId: string;
  tipeKegiatan: "RAPAT_RUTIN" | "LAPANGAN";
  /** Dari server (hak.bisaUbah); server tetap memeriksa ulang di setiap permintaan. */
  bisaUbah: boolean;
  /** PL.3 — sakelar pulsa hidup dan user boleh memantau. */
  adaPulsa: boolean;
  /** false = tahap 1 (Pelatihan) tidak aktif. */
  adaPelatihan: boolean;
  /** 10.3 — tanpa translok, Tahap 4 (perjadin & SPJ) hilang. */
  adaTranslok: boolean;
  /** 12.2 — dengan updating, Tahap 2 memuat pembagian & monitoring SLS. */
  adaUpdating: boolean;
}

const TAB_PULSA = 6; // hanya Rapat Rutin (tanpa Tahap 4); bukan tahap, tidak masuk progres
const TAB_ALOKASI = 7; // AL.2: tampil sebelum Tahap 1; bukan tahap, tidak masuk progres
/** Kode item progres -> bagian tempat mengerjakannya. */
function bagianDari(kode: string): string {
  if (kode.startsWith("DOK_")) return "dokumen";
  if (kode === "T2_PENUGASAN") return "alokasi";
  if (kode === "T2_ST") return "st";
  if (kode === "T2_SAMPEL" || kode.startsWith("T3_")) return "sampel";
  if (kode === "T4_REKAP") return "rekap";
  if (kode.startsWith("T4_")) return "verifikasi";
  return "nilai";
}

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

export default function KegiatanDetailClient({ kegiatanId, tipeKegiatan, bisaUbah, adaPulsa, adaPelatihan, adaTranslok, adaUpdating }: Props) {
  const [versiVerifikasi, setVersiVerifikasi] = useState(0); // P6.5b: muat ulang panel SPD & Rekap
  const [versiTugas, setVersiTugas] = useState(0);
  const [versiSt, setVersiSt] = useState(0);
  const daftarTahap = tipeKegiatan === "LAPANGAN" ? [1, 2, 3, 4, 5].filter((t) => (t !== 1 || adaPelatihan) && (t !== 4 || adaTranslok || adaPulsa)) : [1];
  const [tahap, setTahap] = useState(daftarTahap[0]);
  /** Tahap yang berisi isian/unggahan: tetap terpasang agar tidak hilang saat pindah. */
  const [terisi, setTerisi] = useState<number[]>([]);
  /** "tahap:bagian" yang pernah dibuka: bagian baru dipasang saat pertama dibuka. */
  const [dibuka, setDibuka] = useState<string[]>([]);
  const [versiSesi, setVersiSesi] = useState(0); // 11.3: sesi/peserta berubah -> Daftar Hadir dimuat ulang
  const [progres, setProgres] = useState<ProgresKegiatan | null>(null);

  const [bagian, setBagian] = useState<string | null>(null);
  const [siap, setSiap] = useState(tipeKegiatan !== "LAPANGAN");
  const sudahPilih = useRef(false);
  const areaBagian = useRef<HTMLDivElement>(null);

  // SPJ yang menunggu persetujuan user ini: ikut respons progres (A3), tanpa mengambil daftar perjadin.
  const [menunggu, setMenunggu] = useState(0);
  const [adaBaru, setAdaBaru] = useState(0);
  const jumlahLama = useRef<number | null>(null);
  // ?tahap=N (tautan dari halaman /kegiatan) -> buka tab itu. Dibaca setelah mount agar tidak beda dengan HTML server.
  useEffect(() => {
    const n = Number(new URLSearchParams(window.location.search).get("tahap"));
    if (Number.isInteger(n) && daftarTahap.includes(n)) {
      sudahPilih.current = true;
      setTahap(n);
      setSiap(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const muatProgres = useCallback(async () => {
    try {
      const res = await fetch(`/api/kegiatan/progres?ids=${kegiatanId}&menunggu=1`, { cache: "no-store" });
      const json = (await res.json().catch(() => null)) as { items?: Record<string, ProgresKegiatan>; menunggu?: Record<string, number> } | null;
      const n = json?.menunggu?.[kegiatanId];
      if (res.ok && n !== undefined) {
        // Hanya muat ulang panel Verifikasi bila ada laporan baru.
        if (jumlahLama.current !== null && n > jumlahLama.current) setAdaBaru((v) => v + 1);
        jumlahLama.current = n;
        setMenunggu(n);
      }
      if (res.ok && json?.items?.[kegiatanId]) {
        const hasil = json.items[kegiatanId];
        setProgres(hasil);
        // Buka otomatis tahap pertama yang belum lengkap (sekali, bila belum ada pilihan).
        if (!sudahPilih.current) {
          sudahPilih.current = true;
          const penugasan = hasil.tahap.flatMap((x) => x.items).find((i) => i.kode === "T2_PENUGASAN");
          const t = hasil.tahap.find((x) => (x.status === "BELUM" || x.status === "SEBAGIAN") && (x.tahap !== 4 || adaTranslok));
          if (penugasan && penugasan.selesai === 0) setTahap(TAB_ALOKASI);
          else if (t) setTahap(t.tahap);
        }
      }
    } catch {
      /* progres hanya pelengkap; abaikan galat */
    } finally {
      setSiap(true);
    }
  }, [kegiatanId, adaTranslok]);

  useEffect(() => {
    void muatProgres();
  }, [muatProgres]);

  // Saat kembali ke tab browser: segarkan progres dan jumlah yang menunggu persetujuan.
  useEffect(() => {
    if (tipeKegiatan !== "LAPANGAN" || !adaTranslok) return;
    const lihat = () => {
      if (document.visibilityState === "visible") void muatProgres();
    };
    document.addEventListener("visibilitychange", lihat);
    return () => document.removeEventListener("visibilitychange", lihat);
  }, [tipeKegiatan, adaTranslok, muatProgres]);

  const tahapProgres = (t: number): TahapProgres | null => progres?.tahap.find((x) => x.tahap === t) ?? null;
  const aktifProgres = tahapProgres(tahap);
  const lapangan = tipeKegiatan === "LAPANGAN";
  const diTahap = tahap <= 5;
  const tanpaTranslok = tahap === 4 && !adaTranslok; // Tahap 4 hanya berisi Pulsa
  const kurang = tanpaTranslok ? [] : (aktifProgres?.items.filter((i) => i.selesai < i.total) ?? []);
  const penugasan = tahapProgres(2)?.items.find((i) => i.kode === "T2_PENUGASAN");

  // Urutan bagian per tahap = urutan kerja; bagian yang tidak boleh diakses tidak dibuat.
  const daftarBagian: { id: string; nama: string }[] = [];
  const tambah = (id: string, nama: string, ada = true) => ada && daftarBagian.push({ id, nama });
  if (tahap === 1) {
    tambah("dokumen", "Dokumen");
    tambah("sesi", lapangan ? "Sesi & Daftar Hadir" : "Daftar Hadir", bisaUbah);
  } else if (tahap === 2) {
    tambah("st", "Surat Tugas");
    tambah("sampel", "Sampel");
    tambah("dokumen", "Dokumen");
    tambah("updating", "Updating SLS", adaUpdating);
  } else if (tahap === 3) {
    tambah("sampel", "Sampel");
    tambah("dokumen", "Dokumen");
    tambah("sesi", "Rapat Evaluasi", bisaUbah);
  } else if (tahap === 4) {
    tambah("verifikasi", "Verifikasi", adaTranslok);
    tambah("spd", "Nomor SPD", adaTranslok);
    tambah("rekap", "Rekap Translok", adaTranslok);
    tambah("cetak", "Cetak Dokumen", adaTranslok && bisaUbah);
    tambah("pulsa", "Pulsa", adaPulsa);
    tambah("dokumen", "Dokumen", adaTranslok);
  } else if (tahap === 5) {
    tambah("nilai", "Penilaian");
    tambah("dokumen", "Dokumen");
  }
  const aktifBagian =
    daftarBagian.find((b) => b.id === bagian)?.id ??
    daftarBagian.find((b) => kurang.some((i) => bagianDari(i.kode) === b.id))?.id ??
    daftarBagian[0]?.id;
  if (diTahap && siap && aktifBagian && !dibuka.includes(`${tahap}:${aktifBagian}`)) setDibuka([...dibuka, `${tahap}:${aktifBagian}`]);

  function pilihTahap(t: number) {
    sudahPilih.current = true;
    // Tahap tanpa isian dilepas (datanya dimuat ulang saat dibuka lagi).
    setDibuka((d) => d.filter((x) => terisi.includes(Number(x.split(":")[0]))));
    setTahap(t);
    setBagian(null);
  }

  function kerjakan(kode: string) {
    const tujuan = bagianDari(kode);
    if (tujuan === "alokasi") return pilihTahap(TAB_ALOKASI);
    setBagian(tujuan);
    requestAnimationFrame(() => areaBagian.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  }

  /** Bagian dipasang saat pertama dibuka, lalu hanya disembunyikan agar isian tidak hilang. */
  const isi = (n: number, id: string, anak: React.ReactNode) => (
    <div hidden={aktifBagian !== id} className="space-y-4">
      {(aktifBagian === id && n === tahap) || dibuka.includes(`${n}:${id}`) ? anak : null}
    </div>
  );

  const alat = [
    { id: TAB_PULSA, nama: "Pulsa", ada: adaPulsa && !lapangan },
  ].filter((a) => a.ada);

  if (!siap) {
    return <div className="mt-4 h-64 animate-pulse rounded-lg border border-gray-200 bg-white" aria-busy="true" />;
  }

  return (
    <section className="mt-4 space-y-4">
      {!bisaUbah && <p className="rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-sm text-gray-700">Mode hanya-lihat.</p>}

      {menunggu > 0 && !(tahap === 4 && aktifBagian === "verifikasi") && (
        <div role="status" className="flex items-center justify-between gap-3 rounded-lg border border-blue-300 bg-blue-50 px-3 py-2 text-sm font-semibold text-blue-900">
          {menunggu} laporan perjalanan menunggu persetujuan Anda
          <button
            type="button"
            onClick={() => {
              pilihTahap(4);
              setBagian("verifikasi");
            }}
            className="ui-btn ui-btn-utama min-h-11 shrink-0 sm:min-h-9"
          >
            Periksa
          </button>
        </div>
      )}

      <nav aria-label="Tahap kegiatan" className="space-y-2">
        {lapangan && (
          <div className="flex flex-col gap-2 sm:flex-row sm:items-stretch">
            <button
              type="button"
              onClick={() => pilihTahap(TAB_ALOKASI)}
              aria-pressed={tahap === TAB_ALOKASI}
              className={`min-h-11 rounded-lg border p-2 text-left sm:w-36 ${penugasan?.selesai ? "border-green-200 bg-green-50" : "border-gray-300 bg-white"} ${tahap === TAB_ALOKASI ? "ring-2 ring-blue-500" : ""}`}
            >
              <span className="block text-xs font-medium text-gray-700">Langkah awal: Alokasi</span>
              <span className={`block text-sm font-semibold ${penugasan?.selesai ? "text-green-700" : "text-gray-700"}`}>
                {!penugasan ? "…" : penugasan.selesai ? `✓ ${penugasan.catatan ?? "Terisi"}` : "Belum diisi"}
              </span>
            </button>
            <span aria-hidden="true" className="hidden self-center text-gray-400 sm:block">›</span>
            <div className="hidden flex-1 grid-cols-5 gap-2 sm:grid">
              {[1, 2, 3, 4, 5].map((n) => {
                const tp = tahapProgres(n);
                if (!daftarTahap.includes(n) || !tp || (n === 4 && !adaTranslok)) {
                  const berlaku = daftarTahap.includes(n);
                  return (
                    <button key={n} type="button" disabled={!berlaku} onClick={() => pilihTahap(n)} className="rounded-lg border border-gray-200 bg-gray-50 p-2 text-left text-xs text-gray-600">
                      {n}. {NAMA_TAHAP[n]}
                      <span className="block">{!berlaku ? "Tidak aktif" : n === 4 && !adaTranslok ? "Pulsa" : ""}</span>
                    </button>
                  );
                }
                return <BarTahap key={n} t={tp} terpilih={tahap === n} onKlik={() => pilihTahap(n)} />;
              })}
            </div>
            <div className="flex justify-between gap-1 sm:hidden">
              {[1, 2, 3, 4, 5].map((n) => {
                const st = n === 4 && !adaTranslok ? undefined : tahapProgres(n)?.status;
                const warna =
                  st === "LENGKAP" || st === "TIDAK_ADA_TARGET" ? "border-green-300 bg-green-50 text-green-800" : st === "SEBAGIAN" ? "border-amber-300 bg-amber-50 text-amber-800" : "border-gray-300 bg-white text-gray-700";
                return (
                  <button
                    key={n}
                    type="button"
                    disabled={!daftarTahap.includes(n)}
                    onClick={() => pilihTahap(n)}
                    aria-pressed={tahap === n}
                    aria-label={`Tahap ${n} ${NAMA_TAHAP[n]}${st ? `, ${NAMA_STATUS_TAHAP[st]}` : ""}`}
                    className={`min-h-11 flex-1 rounded-lg border text-sm font-semibold disabled:opacity-40 ${warna} ${tahap === n ? "ring-2 ring-blue-500" : ""}`}
                  >
                    {st === "LENGKAP" || st === "TIDAK_ADA_TARGET" ? `✓ ${n}` : n}
                  </button>
                );
              })}
            </div>
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2">
          {diTahap && lapangan && <p className="mr-auto text-sm font-semibold text-gray-900 sm:hidden">{tahap}. {NAMA_TAHAP[tahap]}</p>}
          {!lapangan && alat.length > 0 && (
            <button type="button" onClick={() => pilihTahap(1)} aria-pressed={diTahap} className={`min-h-11 rounded-lg border px-3 text-sm font-medium sm:min-h-9 ${diTahap ? "border-blue-500 bg-blue-50 text-blue-700" : "border-gray-300 bg-white"}`}>
              Rapat
            </button>
          )}
          {alat.map((a) => (
            <button
              key={a.id}
              type="button"
              onClick={() => pilihTahap(a.id)}
              aria-pressed={tahap === a.id}
              className={`min-h-11 rounded-lg border px-3 text-sm font-medium sm:min-h-9 ${tahap === a.id ? "border-blue-500 bg-blue-50 text-blue-700" : "border-gray-300 bg-white text-gray-700"}`}
            >
              {a.nama}
            </button>
          ))}
          {progres && progres.persen_total !== null && <p className="ml-auto text-sm text-gray-600">Total {progres.persen_total}%</p>}
        </div>
      </nav>

      {diTahap && kurang.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 text-sm">
          <span className="font-semibold text-amber-800">Kurang:</span>
          {kurang.map((i) => (
            <button
              key={i.kode}
              type="button"
              onClick={() => kerjakan(i.kode)}
              title={i.kurang?.join(", ")}
              className="min-h-11 rounded-lg border border-amber-300 bg-amber-50 px-2.5 text-left text-gray-800 hover:border-amber-500 sm:min-h-8"
            >
              {i.label} <span className="font-semibold tabular-nums">{i.selesai}/{i.total}</span>
            </button>
          ))}
        </div>
      )}

      {diTahap && (daftarBagian.length > 1 || tanpaTranslok) && (
        <div ref={areaBagian} className="flex scroll-mt-2 gap-2 overflow-x-auto p-0.5">
          {daftarBagian.map((b) => {
            const item = aktifProgres?.items.filter((i) => bagianDari(i.kode) === b.id) ?? [];
            const belum = item.some((i) => i.selesai < i.total);
            return (
              <button
                key={b.id}
                type="button"
                onClick={() => setBagian(b.id)}
                aria-pressed={aktifBagian === b.id}
                className={`min-h-11 whitespace-nowrap rounded-full border px-4 text-sm font-medium sm:min-h-9 ${aktifBagian === b.id ? "border-blue-600 bg-blue-600 text-white" : "border-gray-300 bg-white text-gray-700"}`}
              >
                {b.nama}
                {b.id === "verifikasi" && menunggu > 0 && <span className="ml-1.5 rounded-full bg-amber-200 px-1.5 text-xs text-amber-900">{menunggu} menunggu</span>}
                {item.length > 0 && (
                  <>
                    <span aria-hidden="true" className="ml-1.5">{belum ? "!" : "✓"}</span>
                    <span className="sr-only">{belum ? ", belum lengkap" : ", lengkap"}</span>
                  </>
                )}
              </button>
            );
          })}
        </div>
      )}

      {siap &&
        [...new Set([...terisi, tahap])].map((n) => (
          <div key={n} hidden={n !== tahap} className="space-y-4" onChange={() => !terisi.includes(n) && setTerisi((v) => [...v, n])}>
          {n === 1 &&
            bisaUbah &&
            isi(
              n,
              "sesi",
              <>
                {lapangan && (
                  <SesiPanel
                    kegiatanId={kegiatanId}
                    kategori="PELATIHAN"
                    onUbah={() => {
                      setVersiSesi((v) => v + 1);
                      void muatProgres();
                    }}
                  />
                )}
                {/* Hanya tampil bila belum ada sesi pelatihan; bila ada, cetak dari baris sesi. */}
                <DaftarHadir kegiatanId={kegiatanId} kategori="PELATIHAN" versi={versiSesi} />
              </>,
            )}
          {n === 2 && (
            <>
              {isi(
                n,
                "st",
                <SuratTugasPanel
                  kegiatanId={kegiatanId}
                  bisaUbah={bisaUbah}
                  versi={versiTugas}
                  onUbah={() => {
                    setVersiSt((v) => v + 1);
                    void muatProgres();
                  }}
                />,
              )}
              {isi(n, "sampel", <SampelPanel kegiatanId={kegiatanId} bisaUbah={bisaUbah} adaUpdating={adaUpdating} onUbah={() => void muatProgres()} />)}
              {adaUpdating && isi(n, "updating", <UpdatingPanel mode="pantau" kegiatanId={kegiatanId} bisaUbah={bisaUbah} />)}
            </>
          )}
          {n === 3 && (
            <>
              {isi(
                n,
                "sampel",
                <>
                  <SampelTugasPanel kegiatanId={kegiatanId} onUbah={() => void muatProgres()} />
                  {lapangan && <DokumentasiUmumPanel kegiatanId={kegiatanId} />}
                </>,
              )}
              {bisaUbah &&
                isi(
                  n,
                  "sesi",
                  <SesiPanel
                    kegiatanId={kegiatanId}
                    kategori="EVALUASI"
                    onUbah={() => {
                      setVersiSesi((v) => v + 1);
                      void muatProgres();
                    }}
                  />,
                )}
            </>
          )}
          {n === 4 && adaTranslok && (
            <>
              {isi(
                n,
                "verifikasi",
                <VerifikasiPanel
                  key={`ver-${adaBaru}`}
                  kegiatanId={kegiatanId}
                  sertakanMilikSaya
                  onUbah={() => {
                    setVersiVerifikasi((v) => v + 1);
                    void muatProgres();
                  }}
                />,
              )}
              {isi(n, "spd", <SpdPanel key={`spd-${versiVerifikasi}`} kegiatanId={kegiatanId} bisaUbah={bisaUbah} onHapus={() => {
                setVersiVerifikasi((v) => v + 1);
                setAdaBaru((v) => v + 1);
                void muatProgres();
              }} />)}
              {isi(n, "rekap", <RekapTranslokPanel key={`rekap-${versiVerifikasi}`} kegiatanId={kegiatanId} onUbah={() => void muatProgres()} />)}
              {bisaUbah && isi(n, "cetak", <CetakPanel key={`cetak-${versiVerifikasi}-${versiSt}`} kegiatanId={kegiatanId} />)}
            </>
          )}
          {n === 4 && adaPulsa && isi(n, "pulsa", <PulsaPanel kegiatanId={kegiatanId} />)}
          {n === 5 && isi(n, "nilai", <PenilaianPanel ringkas kegiatanId={kegiatanId} onUbah={() => void muatProgres()} />)}
          {!(n === 4 && !adaTranslok) && n <= 5 && isi(n, "dokumen", <DokumenPanel versiSesi={versiSesi} kegiatanId={kegiatanId} tahap={n} bisaUbah={bisaUbah} onUbah={() => void muatProgres()} />)}
          {n === TAB_PULSA && <PulsaPanel kegiatanId={kegiatanId} />}
          {n === TAB_ALOKASI && (
            <>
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
          {adaUpdating && <UpdatingPanel mode="bagi" versi={versiTugas} kegiatanId={kegiatanId} bisaUbah={bisaUbah} />}
            </>
          )}
          </div>
        ))}
    </section>
  );
}

function DokumenPanel({
  kegiatanId,
  tahap,
  bisaUbah,
  onUbah,
  versiSesi,
}: {
  versiSesi: number;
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
  const [kirim, setKirim] = useState<{ nama: string; persen: number } | null>(null);
  const [pesan, setPesan] = useState<Record<string, { tipe: "ok" | "err"; teks: string }>>({});
  const [sibukHapus, setSibukHapus] = useState<string | null>(null);
  const [sesiPilih, setSesiPilih] = useState("");
  const urlDasar = `/api/kegiatan/${kegiatanId}/dokumen`;
  // 11.4: tahap 3 punya pilihan "Umum" (dokumen lapangan di luar rapat).
  const pilihanSesi = data?.sesi.length ? (tahap === 3 ? [{ sesi_id: "", label: "Umum (lapangan)" }, ...data.sesi] : data.sesi) : [];
  const sesiAktif = pilihanSesi.some((s) => s.sesi_id === sesiPilih) ? sesiPilih : pilihanSesi[0]?.sesi_id ?? "";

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
  }, [muat, versiSesi]);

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
      if (sesiAktif) form.append("sesi_id", sesiAktif);
      form.append("file", siap, siap.name);
      try {
        const res = await uploadXhr(urlDasar, form, (persen) => setKirim({ nama: siap.name, persen }));
        const json = (await res.json().catch(() => null)) as { error?: string } | null;
        if (res.ok) sukses.push(asli.name);
        else if (res.status === 413) gagal.push(`${asli.name}: File terlalu besar untuk diunggah.`);
        else gagal.push(`${asli.name}: ${json?.error ?? "Gagal mengunggah."}`);
      } catch {
        gagal.push(`${asli.name}: Koneksi terputus. Cek daftar dulu sebelum mengunggah lagi.`);
      }
    }

    await muat();
    onUbah?.();
    setSibukJenis(null);
    setKirim(null);
    if (sukses.length) toast(`${sukses.length} file berhasil diunggah`, { daftar: sukses });
    if (gagal.length) {
      toast(`${gagal.length} file gagal diunggah.`, { gagal: true });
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

  async function hapus(jenisId: string, docId: string, nama: string) {
    if (sibukHapus) return;
    const ya = await konfirmasi({ judul: "Hapus file?", pesan: `"${nama}" akan dihapus permanen.`, bahaya: true });
    if (!ya) return;
    setSibukHapus(docId);
    try {
      const res = await fetch(`${urlDasar}?doc_id=${encodeURIComponent(docId)}`, { method: "DELETE" });
      const json = (await res.json().catch(() => null)) as { error?: string; driveDihapus?: boolean } | null;
      if (!res.ok) {
        toast(json?.error ?? "Gagal menghapus dokumen.", { gagal: true });
      } else {
        if (json?.driveDihapus === false) toast("Dokumen dihapus dari daftar, tetapi file di Google Drive belum terhapus (hapus manual bila perlu).", { gagal: true });
        else toast(`"${nama}" dihapus`);
      }
    } catch {
      toast("Gagal terhubung ke server.", { gagal: true });
    } finally {
      setSibukHapus(null);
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

  const jenisTampil = pilihanSesi.length
    ? data.jenis.map((j) => ({ ...j, dokumen: j.dokumen.filter((d) => d.sesi_id === sesiAktif) }))
    : data.jenis;
  // Pelatihan: kewajiban per sesi. Tahap lain: unggahan di mana pun memenuhi.
  const wajib = jenisTampil.filter((j) => j.berlaku && j.is_wajib);
  const ringkasan =
    tahap === 1 ? { wajibTotal: wajib.length, wajibTerpenuhi: wajib.filter((j) => j.dokumen.length > 0).length } : data.ringkasan;
  // Wajib yang belum ada tampil paling atas.
  const belumWajib = (j: JenisItem) => (j.berlaku && j.is_wajib && j.dokumen.length === 0 ? 0 : 1);
  const urut = [...jenisTampil].sort((a, b) => belumWajib(a) - belumWajib(b));
  const maksMb = DOKUMEN_MAX_BYTES / (1024 * 1024);

  return (
    <div className={CARD}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-gray-900">Dokumen {NAMA_TAHAP[tahap]}</h2>
        {kirim && <ProgressUpload nama={kirim.nama} persen={kirim.persen} />}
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
        {tahap === 4 && " Laporan perjalanan dinas diisi petugas lewat aplikasi (menu Laporan)."}
      </p>

      {pilihanSesi.length > 0 && (
        <label className="mt-3 block max-w-md text-xs font-medium text-gray-700">
          Dokumen untuk
          <select
            value={sesiAktif}
            disabled={sibukJenis !== null}
            onChange={(e) => {
              setSesiPilih(e.target.value);
              setPesan({});
            }}
            className={`${INPUT} mt-1 w-full`}
          >
            {pilihanSesi.map((s) => (
              <option key={s.sesi_id} value={s.sesi_id}>{s.label}</option>
            ))}
          </select>
        </label>
      )}

      {data.jenis.length === 0 ? (
        <div className="mt-3 rounded-lg border border-dashed border-gray-300 bg-gray-50 p-6 text-center text-sm text-gray-600">
          Admin belum menetapkan daftar dokumen untuk tahap ini (menu Template &amp; Upload → Jenis Upload).
        </div>
      ) : (
        <ul className="mt-3 divide-y divide-gray-200">
          {urut.map((j) => {
            const sibuk = sibukJenis === j.jenis_id;
            const info = pesan[j.jenis_id];
            const izin = j.format_izin.split(",").filter(Boolean);
            return (
              <li key={j.jenis_id} className="py-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-semibold text-gray-900">{j.nama_dokumen}</h3>
                      <span
                        className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${
                          belumWajib(j) === 0 ? "bg-amber-100 text-amber-800" : "bg-gray-100 text-gray-600"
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
                  <details>
                  <summary className="flex min-h-11 cursor-pointer items-center text-sm text-blue-700 sm:min-h-8">Lihat file ({j.dokumen.length})</summary>
                  <ul className="divide-y divide-gray-200">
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
                        {boleh && (
                          <button type="button" disabled={sibukHapus !== null} onClick={() => void hapus(j.jenis_id, d.doc_id, d.judul_file)} className="min-h-11 min-w-11 text-sm font-medium text-red-700 hover:underline disabled:opacity-50 sm:min-h-8">
                            {sibukHapus === d.doc_id ? <Sibuk>Menghapus…</Sibuk> : "Hapus"}
                          </button>
                        )}
                      </li>
                    ))}
                  </ul>
                  </details>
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
        className="min-h-11 shrink-0 rounded-lg bg-blue-600 sm:min-h-9 px-3.5 py-1.5 text-sm font-medium text-white shadow-sm hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {props.sibuk ? <Sibuk>Mengunggah…</Sibuk> : "Unggah file"}
      </button>
    </>
  );
}