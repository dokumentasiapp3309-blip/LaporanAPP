"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { NAMA_STATUS_TUGAS, type StatusTugas } from "@/lib/validators";
import MenuAksi, { klikBaris } from "@/components/MenuAksi";
import { konfirmasi, toast, TombolProses, Skeleton } from "@/components/umpan-balik";
import PilihCari from "@/components/PilihCari";
import { unduhDrive } from "@/lib/unduh-drive";
import { hariIniWIB } from "@/lib/tanggal";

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
  tgl_mulai: string;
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
  dasar_lengkap: boolean;
  yatim: StInfo[];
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
  const [tgl, setTgl] = useState(() => hariIniWIB());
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
  const [cari, setCari] = useState("");
  // Isian nomor yang disunting pengguna tidak ditimpa data server.
  const disunting = useRef(new Set<string>());
  const areaPesan = useRef<HTMLDivElement>(null);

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
        for (const i of json.items) if (i.st && i.st.mode_cetak === "PER_ORANG" && !disunting.current.has(i.tugas_id)) baru[i.tugas_id] = i.st.no_surat;
        return baru;
      });
      setNomorLamp((n) => {
        const baru = { ...n };
        for (const k of semua) if (k.st && !disunting.current.has(k.kunci)) baru[k.kunci] = k.st.no_surat;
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

  useEffect(() => {
    if (!proses) return;
    const tahan = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", tahan);
    return () => window.removeEventListener("beforeunload", tahan);
  }, [proses]);

  useEffect(() => {
    if (galat || hasil?.gagal.length || hasil?.peringatan.length) areaPesan.current?.scrollIntoView({ block: "center" });
  }, [galat, hasil]);

  const pesanMuat = galatMuat && (
    <div role="alert" className="mt-2 flex flex-wrap items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
      <span>{galatMuat}</span>
      <button type="button" onClick={() => void muat()} className="ui-btn ui-btn-sekunder">Coba lagi</button>
    </div>
  );
  if (!data) return pesanMuat || <Skeleton />;
  if (!data) return <Skeleton />;
  if (data.items.length === 0 && data.yatim.length === 0) {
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
  // Cari nama hanya mengubah yang terlihat; centang tetap berlaku.
  const terlihat = tampil.filter((i) => i.nama.toLowerCase().includes(cari.trim().toLowerCase()));
  const tersembunyi = terpilihTampil.filter((i) => !terlihat.includes(i)).length;
  const jumlahSaring = Number(!!saringTugas) + Number(!!saringPegawai);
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
    if (!(await konfirmasi({ judul: `Hapus surat tugas ${st.no_surat}?`, pesan: `Untuk ${label}. File PDF/DOCX dipindah ke Sampah Drive. SPD/SPJ yang sudah dicetak dengan nomor ini tidak ikut berubah.`, labelYa: "Hapus", bahaya: true }))) return;
    setProses(true);
    setGalat(null);
    setHasil(null);
    try {
      const res = await fetch(`${url}?st_id=${encodeURIComponent(st.st_id)}`, { method: "DELETE" });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!res.ok || !json?.ok) return setGalat(json?.error ?? "Gagal menghapus surat tugas.");
      toast(`Surat tugas ${st.no_surat} dihapus`);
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
    <MenuAksi label={`Aksi surat ${label}`} sibuk={proses} aksi={[{ teks: "Hapus surat tugas", nada: "bahaya", jalan: () => void hapus(st, label) }]} />
  );

  // Berkas diunduh lewat aplikasi. Pilihan yang sudah bersurat didahulukan; bila tidak ada, semua yang tampil.
  const bersurat = (lampiran ? aktifLamp.map((k) => ({ st: k.st, pilih: terpilihLamp.has(k.kunci) })) : tampil.map((i) => ({ st: i.st, pilih: terpilih.has(i.tugas_id) })));
  const dipilihAda = bersurat.some((x) => x.st && x.pilih);
  const unik = [...new Map(bersurat.filter((x) => x.st && (!dipilihAda || x.pilih)).map((x) => [x.st!.st_id, x.st!])).values()];

  async function unduh(jenis: "pdf_url" | "docx_url") {
    const tautan = unik.map((st) => st[jenis]).filter(Boolean);
    setProses(true);
    toast(`Memulai unduhan ${tautan.length} berkas. Izinkan bila browser meminta.`);
    await unduhDrive(tautan);
    setProses(false);
  }

  function isiOtomatis() {
    if (!/\{n+\}/.test(pola)) return setGalat("Pola nomor harus memuat {n}, mis. B-{n}/33090/KP.01/12/2026 ({nnn} untuk 001).");
    setGalat(null);
    let n = Math.max(0, Math.floor(Number(mulai) || 1));
    const nomorKe = (x: number) => pola.replace(/\{(n+)\}/g, (_, z: string) => String(x).padStart(z.length, "0"));
    if (lampiran) {
      const baru = { ...nomorLamp };
      for (const k of aktifLamp) {
        if (!terpilihLamp.has(k.kunci)) continue;
        baru[k.kunci] = nomorKe(n++);
        disunting.current.add(k.kunci);
      }
      setNomorLamp(baru);
      return;
    }
    const baru = { ...nomor };
    for (const i of terpilihTampil) {
      baru[i.tugas_id] = nomorKe(n++);
      disunting.current.add(i.tugas_id);
    }
    setNomor(baru);
  }

  async function selesai(total: Hasil) {
    setProses(false);
    setInfo(null);
    setHasil(total);
    if (total.berhasil.length) toast(`${total.berhasil.length} surat tugas dibuat`, { daftar: total.berhasil.map((b) => b.nama) });
    // Yang berhasil dibuat dilepas centangnya; yang gagal tetap tercentang untuk dicoba lagi.
    const jadi = new Set(total.berhasil.map((b) => b.tugas_id ?? b.kunci));
    for (const k of jadi) if (k) disunting.current.delete(k);
    setPilih((p) => p.filter((id) => !jadi.has(id)));
    setPilihLamp((p) => p.filter((s) => !jadi.has(s)));
    await muat();
    if (total.berhasil.length) onUbah?.();
  }

  const pesanGanti = "File lama dipindah ke Sampah Drive. SPD/SPJ yang sudah dicetak dengan nomor lama tidak ikut berubah.";
  const PERIKSA_NOMOR = "Proses tidak selesai seluruhnya. Periksa nomor surat: bisa ada nomor yang sementara ganda. Buat ulang yang belum berhasil.";

  async function buat() {
    if (!data) return;
    const daftar = terpilihTampil;
    const kosong = daftar.find((i) => !(nomor[i.tugas_id] ?? "").trim());
    if (kosong) return setGalat(`Nomor surat ${kosong.nama} belum diisi.`);
    if (!pejabat) return setGalat("Pilih pejabat penandatangan.");
    if (dibuatUlang > 0 && !(await konfirmasi({ judul: `Ganti ${dibuatUlang} surat tugas lama?`, pesan: pesanGanti, bahaya: true }))) return;

    setProses(true);
    setGalat(null);
    setHasil(null);
    const digantiSt = daftar.flatMap((i) => (i.st ? [i.st.st_id] : []));
    const total: Hasil = { berhasil: [], gagal: [], peringatan: [] };
    try {
      for (let a = 0; a < daftar.length; a += data.maks_sekali) {
        const bagian = daftar.slice(a, a + data.maks_sekali);
        setInfo(`Membuat surat tugas ${Math.min(a + bagian.length, daftar.length)} dari ${daftar.length}…`);
        const res = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            tgl_surat: tgl,
            diganti_st: digantiSt,
            pejabat_ttd_id: pejabat,
            items: bagian.map((i) => ({ tugas_id: i.tugas_id, no_surat: nomor[i.tugas_id] })),
          }),
        });
        const json = (await res.json().catch(() => null)) as (Partial<Hasil> & { ok?: boolean; error?: string }) | null;
        if (!res.ok || !json || json.error) {
          setGalat(json?.error ?? "Gagal membuat surat tugas.");
          break;
        }
        total.berhasil.push(...(json.berhasil ?? []));
        total.gagal.push(...(json.gagal ?? []));
        for (const p of json.peringatan ?? []) if (!total.peringatan.includes(p)) total.peringatan.push(p);
      }
    } catch {
      setGalat("Gagal terhubung ke server.");
    } finally {
      if (digantiSt.length && total.berhasil.length < daftar.length) total.peringatan.push(PERIKSA_NOMOR);
      await selesai(total);
    }
  }

  async function buatLampiran() {
    if (!data) return;
    const daftar = aktifLamp.filter((k) => terpilihLamp.has(k.kunci));
    const kosong = daftar.find((k) => !(nomorLamp[k.kunci] ?? "").trim());
    if (kosong) return setGalat(`Nomor surat ${kosong.nama_kelompok} belum diisi.`);
    if (!pejabat) return setGalat("Pilih pejabat penandatangan.");
    if (dibuatUlangLamp > 0 && !(await konfirmasi({ judul: `Ganti ${dibuatUlangLamp} surat lampiran lama?`, pesan: pesanGanti, bahaya: true }))) return;

    setProses(true);
    setGalat(null);
    setHasil(null);
    const total: Hasil = { berhasil: [], gagal: [], peringatan: [] };
    const digantiSt = daftar.flatMap((k) => (k.st ? [k.st.st_id] : []));
    try {
      for (let a = 0; a < daftar.length; a++) {
        const k = daftar[a];
        setInfo(`Membuat surat lampiran ${a + 1} dari ${daftar.length}…`);
        const res = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            mode: "LAMPIRAN",
            gabung,
            tgl_surat: tgl,
            pejabat_ttd_id: pejabat,
            diganti_st: digantiSt,
            items: [{ status_tugas: k.status_tugas, jenis: k.jenis, no_surat: nomorLamp[k.kunci] }],
          }),
        });
        const json = (await res.json().catch(() => null)) as (Partial<Hasil> & { ok?: boolean; error?: string }) | null;
        if (!res.ok || !json || json.error) {
          setGalat(json?.error ?? "Gagal membuat surat tugas.");
          break;
        }
        total.berhasil.push(...(json.berhasil ?? []));
        total.gagal.push(...(json.gagal ?? []));
        for (const p of json.peringatan ?? []) if (!total.peringatan.includes(p)) total.peringatan.push(p);
      }
    } catch {
      setGalat("Gagal terhubung ke server.");
    } finally {
      if (digantiSt.length && total.berhasil.length < daftar.length) total.peringatan.push(PERIKSA_NOMOR);
      await selesai(total);
    }
  }

  const templateSiap = lampiran ? data.template_lampiran_siap : data.template_siap;
  const kodeTemplate = lampiran ? "ST_LAMPIRAN" : "ST_INDIVIDU";
  const mulaiAwal = (lampiran ? [] : terpilihTampil.map((i) => i.tgl_mulai)).filter(Boolean).sort()[0] ?? (lampiran ? data.items.map((i) => i.tgl_mulai).filter(Boolean).sort()[0] : undefined);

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

      <p className="mt-2.5 text-sm font-medium text-gray-700">
        {data.items.filter((i) => i.st).length} dari {data.items.length} petugas sudah punya surat
      </p>
      {unik.length > 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <span className="text-xs text-gray-600">Unduh {unik.length} surat {dipilihAda ? "terpilih" : "yang tampil"}:</span>
          {(["pdf_url", "docx_url"] as const).map((j) => (
            <button key={j} type="button" disabled={proses} onClick={() => void unduh(j)} className="ui-btn ui-btn-sekunder">
              {j === "pdf_url" ? "PDF" : "DOCX"}
            </button>
          ))}
        </div>
      )}

      <details className="mt-2 text-xs leading-relaxed text-gray-500">
        <summary className="min-h-11 cursor-pointer py-3 font-medium text-gray-700 sm:min-h-0 sm:py-1">Cara kerja</summary>
        {lampiran
          ? "Default: satu surat per status tugas (Pencacah / Pengawas / Supervisor) untuk Mitra dan ASN secara terpisah, masing-masing bernomor sendiri; centang \"Gabungkan\" untuk satu surat per status tugas. Petugas dicantumkan di tabel lampiran (PDF & DOCX). Memilih kelompok yang sudah punya surat membuatnya ulang dengan daftar petugas terbaru."
          : "Satu surat tugas per petugas dengan nomor berbeda (PDF & DOCX). Memilih petugas yang sudah punya surat membuatnya ulang."}{" "}
        Hasil disimpan di folder Drive kegiatan, sub-folder Persiapan.
      </details>

      {pesanMuat}
      {bisaUbah && !data.dasar_lengkap && (
        <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
          Dasar Surat Tugas belum lengkap. Isi di menu Kegiatan &gt; Ubah (pengirim, nomor, tanggal, perihal).
        </p>
      )}
      {data.yatim.length > 0 && bisaUbah && (
        <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
          <p className="font-medium">Surat tanpa petugas (nomornya masih terpakai):</p>
          {data.yatim.map((st) => (
            <div key={st.st_id} className="mt-1 flex flex-wrap items-center gap-2">
              <span>{st.no_surat}</span>
              <TautanBerkas st={st} />
              {tombolHapus(st, "surat tanpa petugas")}
            </div>
          ))}
        </div>
      )}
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
            {mulaiAwal && tgl > mulaiAwal && <p className="mt-1 text-xs text-amber-800">Tanggal surat sesudah tanggal mulai tugas ({mulaiAwal}).</p>}
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-gray-700">Pejabat penandatangan</label>
            <PilihCari
              value={pejabat}
              onChange={setPejabat}
              label="Pejabat penandatangan"
              className={`${inp} w-full`}
              opsi={data.users.map((u) => ({ value: u.user_id, label: u.jabatan && u.jabatan !== "-" ? `${u.nama_lengkap} — ${u.jabatan}` : u.nama_lengkap }))}
            />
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
          <div className="mt-3 flex flex-wrap items-start gap-2">
            <input type="search" value={cari} onChange={(e) => setCari(e.target.value)} placeholder="Cari nama" aria-label="Cari nama petugas" className={`${inp} min-h-11 w-full sm:min-h-9 sm:w-64`} />
            <details className="text-sm">
              <summary className="flex min-h-11 cursor-pointer items-center text-blue-700 sm:min-h-9">Filter{jumlahSaring ? ` (${jumlahSaring})` : ""}</summary>
              <div className="flex flex-wrap gap-2">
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
              </div>
            </details>
            <span className="ml-auto self-center text-xs text-gray-500">
              Tampil {terlihat.length} dari {data.items.length}
            </span>
          </div>
          {bisaUbah && tersembunyi > 0 && <p className="mt-1 text-xs text-amber-800">{tersembunyi} petugas tercentang tidak terlihat karena pencarian, tetapi tetap ikut dibuat.</p>}

          <div className="mt-2 flex flex-wrap items-center gap-3 text-xs">
            <span className="font-medium text-gray-700">{bisaUbah ? `${terpilihTampil.length} petugas dipilih` : `${tampil.length} petugas`}</span>
            {bisaUbah && (
              <>
                <button type="button" onClick={() => setPilih(bawaanOrang(terlihat))} className="font-medium text-blue-700 hover:underline">
                  Pilih yang belum punya surat
                </button>
                <button type="button" onClick={() => setPilih(terlihat.filter(dapatDipilih).map((i) => i.tugas_id))} className="font-medium text-blue-700 hover:underline">
                  Pilih semua
                </button>
                <button type="button" onClick={() => setPilih([])} className="text-gray-600 hover:underline">
                  Kosongkan
                </button>
              </>
            )}
          </div>

          {terlihat.length === 0 ? (
            <p className="mt-2 rounded-lg border border-gray-200 px-3 py-3 text-sm text-gray-500">Tidak ada petugas yang cocok.</p>
          ) : (
            <table className="ui-daftar mt-2 w-full rounded-lg border border-gray-200 text-left text-sm">
              <thead className="bg-slate-50 text-xs text-slate-600">
                <tr>
                  {bisaUbah && <th className="w-12 px-3 py-2"><span className="sr-only">Pilih</span></th>}
                  <th className="px-3 py-2">Nama</th>
                  <th className="px-3 py-2">Nomor surat</th>
                  <th className="px-3 py-2">Berkas</th>
                  <th className="w-16 px-3 py-2"><span className="sr-only">Aksi</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {terlihat.map((i) => (
                  <tr key={i.tugas_id} {...(bisaUbah && dapatDipilih(i) ? klikBaris(() => ganti(i.tugas_id)) : {})}>
                    {bisaUbah && (
                      <td className="px-3 py-2">
                        <input type="checkbox" aria-label={`Pilih ${i.nama}`} className="h-5 w-5" checked={terpilih.has(i.tugas_id)} disabled={!dapatDipilih(i)} onChange={() => ganti(i.tugas_id)} />
                      </td>
                    )}
                    <td className="px-3 py-2">
                      <div className="font-medium text-gray-900">{i.nama}</div>
                      <div className="text-xs text-gray-500">
                        {NAMA_STATUS_TUGAS[i.status_tugas] ?? i.status_tugas}
                        {i.status_pegawai ? `, ${i.status_pegawai === "ASN" ? "ASN" : "Mitra"}` : ""}
                      </div>
                    </td>
                    <td className="px-3 py-2" data-label="Nomor surat">
                      {bisaUbah && dapatDipilih(i) ? (
                        <input
                          value={nomor[i.tugas_id] ?? ""}
                          onChange={(e) => {
                            disunting.current.add(i.tugas_id);
                            setNomor((n) => ({ ...n, [i.tugas_id]: e.target.value }));
                          }}
                          aria-label={`Nomor surat ${i.nama}`}
                          placeholder="Nomor surat"
                          maxLength={100}
                          className={`${inp} min-h-11 w-full max-w-64 sm:min-h-9`}
                        />
                      ) : (
                        <span className="text-gray-600">{i.st?.no_surat ?? "-"}</span>
                      )}
                    </td>
                    <td className="px-3 py-2 text-xs" data-label="Berkas">
                      {i.st ? (
                        <span className="inline-flex flex-wrap items-center gap-2">
                          {i.st.mode_cetak !== "PER_ORANG" && <span className="rounded bg-gray-100 px-1.5 py-0.5 text-gray-600">Mode Lampiran</span>}
                          <TautanBerkas st={i.st} />
                        </span>
                      ) : (
                        <span className="text-gray-500">Belum dibuat</span>
                      )}
                    </td>
                    <td className="px-3 py-2" data-aksi>
                      {bisaUbah && i.st?.mode_cetak === "PER_ORANG" && tombolHapus(i.st, i.nama)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {bisaUbah && (
            <div className="sticky bottom-0 z-10 -mx-4 mt-4 flex flex-wrap items-center gap-3 border-t border-gray-200 bg-white px-4 py-3 sm:-mx-5 sm:px-5">
              <TombolProses
                type="button"
                sibuk={proses}
                teksSibuk="Memproses…"
                onClick={() => void buat()}
                disabled={!data.template_siap || !data.dasar_lengkap || terpilihTampil.length === 0}
              >
                Buat {terpilihTampil.length} surat tugas
              </TombolProses>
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
              <div key={k.kunci} {...(bisaUbah && dapatDipilihLamp(k) ? klikBaris(() => gantiLamp(k.kunci)) : {})} className={`flex flex-wrap items-center gap-2.5 px-3 py-2.5 text-sm ${bisaUbah && dapatDipilihLamp(k) ? "cursor-pointer hover:bg-blue-50" : ""}`}>
                {bisaUbah && (
                  <input type="checkbox" aria-label={`Pilih ${k.nama_kelompok}`} className="h-5 w-5" checked={terpilihLamp.has(k.kunci)} disabled={!dapatDipilihLamp(k)} onChange={() => gantiLamp(k.kunci)} />
                )}
                <div className="min-w-0 flex-1 basis-48">
                  <div className="font-medium text-gray-900">
                    {k.nama_kelompok} <span className="font-normal text-gray-500">· {k.jumlah} petugas</span>
                  </div>
                  <details className="text-xs text-gray-500">
                    <summary className="cursor-pointer py-1">
                      {k.nama.slice(0, 4).join(", ")}
                      {k.nama.length > 4 ? `, +${k.nama.length - 4} lainnya` : ""}
                    </summary>
                    <p>{k.nama.join(", ")}</p>
                  </details>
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
                    onChange={(e) => {
                      disunting.current.add(k.kunci);
                      setNomorLamp((n) => ({ ...n, [k.kunci]: e.target.value }));
                    }}
                    aria-label={`Nomor surat ${k.nama_kelompok}`}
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
            <div className="sticky bottom-0 z-10 -mx-4 mt-4 flex flex-wrap items-center gap-3 border-t border-gray-200 bg-white px-4 py-3 sm:-mx-5 sm:px-5">
              <TombolProses
                type="button"
                sibuk={proses}
                teksSibuk="Memproses…"
                onClick={() => void buatLampiran()}
                disabled={!data.template_lampiran_siap || !data.dasar_lengkap || pilihLamp.length === 0}
              >
                Buat {pilihLamp.length} surat tugas lampiran
              </TombolProses>
              {info && <span className="text-xs text-gray-600">{info}</span>}
            </div>
          )}
        </>
      )}

      <div ref={areaPesan}>
      {galat && <p role="alert" className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{galat}</p>}
      {hasil && (
        <div className="mt-3 space-y-1.5 text-xs">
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
    </div>
  );
}