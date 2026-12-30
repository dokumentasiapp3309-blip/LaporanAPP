"use client";

import { hariIniWIB } from "@/lib/tanggal";
import PilihCari from "@/components/PilihCari";
import { labelWilayah, urutKode } from "@/lib/wilayah";
import { konfirmasi, Sibuk, Skeleton, toast } from "@/components/umpan-balik";
import { IkonPeringatan } from "@/components/ikon";
import { KeadaanGagal } from "@/components/ui";
import { useCallback, useEffect, useState } from "react";

interface Instansi {
  nama_instansi: string;
  kode_prov: string;
  kode_kab: string;
  nama_kabupaten: string;
  tahun_aktif: number;
  bendahara_id: string | null;
  ppk_id: string | null;
  default_kec_asal_id: string | null;
  default_pejabat_ttd_st_id: string | null;
  updated_at?: string | null;
}
interface UserOpt {
  user_id: string;
  id_pegawai: string;
  nama_lengkap: string;
  jabatan: string | null;
}
interface KecOpt {
  kec_id: string;
  kode_kec: string;
  nama_kec: string;
}
interface Loaded {
  instansi: Instansi | null;
  opsi: { users: UserOpt[]; kecamatan: KecOpt[] };
  belumArsip: Record<string, number>;
  pejabatNonaktif: string[];
}

/** Jumlah kegiatan belum arsip dengan tahun anggaran sebelum `tahun`. */
const jumlahSebelum = (per: Record<string, number>, tahun: number) =>
  Object.entries(per).reduce((n, [t, x]) => (Number(t) < tahun ? n + x : n), 0);

const KOSONG: Instansi = {
  nama_instansi: "",
  kode_prov: "33",
  kode_kab: "09",
  nama_kabupaten: "",
  tahun_aktif: new Date().getFullYear(),
  bendahara_id: null,
  ppk_id: null,
  default_kec_asal_id: null,
  default_pejabat_ttd_st_id: null,
};

const judulGrup = "text-base font-semibold text-slate-900";

const input =
  "mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500";
const label = "block text-sm font-medium text-slate-700";

export default function InstansiForm() {
  const [data, setData] = useState<Loaded | null>(null);
  const [form, setForm] = useState<Instansi>(KOSONG);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const setMsg = (p: { type: "ok" | "err"; text: string } | null) => {
    if (p) toast(p.text, { gagal: p.type === "err" });
  };

  const [tahunBaru, setTahunBaru] = useState<number>(KOSONG.tahun_aktif + 1);
  const [archiving, setArchiving] = useState(false);
  const setArsipMsg = (p: { type: "ok" | "err"; text: string } | null) => {
    if (p) toast(p.text, { gagal: p.type === "err" });
  };

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/instansi", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Gagal memuat data.");
      const d = json as Loaded;
      setData(d);
      if (d.instansi) {
        setForm(d.instansi);
        setTahunBaru(d.instansi.tahun_aktif + 1);
      }
    } catch (e) {
      setMsg({ type: "err", text: e instanceof Error ? e.message : "Gagal memuat data." });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  function set<K extends keyof Instansi>(key: K, value: Instansi[K]) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  async function simpan(e: React.FormEvent) {
    e.preventDefault();
    const lama = data?.instansi?.tahun_aktif;
    if (lama && form.tahun_aktif !== lama) {
      const ya = await konfirmasi({
        judul: "Ubah Tahun Aktif?",
        pesan: `Tahun Aktif berubah dari ${lama} ke ${form.tahun_aktif}. Kegiatan baru akan memakai tahun anggaran ${form.tahun_aktif} dan tidak bisa diubah. Kegiatan lama tidak diarsipkan lewat tombol Simpan.`,
        bahaya: true,
      });
      if (!ya) return;
    }
    setSaving(true);
    setMsg(null);
    try {
      const res = await fetch("/api/admin/instansi", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Gagal menyimpan.");
      setMsg({ type: "ok", text: "Pengaturan instansi tersimpan." });
      await load();
    } catch (err) {
      setMsg({ type: "err", text: err instanceof Error ? err.message : "Gagal menyimpan." });
    } finally {
      setSaving(false);
    }
  }

  async function arsipkan() {
    const tahunAktif = data?.instansi?.tahun_aktif;
    if (!tahunAktif) return;
    // Hitung ulang dari server agar jumlah di konfirmasi mutakhir (isian form tidak ikut dimuat ulang).
    let per: Record<string, number>;
    setArchiving(true);
    try {
      const res = await fetch("/api/admin/instansi", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Gagal menghitung kegiatan.");
      per = (json as Loaded).belumArsip;
    } catch (err) {
      setArsipMsg({ type: "err", text: err instanceof Error ? err.message : "Gagal menghitung kegiatan." });
      return;
    } finally {
      setArchiving(false);
    }
    const jumlah = jumlahSebelum(per, tahunBaru);
    const berjalan = jumlah - jumlahSebelum(per, tahunAktif);
    const ok = await konfirmasi({
      judul: "Arsipkan kegiatan tahun sebelumnya?",
      pesan: `${jumlah} kegiatan dengan tahun anggaran sebelum ${tahunBaru} akan diarsipkan${berjalan > 0 ? ` (${berjalan} di antaranya dari tahun ${tahunAktif} ke atas)` : ""}, dan Tahun Aktif menjadi ${tahunBaru}. Kegiatan tetap bisa dilihat di tab Arsip.`,
      bahaya: true,
    });
    if (!ok) return;
    setArchiving(true);
    setArsipMsg(null);
    try {
      const res = await fetch("/api/admin/arsip-tahun", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tahun: tahunBaru }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Gagal mengarsipkan.");
      setArsipMsg({
        type: "ok",
        text: `${json.archivedCount} kegiatan diarsipkan. Tahun Aktif sekarang ${json.tahunAktif}.`,
      });
      await load();
    } catch (err) {
      setArsipMsg({ type: "err", text: err instanceof Error ? err.message : "Gagal mengarsipkan." });
    } finally {
      setArchiving(false);
    }
  }

  if (loading && !data) return <Skeleton />;
  if (!data) return <KeadaanGagal pesan="Data belum bisa dimuat. Coba muat lagi." onCobaLagi={() => void load()} />;

  const { users, kecamatan } = data.opsi;
  const userLabel = (u: UserOpt) => `${u.nama_lengkap} (${u.id_pegawai})`;
  const belumAda = !data.instansi;

  return (
    <div className="space-y-4">
      <form onSubmit={simpan} className="space-y-4 rounded-xl border border-slate-200 bg-white p-4">
        {belumAda && (
          <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
            Pengaturan instansi belum ada. Isi dan simpan untuk membuatnya.
          </p>
        )}

        {data.pejabatNonaktif.length > 0 && (
          <p role="alert" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
            Pejabat tersimpan sudah nonaktif. Pilih pengganti lalu Simpan. {data.pejabatNonaktif.join("; ")}.
          </p>
        )}

        <h2 className={judulGrup}>Instansi</h2>
        <div>
          <label className={label} htmlFor="nama_instansi">Nama Instansi</label>
          <input id="nama_instansi" className={input} value={form.nama_instansi}
            onChange={(e) => set("nama_instansi", e.target.value)} required />
        </div>

        <div>
          <div>
            <label className={label} htmlFor="nama_kabupaten">Nama Kabupaten</label>
            <input id="nama_kabupaten" className={input} value={form.nama_kabupaten}
              onChange={(e) => set("nama_kabupaten", e.target.value)} required />
          </div>
        </div>
        <details>
          <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium text-blue-700 sm:min-h-8">
            Kode wilayah ({form.kode_prov || "–"}/{form.kode_kab || "–"})
          </summary>
          <div className="grid gap-4 pb-3 pt-1 sm:grid-cols-2">
          <div>
            <label className={label} htmlFor="kode_prov">Kode Provinsi</label>
            <input id="kode_prov" className={input} inputMode="numeric" maxLength={2} value={form.kode_prov} onInvalid={(e) => { e.currentTarget.closest("details")!.open = true; }}
              onChange={(e) => set("kode_prov", e.target.value.replace(/\D/g, ""))} required />
          </div>
          <div>
            <label className={label} htmlFor="kode_kab">Kode Kabupaten</label>
            <input id="kode_kab" className={input} inputMode="numeric" maxLength={2} value={form.kode_kab} onInvalid={(e) => { e.currentTarget.closest("details")!.open = true; }}
              onChange={(e) => set("kode_kab", e.target.value.replace(/\D/g, ""))} required />
          </div>
          </div>
        <p className="text-xs text-slate-500">
          Kode provinsi/kabupaten dipakai untuk validasi import Sub SLS 16 digit. Ubah hanya bila benar-benar perlu.
        </p>
        </details>

        <h2 className={`border-t border-slate-100 pt-4 ${judulGrup}`}>Pejabat &amp; default</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className={label} htmlFor="bendahara_id">Bendahara</label>
            <PilihCari id="bendahara_id" className={input} value={form.bendahara_id ?? ""} required
              onChange={(v) => set("bendahara_id", v || null)}
              opsi={users.map((u) => ({ value: u.user_id, label: userLabel(u) }))} />
          </div>
          <div>
            <label className={label} htmlFor="ppk_id">PPK</label>
            <PilihCari id="ppk_id" className={input} value={form.ppk_id ?? ""} required
              onChange={(v) => set("ppk_id", v || null)}
              opsi={users.map((u) => ({ value: u.user_id, label: userLabel(u) }))} />
          </div>
          <div>
            <label className={label} htmlFor="default_kec_asal_id">Kecamatan Asal Default</label>
            <PilihCari id="default_kec_asal_id" className={input} value={form.default_kec_asal_id ?? ""} required
              onChange={(v) => set("default_kec_asal_id", v || null)}
              opsi={urutKode(kecamatan, (k) => k.kode_kec).map((k) => ({ value: k.kec_id, label: labelWilayah(k.kode_kec, k.nama_kec) }))} />
            {kecamatan.length === 0 && (
              <p className="mt-1 text-xs text-amber-700">
                Belum ada kecamatan. Kecamatan terbentuk dari import Sub SLS (P2.3).
              </p>
            )}
          </div>
          <div>
            <label className={label} htmlFor="default_pejabat_ttd_st_id">Pejabat TTD Surat Tugas (opsional)</label>
            <PilihCari id="default_pejabat_ttd_st_id" className={input} value={form.default_pejabat_ttd_st_id ?? ""} kosong="— tidak diatur —"
              onChange={(v) => set("default_pejabat_ttd_st_id", v || null)}
              opsi={users.map((u) => ({ value: u.user_id, label: userLabel(u) }))} />
          </div>
        </div>

        <h2 className={`border-t border-slate-100 pt-4 ${judulGrup}`}>Tahun aktif</h2>
        <div className="max-w-xs">
          <label className={label} htmlFor="tahun_aktif">Tahun Aktif</label>
          <input id="tahun_aktif" type="number" min={2000} max={2100} className={input} value={form.tahun_aktif}
            onChange={(e) => set("tahun_aktif", Number(e.target.value))} required />
          <p className="mt-1 text-xs text-slate-500">
            Dashboard hanya menampilkan kegiatan tahun ini. Untuk pergantian tahun beserta pengarsipan, gunakan bagian di bawah.
          </p>
        </div>

        <div className="sticky bottom-0 z-10 -mx-4 -mb-4 flex flex-wrap items-center gap-3 rounded-b-xl border-t border-slate-200 bg-white px-4 py-3">
          <button type="submit" disabled={saving}
            className="ui-btn ui-btn-utama">
            {saving ? <Sibuk>Menyimpan…</Sibuk> : "Simpan"}
          </button>
          {data.instansi?.updated_at && (
            <span className="text-xs text-slate-500">
              Terakhir diubah {new Date(data.instansi.updated_at).toLocaleString("id-ID")}
            </span>
          )}
        </div>
      </form>

      {!belumAda && (
        <details className="space-y-3 rounded-xl border border-amber-200 bg-amber-50 p-4">
          <summary className="min-h-11 cursor-pointer content-center text-base font-semibold text-slate-900 sm:min-h-8">
            <IkonPeringatan className="mr-2 inline h-4 w-4 text-amber-600" />
            Ganti Tahun &amp; Arsipkan Kegiatan Tahun Sebelumnya
          </summary>
          <p className="text-sm text-slate-700">
            Tahun Aktif saat ini <strong>{data.instansi?.tahun_aktif}</strong>. Kegiatan belum diarsipkan sebelum tahun{" "}
            {tahunBaru} (akan diarsipkan): <strong>{jumlahSebelum(data.belumArsip, tahunBaru)}</strong>.
          </p>
          <div className="flex flex-wrap items-end gap-3">
            <div>
              <label className={label} htmlFor="tahun_baru">Tahun Aktif baru</label>
              <input id="tahun_baru" type="number" min={data.instansi?.tahun_aktif ?? 2000} max={Number(hariIniWIB().slice(0, 4)) + 1}
                className={`${input} w-32`} value={tahunBaru}
                onChange={(e) => setTahunBaru(Number(e.target.value))} />
            </div>
            <button type="button" onClick={arsipkan} disabled={archiving}
              className="ui-btn ui-btn-sekunder">
              {archiving ? <Sibuk>Memproses…</Sibuk> : "Arsipkan Kegiatan Tahun Sebelumnya"}
            </button>
          </div>
          <p className="text-xs text-slate-600">
            Kegiatan tidak dihapus: statusnya menjadi ARSIP dan tetap bisa dibuka di tab Arsip.
          </p>
        </details>
      )}
    </div>
  );
}
