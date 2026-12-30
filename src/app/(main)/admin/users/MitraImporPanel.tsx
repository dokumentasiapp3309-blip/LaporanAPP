"use client";

import { Sibuk } from "@/components/umpan-balik";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { BedaImpor, PilihanImpor, PratinjauImpor, RingkasanImpor } from "@/lib/mitra-impor-data";

/** Backlog 06 MT.2e — impor mitra tahunan (Admin): pratinjau, pilih, konfirmasi, terapkan. */

const MAKS_BYTES = 4 * 1024 * 1024; // sama dengan IMPOR_MAKS_BYTES (modul server)
const PER_MUAT = 100;

const LABEL_FIELD: Record<string, string> = {
  nama_lengkap: "Nama", domisili: "Domisili", alamat_detail: "Alamat detail", tempat_lahir: "Tempat lahir",
  tgl_lahir: "Tanggal lahir", jenis_kelamin: "Jenis kelamin", status_kawin: "Status kawin", pendidikan: "Pendidikan",
  pekerjaan: "Pekerjaan", no_telp: "No. telp", email: "Email", posisi: "Posisi", punya_motor: "Punya motor",
  bisa_motor: "Bisa naik motor", punya_hp_android: "Punya HP Android", punya_laptop: "Punya laptop",
  pengalaman_capi: "Pengalaman CAPI",
};

type Sumber = "lama" | "file";
type PilihField = PilihanImpor["pilihField"];
type Ganti = PilihanImpor["gantiId"][number];
type OrangBeda = PratinjauImpor["diperbarui"][number];

const tanggal = (v: string) => v.split("-").reverse().join("-");
const nilai = (field: string, v: string | null) => (v === null || v === "" ? "(kosong)" : field === "tgl_lahir" ? tanggal(v) : v);

/** Daftar dalam kategori yang bisa dibuka; dirender bertahap agar ribuan baris tetap ringan. */
function Kategori<T>({ judul, data, render, awalBuka = false, catatan }: {
  judul: string; data: T[]; render: (x: T, i: number) => ReactNode; awalBuka?: boolean; catatan?: string;
}) {
  const [buka, setBuka] = useState(awalBuka);
  const [batas, setBatas] = useState(PER_MUAT);
  return (
    <div className="rounded border border-gray-200">
      <button
        type="button"
        aria-expanded={buka}
        disabled={!data.length}
        onClick={() => setBuka((b) => !b)}
        className="flex w-full items-center justify-between px-3 py-2 text-left text-sm font-medium disabled:text-gray-400"
      >
        <span>{judul} ({data.length})</span>
        <span aria-hidden>{data.length ? (buka ? "▾" : "▸") : ""}</span>
      </button>
      {buka && data.length > 0 && (
        <div className="border-t border-gray-200 p-3 text-sm">
          {catatan && <p className="mb-2 text-xs text-gray-600">{catatan}</p>}
          <ul className="max-h-96 divide-y divide-gray-100 overflow-auto">
            {data.slice(0, batas).map((x, i) => (
              <li key={i} className="py-1.5">{render(x, i)}</li>
            ))}
          </ul>
          {data.length > batas && (
            <button type="button" onClick={() => setBatas((b) => b + PER_MUAT)} className="mt-2 text-xs text-blue-700 underline">
              Tampilkan lebih banyak ({data.length - batas} lagi)
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export default function MitraImporPanel({ onSelesai }: { onSelesai: () => void }) {
  const [tahun, setTahun] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [fileKey, setFileKey] = useState(0);
  const [pratinjau, setPratinjau] = useState<PratinjauImpor | null>(null);
  const [versi, setVersi] = useState(0); // me-reset kategori tiap pratinjau baru
  const [pilihField, setPilihField] = useState<PilihField>({});
  const [kecuali, setKecuali] = useState<Set<string>>(new Set());
  const [ganti, setGanti] = useState<Ganti[]>([]);
  const [setujuNonaktif, setSetujuNonaktif] = useState(false);
  const [konfirmasi, setKonfirmasi] = useState(false);
  const [sibuk, setSibuk] = useState<"pratinjau" | "terapkan" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ringkasan, setRingkasan] = useState<RingkasanImpor | null>(null);
  const jalan = useRef(false); // cegah kirim ganda

  useEffect(() => {
    setTahun(String(new Date().getFullYear()));
  }, []);

  function bersihkan() {
    setPratinjau(null);
    setPilihField({});
    setKecuali(new Set());
    setGanti([]);
    setSetujuNonaktif(false);
    setKonfirmasi(false);
    setError(null);
  }

  async function kirim(url: string, pilihan?: PilihanImpor) {
    const fd = new FormData();
    fd.append("file", file!);
    fd.append("tahun", tahun);
    if (pilihan) fd.append("pilihan", JSON.stringify(pilihan));
    const res = await fetch(url, { method: "POST", body: fd });
    const data = (await res.json().catch(() => null)) as
      | { ok?: boolean; error?: string; pratinjau?: PratinjauImpor; ringkasan?: RingkasanImpor }
      | null;
    return { status: res.status, ok: res.ok && data?.ok === true, data };
  }

  async function lihatPratinjau(e: React.FormEvent) {
    e.preventDefault();
    if (!file || jalan.current) return;
    bersihkan();
    setRingkasan(null);
    if (file.size > MAKS_BYTES) return setError("Ukuran file melebihi 4 MB.");
    jalan.current = true;
    setSibuk("pratinjau");
    try {
      const r = await kirim("/api/mitra/impor/pratinjau");
      if (r.ok && r.data?.pratinjau) {
        setPratinjau(r.data.pratinjau);
        setVersi((v) => v + 1);
      } else setError(r.data?.error ?? `Pratinjau gagal (${r.status}).`);
    } catch {
      setError("Tidak dapat menghubungi server atau membaca file. Pilih ulang file lalu coba lagi.");
    } finally {
      jalan.current = false;
      setSibuk(null);
    }
  }

  async function terapkan() {
    if (!file || !pratinjau || jalan.current) return;
    jalan.current = true;
    setSibuk("terapkan");
    setError(null);
    const ulangi = "Buat pratinjau lagi dengan file yang sama; data tidak akan ganda.";
    try {
      const r = await kirim("/api/mitra/impor/terapkan", {
        kecualikanNonaktif: [...kecuali],
        pilihField,
        gantiId: ganti,
        konfirmasiNonaktif: setujuNonaktif,
        nonaktifDilihat: pratinjau.nonaktif.map((n) => n.userId),
      });
      if (r.ok && r.data?.ringkasan) {
        bersihkan();
        setRingkasan(r.data.ringkasan);
        setFile(null);
        setFileKey((k) => k + 1);
        onSelesai();
      } else if (r.status === 409) {
        // Data bisa berubah sejak pratinjau: paksa tampilkan kotak persetujuan.
        setPratinjau({ ...pratinjau, perluKonfirmasi: true });
        setSetujuNonaktif(false);
        setKonfirmasi(false);
        setError(r.data?.error ?? "Penonaktifan perlu konfirmasi.");
      } else {
        bersihkan();
        setError(r.data?.error ?? `Impor gagal (${r.status}). ${ulangi}`);
        onSelesai();
      }
    } catch {
      bersihkan();
      setError(`Koneksi terputus. ${ulangi}`);
    } finally {
      jalan.current = false;
      setSibuk(null);
    }
  }

  /** Tiap perubahan pilihan membatalkan langkah konfirmasi. */
  function ubah(fn: () => void) {
    fn();
    setKonfirmasi(false);
  }

  const sumber = (userId: string, d: BedaImpor): Sumber => pilihField[userId]?.[d.field] ?? d.pakaiDefault;
  const pilih = (userId: string, field: string, v: Sumber) =>
    ubah(() => setPilihField((p) => ({ ...p, [userId]: { ...p[userId], [field]: v } })));

  const barisBeda = (o: OrangBeda) => (
    <div>
      <p className="font-medium">{o.nama_lengkap} <span className="font-mono text-xs text-gray-500">{o.id_pegawai}</span></p>
      {o.beda.map((d) => (
        <fieldset key={d.field} disabled={!!sibuk} className="mt-1 grid gap-1 sm:grid-cols-[9rem_1fr_1fr]">
          <legend className="sr-only">{LABEL_FIELD[d.field] ?? d.field} milik {o.nama_lengkap}</legend>
          <span className="text-xs text-gray-600">{LABEL_FIELD[d.field] ?? d.field}</span>
          {(["lama", "file"] as const).map((s) => (
            <label
              key={s}
              className={`flex items-start gap-2 rounded border px-2 py-1 text-xs ${sumber(o.userId, d) === s ? "border-blue-500 bg-blue-50" : "border-gray-200"}`}
            >
              <input type="radio" name={`${o.userId}-${d.field}`} checked={sumber(o.userId, d) === s} onChange={() => pilih(o.userId, d.field, s)} />
              <span className="break-all"><b>{s === "lama" ? "Lama" : "File"}:</b> {nilai(d.field, s === "lama" ? d.lama : d.file)}</span>
            </label>
          ))}
        </fieldset>
      ))}
    </div>
  );

  // Perkiraan dampak sesuai pilihan saat ini (server tetap menghitung ulang).
  const p = pratinjau;
  const userGanti = new Set(ganti.map((g) => g.userId));
  const idGanti = new Set(ganti.map((g) => g.idBaru));
  const akanNonaktif = p?.nonaktif.filter((n) => !kecuali.has(n.userId) && !userGanti.has(n.userId)) ?? [];
  const akanBaru = (p?.baru.length ?? 0) - ganti.length;
  const akanUbah = p
    ? [...p.diperbarui, ...p.aktifKembali].filter((o) => o.beda.some((d) => sumber(o.userId, d) === "file")).length
    : 0;
  const butuhSetuju = !!p?.perluKonfirmasi && akanNonaktif.length > 0;
  const adaBaris = !!p && p.baru.length + p.diperbarui.length + p.aktifKembali.length + p.tetap > 0;
  const sibukBertugas = akanNonaktif.filter((n) => n.masihBertugas > 0).length;

  const tombol = "rounded px-4 py-2 text-sm font-medium disabled:opacity-50";

  return (
    <section className="space-y-3 rounded-lg border border-gray-200 bg-white p-4 shadow-sm">
      <h2 className="font-medium">Impor Mitra Tahunan</h2>
      <p className="text-sm text-gray-600">
        Unggah file seleksi mitra (maks 4 MB). Hanya Status Seleksi &quot;Diterima&quot; yang diimpor. Tidak ada yang disimpan
        sebelum Anda menekan Terapkan.
      </p>
      <form onSubmit={lihatPratinjau} className="flex flex-wrap items-center gap-3">
        <a href="/api/mitra/impor/template" className="rounded border border-gray-300 px-3 py-2 text-sm hover:bg-gray-50">
          Unduh Template Mitra
        </a>
        <label className="flex items-center gap-2 text-sm">
          Tahun
          <input
            type="number"
            min={2000}
            max={2100}
            required
            value={tahun}
            disabled={!!sibuk}
            onChange={(e) => { setTahun(e.target.value); bersihkan(); }}
            className="w-24 rounded border border-gray-300 px-2 py-1.5"
          />
        </label>
        <input
          key={fileKey}
          type="file"
          accept=".xlsx"
          aria-label="File Excel mitra"
          disabled={!!sibuk}
          onChange={(e) => { setFile(e.target.files?.[0] ?? null); bersihkan(); setRingkasan(null); }}
          className="text-sm"
        />
        <button type="submit" disabled={!file || !tahun || !!sibuk} className={`${tombol} bg-blue-600 text-white hover:bg-blue-700`}>
          {sibuk === "pratinjau" ? <Sibuk>Memeriksa...</Sibuk> : "Pratinjau"}
        </button>
      </form>

      {error && <div role="alert" className="rounded border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div>}

      {ringkasan && (
        <div role="status" className="rounded border border-green-200 bg-green-50 p-3 text-sm text-green-800">
          <p className="font-medium">Impor selesai.</p>
          <p>
            {ringkasan.akunBaru} akun baru, {ringkasan.diperbarui} diperbarui, {ringkasan.aktifKembali} aktif kembali,{" "}
            {ringkasan.dinonaktifkan} dinonaktifkan, {ringkasan.dikecualikan} tidak jadi dinonaktifkan, {ringkasan.idDiganti} SOBAT ID diganti.
          </p>
          <p>{ringkasan.tercatatTahun} mitra tercatat pada tahun ini. {ringkasan.galat} baris galat, {ringkasan.dilewati} dilewati (bukan Diterima).</p>
          {ringkasan.akunBaru > 0 && <p>Password awal akun baru: 123456 (wajib diganti saat login pertama).</p>}
        </div>
      )}

      {p && (
        <div key={versi} className="space-y-2">
          <p className="text-sm">
            Pratinjau tahun <b>{p.tahun}</b>: {p.tetap} tidak berubah, {p.dilewati} dilewati (bukan Diterima)
            {p.tertahanGalat > 0 && `, ${p.tertahanGalat} tidak dinonaktifkan karena barisnya galat`}.
          </p>
          {p.peringatan.length > 0 && (
            <ul className="list-disc space-y-0.5 rounded border border-amber-200 bg-amber-50 py-2 pl-7 pr-3 text-sm text-amber-800">
              {p.peringatan.map((t, i) => <li key={i}>{t}</li>)}
            </ul>
          )}

          <Kategori
            judul="Baris galat (tidak diimpor)"
            data={p.galat}
            awalBuka
            render={(g) => <span className="text-red-700">Baris {g.baris}{g.nama ? ` · ${g.nama}` : ""}: {g.pesan}</span>}
          />
          <Kategori
            judul="Kemungkinan SOBAT ID berubah"
            data={p.kandidatGantiId}
            awalBuka
            catatan="Cocok nama dan tanggal lahir. Centang bila orangnya sama: ID akun lama diganti dan riwayat tetap. Beda data lainnya mengikuti bawaan (isian mitra atau ubahan Admin dipertahankan, selain itu dari file). Bila tidak dicentang, baris file menjadi akun baru."
            render={(k) => {
              const dipilih = ganti.some((g) => g.userId === k.userId && g.idBaru === k.idBaru);
              return (
                <label className="flex items-start gap-2">
                  <input
                    type="checkbox"
                    checked={dipilih}
                    disabled={!!sibuk}
                    onChange={(e) =>
                      ubah(() =>
                        setGanti((list) => {
                          // Satu akun hanya satu ID baru, dan sebaliknya.
                          const sisa = list.filter((g) => g.userId !== k.userId && g.idBaru !== k.idBaru);
                          return e.target.checked ? [...sisa, { userId: k.userId, idBaru: k.idBaru }] : sisa;
                        }),
                      )
                    }
                  />
                  <span>
                    {k.nama_lengkap} (lahir {tanggal(k.tgl_lahir)}, baris {k.baris}):{" "}
                    <span className="font-mono text-xs">{k.idLama} → {k.idBaru}</span>
                  </span>
                </label>
              );
            }}
          />
          <Kategori
            judul="Akun baru"
            data={p.baru}
            render={(b) => (
              <span>
                Baris {b.baris} · {b.nama_lengkap} <span className="font-mono text-xs text-gray-500">{b.id_pegawai}</span>
                {idGanti.has(b.id_pegawai) && <span className="ml-1 text-xs text-blue-700">(ganti ID, bukan akun baru)</span>}
              </span>
            )}
          />
          <Kategori judul="Diperbarui" data={p.diperbarui} render={barisBeda} />
          <Kategori
            judul="Aktif kembali"
            data={p.aktifKembali}
            render={barisBeda}
          />
          <Kategori
            judul="Akan dinonaktifkan"
            data={p.nonaktif}
            catatan="Centang untuk mengecualikan (tetap aktif)."
            render={(n) => (
              <label className="flex items-start gap-2">
                <input
                  type="checkbox"
                  checked={kecuali.has(n.userId) || userGanti.has(n.userId)}
                  disabled={!!sibuk || userGanti.has(n.userId)}
                  onChange={(e) =>
                    ubah(() =>
                      setKecuali((s) => {
                        const baru = new Set(s);
                        if (e.target.checked) baru.add(n.userId);
                        else baru.delete(n.userId);
                        return baru;
                      }),
                    )
                  }
                />
                <span>
                  {n.nama_lengkap} <span className="font-mono text-xs text-gray-500">{n.id_pegawai}</span>
                  <span className="ml-1 text-xs text-gray-600">· {n.alasan}</span>
                  {n.masihBertugas > 0 && <span className="ml-1 text-xs font-medium text-amber-700">· masih bertugas di {n.masihBertugas} kegiatan belum diarsipkan</span>}
                  {userGanti.has(n.userId) && <span className="ml-1 text-xs text-blue-700">· ganti ID</span>}
                </span>
              </label>
            )}
          />

          {butuhSetuju && (
            <label className="flex items-start gap-2 rounded border border-red-200 bg-red-50 p-3 text-sm text-red-700">
              <input type="checkbox" checked={setujuNonaktif} disabled={!!sibuk} onChange={(e) => ubah(() => setSetujuNonaktif(e.target.checked))} />
              Jumlah nonaktif tidak wajar. Saya sudah memeriksa dan setuju menonaktifkan {akanNonaktif.length} mitra.
            </label>
          )}

          {!konfirmasi ? (
            <button
              type="button"
              disabled={!adaBaris || !!sibuk || (butuhSetuju && !setujuNonaktif)}
              onClick={() => setKonfirmasi(true)}
              className={`${tombol} bg-green-600 text-white hover:bg-green-700`}
            >
              Terapkan...
            </button>
          ) : (
            <div className="space-y-2 rounded border border-blue-200 bg-blue-50 p-3 text-sm">
              <p>
                Terapkan untuk tahun <b>{p.tahun}</b>: {akanBaru} akun baru, {akanUbah} diperbarui, {p.aktifKembali.length} aktif
                kembali, {akanNonaktif.length} dinonaktifkan, {ganti.length} SOBAT ID diganti.
                {sibukBertugas > 0 && ` Perhatian: ${sibukBertugas} yang dinonaktifkan masih bertugas.`}
              </p>
              <div className="flex gap-2">
                <button type="button" disabled={!!sibuk} onClick={terapkan} className={`${tombol} bg-green-600 text-white hover:bg-green-700`}>
                  {sibuk === "terapkan" ? <Sibuk>Menerapkan, jangan tutup halaman...</Sibuk> : "Ya, terapkan"}
                </button>
                <button type="button" disabled={!!sibuk} onClick={() => setKonfirmasi(false)} className={`${tombol} border border-gray-300 bg-white`}>
                  Batal
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
