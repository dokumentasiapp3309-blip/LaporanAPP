"use client";

import { JudulHalaman } from "@/components/ui";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { JENIS_KELAMIN, PENDIDIKAN, STATUS_KAWIN, kolomBelumLengkap, type ProfilMitra } from "@/lib/mitra";
import { Spinner, toast } from "@/components/umpan-balik";

type Opsi = { kode: string; nama: string };

const BULAN = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
const KELAS = "mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-base text-slate-900 disabled:bg-slate-100";

function Isian({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block text-sm font-medium text-slate-700">
      {label}
      {children}
    </label>
  );
}

const pilihan = (o: Record<string, string>) =>
  Object.entries(o).map(([k, v]) => (
    <option key={k} value={k}>
      {v}
    </option>
  ));

export default function ProfilForm({
  awal,
  url = "/api/mitra/profil",
  onTersimpan,
}: {
  awal: ProfilMitra | null;
  url?: string; // Admin: /api/mitra/{id}
  onTersimpan?: () => void;
}) {
  const router = useRouter();
  const [thn0 = "", bln0 = "", hari0 = ""] = awal?.tgl_lahir?.split("-") ?? [];
  const luar = awal?.domisili_dalam === false;
  const [f, setF] = useState({
    domisili: awal?.domisili_dalam == null ? "" : awal.domisili_dalam ? "dalam" : "luar",
    kec_kode: awal?.kec_kode ?? "",
    desa_kode: awal?.desa_kode ?? "",
    prov_nama: luar ? (awal?.prov_nama ?? "") : "",
    kab_nama: luar ? (awal?.kab_nama ?? "") : "",
    kec_nama: luar ? (awal?.kec_nama ?? "") : "",
    desa_nama: luar ? (awal?.desa_nama ?? "") : "",
    alamat_detail: awal?.alamat_detail ?? "",
    tempat_lahir: awal?.tempat_lahir ?? "",
    hari: hari0,
    bulan: bln0,
    tahun: thn0,
    jenis_kelamin: awal?.jenis_kelamin ?? "",
    status_kawin: awal?.status_kawin ?? "",
    pendidikan: awal?.pendidikan ?? "",
    pekerjaan: awal?.pekerjaan ?? "",
    no_telp: awal?.no_telp ?? "",
  });
  const [kec, setKec] = useState<Opsi[]>([]);
  const [desa, setDesa] = useState<{ kec: string; items: Opsi[] }>({ kec: "", items: [] });
  const [galatWilayah, setGalatWilayah] = useState(false);
  const [cobaWilayah, setCobaWilayah] = useState(0);
  const [kabupaten, setKabupaten] = useState("");
  const [proses, setProses] = useState(false);
  const [kurang, setKurang] = useState(() => kolomBelumLengkap(awal));

  const ubah = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    const v = e.target.value;
    setF((x) => ({ ...x, [k]: v, ...(k === "kec_kode" ? { desa_kode: "" } : {}) }));
  };

  async function muat(url: string): Promise<{ items: Opsi[]; kabupaten?: string }> {
    const j = await (await fetch(url)).json();
    if (!j.ok) throw new Error(j.error);
    return j;
  }

  const dalam = f.domisili === "dalam";

  useEffect(() => {
    if (kec.length) return;
    muat("/api/mitra/wilayah")
      .then((j) => {
        setKec(j.items);
        setKabupaten(j.kabupaten ?? "");
        setGalatWilayah(false);
      })
      .catch(() => setGalatWilayah(true));
  }, [kec.length, cobaWilayah]);

  useEffect(() => {
    if (!dalam || !f.kec_kode) return;
    let batal = false;
    muat(`/api/mitra/wilayah?kec=${encodeURIComponent(f.kec_kode)}`)
      .then(({ items }) => {
        if (batal) return;
        setDesa({ kec: f.kec_kode, items });
        setGalatWilayah(false);
      })
      .catch(() => !batal && setGalatWilayah(true));
    return () => {
      batal = true;
    };
  }, [dalam, f.kec_kode, cobaWilayah]);

  async function simpan(e: React.FormEvent) {
    e.preventDefault();
    setProses(true);
    const { domisili, hari, bulan, tahun, ...isi } = f;
    const tgl_lahir = `${tahun}-${bulan}-${hari.padStart(2, "0")}`;
    try {
      const r = await fetch(url, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...isi, domisili_dalam: domisili === "" ? null : domisili === "dalam", tgl_lahir }),
      });
      const j = await r.json().catch(() => null);
      if (!r.ok || !j?.ok) throw new Error(j?.error ?? `Gagal menyimpan (kode ${r.status}). Coba lagi.`);
      toast("Profil tersimpan.");
      setKurang([]);
      if (onTersimpan) onTersimpan();
      else router.refresh();
    } catch (err) {
      toast(err instanceof TypeError ? "Gagal terhubung. Periksa koneksi lalu coba lagi." : err instanceof Error && err.message ? err.message : "Gagal menyimpan. Coba lagi.", { gagal: true });
    } finally {
      setProses(false);
    }
  }

  const teks = (k: keyof typeof f, label: string, maks: number, wajib = true) => (
    <Isian label={label}>
      <input className={`${KELAS} uppercase`} value={f[k]} onChange={ubah(k)} maxLength={maks} required={wajib} />
    </Isian>
  );

  return (
    <form onSubmit={simpan} className="max-w-xl space-y-4">
      <JudulHalaman judul="Profil Saya" />
      {kurang.length > 0 && <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">Belum lengkap: {kurang.join(", ")}.</p>}

      <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="text-base font-semibold text-slate-900">Identitas</h2>
      {teks("tempat_lahir", "Tempat lahir (opsional)", 60, false)}
      <fieldset>
        <legend className="text-sm font-medium text-slate-700">Tanggal lahir (tanggal, bulan, tahun)</legend>
        <div className="grid grid-cols-[1fr_2fr_1.3fr] gap-2">
          <input aria-label="Tanggal" className={KELAS} inputMode="numeric" pattern="0?[1-9]|[12][0-9]|3[01]" maxLength={2} placeholder="Tgl" value={f.hari} onChange={ubah("hari")} required />
          <select aria-label="Bulan" className={KELAS} value={f.bulan} onChange={ubah("bulan")} required>
            <option value="">Bulan</option>
            {BULAN.map((b, i) => (
              <option key={b} value={String(i + 1).padStart(2, "0")}>{b}</option>
            ))}
          </select>
          <input aria-label="Tahun" className={KELAS} inputMode="numeric" pattern="(19|20)[0-9]{2}" maxLength={4} placeholder="Tahun" value={f.tahun} onChange={ubah("tahun")} required />
        </div>
      </fieldset>

      <Isian label="Jenis kelamin">
        <select className={KELAS} value={f.jenis_kelamin} onChange={ubah("jenis_kelamin")} required>
          <option value="">Pilih</option>
          {pilihan(JENIS_KELAMIN)}
        </select>
      </Isian>
      </section>
      <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="text-base font-semibold text-slate-900">Alamat</h2>
      <Isian label="Domisili">
        <select className={KELAS} value={f.domisili} onChange={ubah("domisili")} required>
          <option value="">Pilih</option>
          <option value="dalam">{kabupaten ? `Di Kabupaten ${kabupaten}` : "Di dalam kabupaten"}</option>
          <option value="luar">{kabupaten ? `Di luar ${kabupaten}` : "Di luar kabupaten"}</option>
        </select>
      </Isian>

      {dalam && (
        <>
          <Isian label="Kecamatan">
            <select className={KELAS} value={f.kec_kode} onChange={ubah("kec_kode")} required disabled={!kec.length}>
              <option value="">{kec.length ? "Pilih" : "Memuat…"}</option>
              {kec.map((o) => (
                <option key={o.kode} value={o.kode}>({o.kode}) {o.nama}</option>
              ))}
            </select>
          </Isian>
          <Isian label="Desa/Kelurahan">
            <select className={KELAS} value={desa.kec === f.kec_kode ? f.desa_kode : ""} onChange={ubah("desa_kode")} required disabled={!f.kec_kode || desa.kec !== f.kec_kode}>
              <option value="">{f.kec_kode && desa.kec !== f.kec_kode ? "Memuat…" : "Pilih"}</option>
              {desa.items.map((o) => (
                <option key={o.kode} value={o.kode}>({o.kode}) {o.nama}</option>
              ))}
            </select>
          </Isian>
          {galatWilayah && (
            <p role="alert" className="text-sm text-red-700">
              Daftar wilayah gagal dimuat.{" "}
              <button type="button" onClick={() => { setGalatWilayah(false); setCobaWilayah((n) => n + 1); }} className="min-h-11 font-semibold underline">
                Coba lagi
              </button>
            </p>
          )}
        </>
      )}
      {f.domisili === "luar" && (
        <>
          {teks("prov_nama", "Provinsi", 60)}
          {teks("kab_nama", "Kabupaten/Kota", 60)}
          {teks("kec_nama", "Kecamatan", 60)}
          {teks("desa_nama", "Desa/Kelurahan", 60)}
        </>
      )}
      <Isian label="Alamat detail (opsional)">
        <textarea className={`${KELAS} uppercase`} rows={2} maxLength={200} value={f.alamat_detail} onChange={ubah("alamat_detail")} />
      </Isian>

      </section>
      <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="text-base font-semibold text-slate-900">Data lain &amp; kontak</h2>
      <Isian label="Status kawin">
        <select className={KELAS} value={f.status_kawin} onChange={ubah("status_kawin")} required>
          <option value="">Pilih</option>
          {pilihan(STATUS_KAWIN)}
        </select>
      </Isian>
      <Isian label="Pendidikan">
        <select className={KELAS} value={f.pendidikan} onChange={ubah("pendidikan")} required>
          <option value="">Pilih</option>
          {pilihan(PENDIDIKAN)}
        </select>
      </Isian>
      {teks("pekerjaan", "Pekerjaan", 100)}
      <Isian label="No. telepon">
        <input className={KELAS} type="tel" inputMode="tel" maxLength={25} value={f.no_telp} onChange={ubah("no_telp")} required />
      </Isian>

      </section>
      <button type="submit" disabled={proses} className="ui-btn ui-btn-utama w-full">
        {proses ? <span className="inline-flex items-center gap-2"><Spinner /> Menyimpan…</span> : "Simpan profil"}
      </button>
    </form>
  );
}
