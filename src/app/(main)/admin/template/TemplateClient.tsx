"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import KatalogField from "./KatalogField";
import KategoriDokumentasi from "./KategoriDokumentasi";
import PeriksaTemplate from "./PeriksaTemplate";
import MenuAksi, { klikBaris } from "@/components/MenuAksi";
import { konfirmasi, toast, TombolProses, Skeleton } from "@/components/umpan-balik";
import {
  FORMAT_IZIN_OPSI,
  KODE_TEMPLATE_STANDAR,
  NAMA_TAHAP,
  TAHAP_MAX,
  TAHAP_MIN,
  TIPE_KEGIATAN_UPLOAD,
  parseGoogleDocId,
  urlBukaGoogleDoc,
} from "@/lib/validators";

/* ---------- util ---------- */

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, init);
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((j as { error?: string })?.error ?? "Terjadi kesalahan.");
  return j as T;
}

function kirim(method: string, body: unknown): RequestInit {
  return { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) };
}

const INPUT = "min-h-11 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500";
const BTN_UTAMA = "ui-btn ui-btn-utama min-h-11 sm:min-h-9";
const BTN_SEKUNDER = "ui-btn ui-btn-sekunder min-h-11 sm:min-h-9";
const TAUTAN = "text-left font-medium text-gray-900 hover:text-blue-700";

function Modal({ judul, onTutup, children }: { judul: string; onTutup: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-4">
      <div className="my-8 w-full max-w-xl rounded-lg bg-white shadow-xl" role="dialog" aria-modal="true" aria-label={judul}>
        <div className="flex items-center justify-between border-b border-gray-200 px-5 py-3">
          <h2 className="text-base font-semibold text-gray-900">{judul}</h2>
          <button onClick={onTutup} aria-label="Tutup" className="min-h-11 min-w-11 rounded text-gray-500 hover:bg-gray-100">
            ✕
          </button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}

function Label({ teks, children }: { teks: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-medium text-gray-700">{teks}</span>
      {children}
    </label>
  );
}

function Badge({ warna, children }: { warna: "hijau" | "abu" | "biru"; children: React.ReactNode }) {
  const kelas = { hijau: "bg-green-100 text-green-700", abu: "bg-gray-100 text-gray-600", biru: "bg-blue-100 text-blue-700" }[warna];
  return <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium ${kelas}`}>{children}</span>;
}

/* ---------- Tab Template Dokumen ---------- */

interface TemplateItem {
  template_id: string;
  kode_template: string;
  nama_template: string;
  google_doc_id: string;
  daftar_placeholder: string[];
  is_aktif: boolean;
}

interface FormTemplate {
  template_id?: string;
  kode_template: string;
  nama_template: string;
  link: string;
  placeholder_teks: string;
  is_aktif: boolean;
}

const FORM_TEMPLATE_KOSONG: FormTemplate = { kode_template: "", nama_template: "", link: "", placeholder_teks: "", is_aktif: true };

function PanelTemplate() {
  const [items, setItems] = useState<TemplateItem[]>([]);
  const [memuat, setMemuat] = useState(true);
  const [galat, setGalat] = useState("");
  const [form, setForm] = useState<FormTemplate | null>(null);
  const [menyimpan, setMenyimpan] = useState(false);
  const [galatForm, setGalatForm] = useState("");
  const [periksa, setPeriksa] = useState<TemplateItem | null>(null);
  const [sibukId, setSibukId] = useState("");

  const muat = useCallback(async () => {
    setMemuat(true);
    setGalat("");
    try {
      const r = await api<{ items: TemplateItem[] }>("/api/admin/template");
      setItems(r.items);
    } catch (e) {
      setGalat(e instanceof Error ? e.message : "Gagal memuat.");
    } finally {
      setMemuat(false);
    }
  }, []);

  useEffect(() => {
    muat();
  }, [muat]);

  const belumAda = useMemo(
    () => KODE_TEMPLATE_STANDAR.filter((k) => !items.some((i) => i.kode_template === k.kode)),
    [items]
  );

  function bukaTambah(kode?: string) {
    const std = KODE_TEMPLATE_STANDAR.find((k) => k.kode === kode);
    setGalatForm("");
    setForm({
      ...FORM_TEMPLATE_KOSONG,
      kode_template: std?.kode ?? "",
      nama_template: std?.nama ?? "",
      placeholder_teks: std ? std.placeholder.join("\n") : "",
    });
  }

  function bukaUbah(t: TemplateItem) {
    setGalatForm("");
    setForm({
      template_id: t.template_id,
      kode_template: t.kode_template,
      nama_template: t.nama_template,
      link: t.google_doc_id,
      placeholder_teks: t.daftar_placeholder.join("\n"),
      is_aktif: t.is_aktif,
    });
  }

  function ubahKode(v: string) {
    setForm((f) => {
      if (!f) return f;
      const kode = v.toUpperCase();
      const std = KODE_TEMPLATE_STANDAR.find((k) => k.kode === kode);
      return {
        ...f,
        kode_template: kode,
        nama_template: std && !f.nama_template ? std.nama : f.nama_template,
        placeholder_teks: std && !f.placeholder_teks ? std.placeholder.join("\n") : f.placeholder_teks,
      };
    });
  }

  async function simpan() {
    if (!form) return;
    setMenyimpan(true);
    setGalatForm("");
    try {
      const isi = {
        nama_template: form.nama_template,
        google_doc_id: form.link,
        daftar_placeholder: form.placeholder_teks,
        is_aktif: form.is_aktif,
      };
      if (form.template_id) {
        await api("/api/admin/template", kirim("PUT", { template_id: form.template_id, ...isi }));
      } else {
        await api("/api/admin/template", kirim("POST", { kode_template: form.kode_template, ...isi }));
      }
      setForm(null);
      toast(`Template "${form.nama_template}" tersimpan`);
      await muat();
    } catch (e) {
      setGalatForm(e instanceof Error ? e.message : "Gagal menyimpan.");
    } finally {
      setMenyimpan(false);
    }
  }

  async function toggleAktif(t: TemplateItem) {
    if (sibukId) return;
    if (t.is_aktif) {
      const ya = await konfirmasi({ judul: "Nonaktifkan template?", pesan: `Template ${t.kode_template} tidak akan dipakai saat membuat dokumen sampai diaktifkan lagi.`, bahaya: true });
      if (!ya) return;
    }
    setSibukId(t.template_id);
    setGalat("");
    try {
      await api("/api/admin/template", kirim("PUT", { template_id: t.template_id, is_aktif: !t.is_aktif }));
      toast(`Template "${t.nama_template}" ${t.is_aktif ? "dinonaktifkan" : "diaktifkan"}`);
      await muat();
    } catch (e) {
      toast(e instanceof Error ? e.message : "Gagal mengubah status.", { gagal: true });
    } finally {
      setSibukId("");
    }
  }

  const idTerurai = form ? parseGoogleDocId(form.link) : null;

  return (
    <div className="space-y-4">
      {periksa && (
        <Modal judul={`Periksa ${periksa.kode_template}`} onTutup={() => setPeriksa(null)}>
          <PeriksaTemplate templateId={periksa.template_id} onTersimpan={muat} />
        </Modal>
      )}
      <details className="text-sm text-gray-600">
        <summary className="flex min-h-11 cursor-pointer items-center text-blue-700 sm:min-h-8">Cara pakai</summary>
        <p>
        Tempel <b>link Google Docs</b> (atau ID-nya) untuk tiap kode template; sistem mengurai ID otomatis. Dokumen harus
        milik akun Google yang dipakai aplikasi, atau dibagikan ke akun itu. Gunakan placeholder berbentuk{" "}
        <code className="rounded bg-white px-1">{"{{nama_kunci}}"}</code> di dalam dokumen.
        </p>
      </details>

      <div className="flex items-center justify-between">
        <h2 className="text-base font-semibold text-gray-900">Template Dokumen</h2>
        <button onClick={() => bukaTambah()} className={BTN_UTAMA}>
          Tambah template
        </button>
      </div>

      {galat && <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{galat}</div>}

      <div className="rounded-lg border border-gray-200 bg-white shadow-sm">
        <table className="ui-daftar w-full text-left text-sm">
          <thead className="bg-gray-50 text-xs font-semibold text-gray-600">
            <tr>
              <th className="px-4 py-3">Template</th>
              <th className="px-4 py-3">Placeholder</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {memuat && items.length === 0 && (
              <tr>
                <td colSpan={4} className="px-4 py-6 text-center text-gray-500"><Skeleton /></td>
              </tr>
            )}
            {!(memuat && items.length === 0) && !galat && belumAda.map((k) => (
              <tr key={k.kode} {...klikBaris(() => bukaTambah(k.kode))}>
                <td className="px-4 py-3">
                  <button type="button" onClick={() => bukaTambah(k.kode)} className={TAUTAN}>{k.nama}</button>
                  <span className="block font-mono text-xs text-gray-500">{k.kode}</span>
                </td>
                <td className="px-4 py-3 text-gray-400">-</td>
                <td className="px-4 py-3"><Badge warna="abu">Belum diisi</Badge></td>
                <td className="px-4 py-3" />
              </tr>
            ))}
            {items.map((t) => (
              <tr key={t.template_id} {...klikBaris(() => bukaUbah(t))}>
                <td className="px-4 py-3">
                  <button type="button" onClick={() => bukaUbah(t)} className={TAUTAN}>{t.nama_template}</button>
                  <span className="block font-mono text-xs text-gray-500">{t.kode_template}</span>
                </td>
                <td data-label="Placeholder" className="px-4 py-3">{t.daftar_placeholder.length} kunci</td>
                <td className="px-4 py-3">{t.is_aktif ? <Badge warna="hijau">Aktif</Badge> : <Badge warna="abu">Nonaktif</Badge>}</td>
                <td data-aksi className="px-4 py-3 text-right">
                  <MenuAksi
                    label={`Lainnya untuk ${t.nama_template}`}
                    sibuk={sibukId === t.template_id}
                    aksi={[
                      { teks: "Periksa dokumen", jalan: () => setPeriksa(t) },
                      { teks: "Buka di Docs", jalan: () => window.open(urlBukaGoogleDoc(t.google_doc_id), "_blank", "noopener,noreferrer") },
                      { teks: t.is_aktif ? "Nonaktifkan" : "Aktifkan", nada: t.is_aktif ? "awas" : "baik", jalan: () => toggleAktif(t) },
                    ]}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {form && (
        <Modal judul={form.template_id ? "Ubah template" : "Tambah template"} onTutup={() => setForm(null)}>
          <div className="space-y-4">
            <Label teks="Kode template">
              <input
                list="kode-standar"
                value={form.kode_template}
                onChange={(e) => ubahKode(e.target.value)}
                disabled={!!form.template_id}
                placeholder="mis. KWITANSI"
                className={`${INPUT} font-mono disabled:bg-gray-100`}
              />
              <datalist id="kode-standar">
                {KODE_TEMPLATE_STANDAR.map((k) => (
                  <option key={k.kode} value={k.kode}>
                    {k.nama}
                  </option>
                ))}
              </datalist>
            </Label>
            <Label teks="Nama template">
              <input value={form.nama_template} onChange={(e) => setForm({ ...form, nama_template: e.target.value })} className={INPUT} />
            </Label>
            <Label teks="Link atau ID Google Docs">
              <input
                value={form.link}
                onChange={(e) => setForm({ ...form, link: e.target.value })}
                placeholder="https://docs.google.com/document/d/…/edit"
                className={INPUT}
              />
              {form.link.trim() !== "" &&
                (idTerurai ? (
                  <span className="mt-1 block break-all text-xs text-green-700">ID terdeteksi: {idTerurai}</span>
                ) : (
                  <span className="mt-1 block text-xs text-red-600">
                    Bukan link/ID Google Docs yang valid (Sheets, Slides, dan link &quot;terbit ke web&quot; tidak dapat dipakai).
                  </span>
                ))}
            </Label>
            <details>
              <summary className="flex min-h-11 cursor-pointer items-center text-sm text-blue-700 sm:min-h-8">Daftar placeholder</summary>
            <Label teks="Daftar placeholder (satu per baris)">
              <textarea
                value={form.placeholder_teks}
                onChange={(e) => setForm({ ...form, placeholder_teks: e.target.value })}
                rows={6}
                className={`${INPUT} font-mono text-xs`}
                placeholder="no_spd&#10;nama_pelaksana"
              />
              <span className="mt-1 block text-xs text-gray-500">
                Tanpa kurung {"{{ }}"}. Dikosongkan = memakai daftar standar untuk kode ini (bila ada). Hanya catatan: diperbarui otomatis dari isi dokumen saat tombol Periksa ditekan.
              </span>
            </Label>
            </details>
            <label className="flex items-center gap-2 text-sm text-gray-700">
              <input type="checkbox" checked={form.is_aktif} onChange={(e) => setForm({ ...form, is_aktif: e.target.checked })} />
              Aktif (dipakai saat membuat dokumen)
            </label>

            {galatForm && <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{galatForm}</div>}

            <div className="flex justify-end gap-2">
              <button onClick={() => setForm(null)} className={BTN_SEKUNDER}>
                Batal
              </button>
              <TombolProses sibuk={menyimpan} teksSibuk="Menyimpan..." onClick={simpan} className={BTN_UTAMA}>
                Simpan
              </TombolProses>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

/* ---------- Tab Jenis Upload ---------- */

interface JenisItem {
  jenis_id: string;
  tipe_kegiatan: string;
  tahap: number | null;
  nama_dokumen: string;
  is_wajib: boolean;
  format_izin: string;
  urutan: number | null;
}

interface FormJenis {
  jenis_id?: string;
  tipe_kegiatan: string;
  tahap: number;
  nama_dokumen: string;
  is_wajib: boolean;
  format: string[];
  urutan: string;
}

const FORM_JENIS_KOSONG: FormJenis = { tipe_kegiatan: "SEMUA", tahap: 1, nama_dokumen: "", is_wajib: false, format: ["pdf", "jpg", "jpeg", "png"], urutan: "" };

function PanelJenis() {
  const [items, setItems] = useState<JenisItem[]>([]);
  const [memuat, setMemuat] = useState(true);
  const [galat, setGalat] = useState("");
  const [fTipe, setFTipe] = useState("");
  const [fTahap, setFTahap] = useState("");
  const [sibukId, setSibukId] = useState("");
  const [form, setForm] = useState<FormJenis | null>(null);
  const [menyimpan, setMenyimpan] = useState(false);
  const [galatForm, setGalatForm] = useState("");

  const muat = useCallback(async () => {
    setMemuat(true);
    setGalat("");
    try {
      const p = new URLSearchParams();
      if (fTipe) p.set("tipe", fTipe);
      if (fTahap) p.set("tahap", fTahap);
      const r = await api<{ items: JenisItem[] }>(`/api/admin/jenis-upload?${p.toString()}`);
      setItems(r.items);
    } catch (e) {
      setGalat(e instanceof Error ? e.message : "Gagal memuat.");
    } finally {
      setMemuat(false);
    }
  }, [fTipe, fTahap]);

  useEffect(() => {
    muat();
  }, [muat]);

function bukaUbah(j: JenisItem) {
    const tahapAman =
      typeof j.tahap === "number" && Number.isInteger(j.tahap) && j.tahap >= TAHAP_MIN && j.tahap <= TAHAP_MAX
        ? j.tahap
        : TAHAP_MIN;

    setGalatForm("");
    setForm({
      jenis_id: j.jenis_id,
      tipe_kegiatan: j.tipe_kegiatan,
      tahap: tahapAman,
      nama_dokumen: j.nama_dokumen,
      is_wajib: j.is_wajib,
      format: j.format_izin.split(",").filter(Boolean),
      urutan: j.urutan === null ? "" : String(j.urutan),
    });
  }

async function simpan() {
    if (!form) return;
    setMenyimpan(true);
    setGalatForm("");
    try {
      const tahapNum = Number(form.tahap);
      const tahapKirim =
        form.tipe_kegiatan === "RAPAT_RUTIN"
          ? TAHAP_MIN
          : Number.isInteger(tahapNum) && tahapNum >= TAHAP_MIN && tahapNum <= TAHAP_MAX
            ? tahapNum
            : TAHAP_MIN;

      const isi = {
        tipe_kegiatan: form.tipe_kegiatan,
        tahap: tahapKirim,
        nama_dokumen: form.nama_dokumen,
        is_wajib: form.is_wajib,
        format_izin: form.format.join(","),
        urutan: form.urutan.trim() === "" ? null : form.urutan.trim(),
      };
      if (form.jenis_id) await api("/api/admin/jenis-upload", kirim("PUT", { jenis_id: form.jenis_id, ...isi }));
      else await api("/api/admin/jenis-upload", kirim("POST", isi));
      setForm(null);
      toast(`Jenis upload "${form.nama_dokumen}" tersimpan`);
      await muat();
    } catch (e) {
      setGalatForm(e instanceof Error ? e.message : "Gagal menyimpan.");
    } finally {
      setMenyimpan(false);
    }
  }

  async function hapus(j: JenisItem) {
    if (sibukId) return;
    const ya = await konfirmasi({ judul: "Hapus jenis upload?", pesan: `"${j.nama_dokumen}" akan dihapus permanen.`, bahaya: true });
    if (!ya) return;
    setSibukId(j.jenis_id);
    setGalat("");
    try {
      await api(`/api/admin/jenis-upload?jenis_id=${encodeURIComponent(j.jenis_id)}`, { method: "DELETE" });
      toast(`Jenis upload "${j.nama_dokumen}" dihapus`);
      await muat();
    } catch (e) {
      toast(e instanceof Error ? e.message : "Gagal menghapus.", { gagal: true });
    } finally {
      setSibukId("");
    }
  }

  function toggleFormat(f: string) {
    setForm((s) => (s ? { ...s, format: s.format.includes(f) ? s.format.filter((x) => x !== f) : [...s.format, f] } : s));
  }

  return (
    <div className="space-y-4">
      <details className="text-sm text-gray-600">
        <summary className="flex min-h-11 cursor-pointer items-center text-blue-700 sm:min-h-8">Cara pakai</summary>
        <p>
        Daftar dokumen default yang diunggah pada tiap tahap kegiatan. Tipe <b>SEMUA</b> berlaku untuk Rapat Rutin dan Lapangan; Rapat Rutin hanya
        memiliki Tahap 1.
        </p>
      </details>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2">
          <select value={fTipe} onChange={(e) => setFTipe(e.target.value)} className={`${INPUT} w-auto`} aria-label="Filter tipe kegiatan">
            <option value="">Semua tipe</option>
            {TIPE_KEGIATAN_UPLOAD.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
          <select value={fTahap} onChange={(e) => setFTahap(e.target.value)} className={`${INPUT} w-auto`} aria-label="Filter tahap">
            <option value="">Semua tahap</option>
            {Array.from({ length: TAHAP_MAX - TAHAP_MIN + 1 }, (_, i) => TAHAP_MIN + i).map((n) => (
              <option key={n} value={n}>
                Tahap {n} — {NAMA_TAHAP[n]}
              </option>
            ))}
          </select>
        </div>
        <button
          onClick={() => {
            setGalatForm("");
            setForm({ ...FORM_JENIS_KOSONG, tipe_kegiatan: fTipe || "SEMUA", tahap: fTahap ? Number(fTahap) : 1 });
          }}
          className={BTN_UTAMA}
        >
          Tambah jenis upload
        </button>
      </div>

      {galat && <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{galat}</div>}

      <div className="rounded-lg border border-gray-200 bg-white shadow-sm">
        <table className="ui-daftar w-full text-left text-sm">
          <thead className="bg-gray-50 text-xs font-semibold text-gray-600">
            <tr>
              <th className="px-4 py-3">Nama dokumen</th>
              <th className="px-4 py-3">Tahap</th>
              <th className="px-4 py-3">Tipe</th>
              <th className="px-4 py-3">Wajib</th>
              <th className="px-4 py-3 text-right">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {memuat && (
              <tr>
                <td colSpan={5} className="px-4 py-6 text-center text-gray-500"><Skeleton /></td>
              </tr>
            )}
            {!memuat && items.length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-6 text-center text-gray-500">Belum ada jenis upload.</td>
              </tr>
            )}
            {!memuat && items.map((j) => (
              <tr key={j.jenis_id} {...klikBaris(() => bukaUbah(j))}>
                <td className="px-4 py-3">
                  <button type="button" onClick={() => bukaUbah(j)} className={TAUTAN}>{j.nama_dokumen}</button>
                  <span className="block text-xs text-gray-500">Format: {j.format_izin}. Urutan: {j.urutan ?? "-"}</span>
                </td>
                <td data-label="Tahap" className="px-4 py-3">{j.tahap === null ? "-" : `${j.tahap}. ${NAMA_TAHAP[j.tahap] ?? ""}`}</td>
                <td data-label="Tipe" className="px-4 py-3">{j.tipe_kegiatan}</td>
                <td className="px-4 py-3">{j.is_wajib ? <Badge warna="biru">Wajib</Badge> : <Badge warna="abu">Opsional</Badge>}</td>
                <td data-aksi className="px-4 py-3 text-right">
                  <MenuAksi label={`Lainnya untuk ${j.nama_dokumen}`} sibuk={sibukId === j.jenis_id} aksi={[{ teks: "Hapus", nada: "bahaya", jalan: () => hapus(j) }]} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {form && (
        <Modal judul={form.jenis_id ? "Ubah jenis upload" : "Tambah jenis upload"} onTutup={() => setForm(null)}>
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Label teks="Tipe kegiatan">
                <select
                  value={form.tipe_kegiatan}
                  onChange={(e) => setForm({ ...form, tipe_kegiatan: e.target.value, tahap: e.target.value === "RAPAT_RUTIN" ? 1 : form.tahap })}
                  className={INPUT}
                >
                  {TIPE_KEGIATAN_UPLOAD.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </Label>
              <Label teks="Tahap">
                <select
                  value={form.tipe_kegiatan === "RAPAT_RUTIN" ? 1 : form.tahap}
                  onChange={(e) => setForm({ ...form, tahap: Number(e.target.value) })}
                  disabled={form.tipe_kegiatan === "RAPAT_RUTIN"}
                  className={`${INPUT} disabled:bg-gray-100`}
                >
                  {Array.from({ length: TAHAP_MAX - TAHAP_MIN + 1 }, (_, i) => TAHAP_MIN + i).map((n) => (
                    <option key={n} value={n}>
                      {n} — {NAMA_TAHAP[n]}
                    </option>
                  ))}
                </select>
              </Label>
            </div>
            <Label teks="Nama dokumen">
              <input value={form.nama_dokumen} onChange={(e) => setForm({ ...form, nama_dokumen: e.target.value })} className={INPUT} placeholder="mis. Undangan Rapat" />
            </Label>
            <fieldset>
              <legend className="mb-1 text-sm font-medium text-gray-700">Format file yang diizinkan</legend>
              <div className="flex flex-wrap gap-x-4 gap-y-2">
                {FORMAT_IZIN_OPSI.map((f) => (
                  <label key={f} className="flex items-center gap-1.5 text-sm text-gray-700">
                    <input type="checkbox" checked={form.format.includes(f)} onChange={() => toggleFormat(f)} />
                    {f}
                  </label>
                ))}
              </div>
              <span className="mt-1 block text-xs text-gray-500">Kosong = pdf, jpg, jpeg, png.</span>
            </fieldset>
            <div className="grid gap-4 sm:grid-cols-2">
              <Label teks="Urutan (opsional)">
                <input value={form.urutan} onChange={(e) => setForm({ ...form, urutan: e.target.value })} inputMode="numeric" placeholder="otomatis" className={INPUT} />
              </Label>
              <label className="flex items-end gap-2 pb-2 text-sm text-gray-700">
                <input type="checkbox" checked={form.is_wajib} onChange={(e) => setForm({ ...form, is_wajib: e.target.checked })} />
                Dokumen wajib diunggah
              </label>
            </div>

            {galatForm && <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{galatForm}</div>}

            <div className="flex justify-end gap-2">
              <button onClick={() => setForm(null)} className={BTN_SEKUNDER}>
                Batal
              </button>
              <TombolProses sibuk={menyimpan} teksSibuk="Menyimpan..." onClick={simpan} className={BTN_UTAMA}>
                Simpan
              </TombolProses>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

/* ---------- Halaman ---------- */

export default function TemplateClient() {
  const [tab, setTab] = useState<"template" | "jenis" | "field">("template");
  const tombol = (id: "template" | "jenis" | "field", label: string) => (
    <button
      onClick={() => setTab(id)}
      aria-current={tab === id ? "page" : undefined}
      className={`min-h-11 whitespace-nowrap border-b-2 px-4 py-2 text-sm font-medium ${tab === id ? "border-blue-600 text-blue-700" : "border-transparent text-gray-500 hover:text-gray-700"}`}
    >
      {label}
    </button>
  );

  return (
    <main className="mx-auto max-w-6xl p-4 sm:p-6">
      <h1 className="text-xl font-semibold text-gray-900">Template &amp; Upload</h1>
      <p className="mt-1 text-sm text-gray-500">Template Google Docs dan daftar dokumen default per tahap kegiatan.</p>
      <div className="mt-4 flex gap-2 overflow-x-auto border-b border-gray-200">
        {tombol("template", "Template Dokumen")}
        {tombol("jenis", "Jenis Upload")}
        {tombol("field", "Katalog Field")}
      </div>
      <div className="mt-4">{tab === "template" ? <PanelTemplate /> : tab === "jenis" ? <><PanelJenis /><KategoriDokumentasi /></> : <KatalogField />}</div>
    </main>
  );
}
