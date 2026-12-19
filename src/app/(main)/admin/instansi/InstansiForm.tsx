"use client";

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
  kegiatanBelumArsip: number;
}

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

const input =
  "mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500";
const label = "block text-sm font-medium text-gray-700";

export default function InstansiForm() {
  const [data, setData] = useState<Loaded | null>(null);
  const [form, setForm] = useState<Instansi>(KOSONG);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const [tahunBaru, setTahunBaru] = useState<number>(KOSONG.tahun_aktif + 1);
  const [archiving, setArchiving] = useState(false);
  const [arsipMsg, setArsipMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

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
    const ok = window.confirm(
      `Semua kegiatan dengan tahun anggaran sebelum ${tahunBaru} akan diarsipkan, dan Tahun Aktif menjadi ${tahunBaru}.\n\nKegiatan tetap bisa dilihat di tab Arsip. Lanjutkan?`
    );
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

  if (loading && !data) return <p className="text-sm text-gray-500">Memuat…</p>;
  if (!data) return <Notice m={msg} />;

  const { users, kecamatan } = data.opsi;
  const userLabel = (u: UserOpt) => `${u.nama_lengkap} (${u.id_pegawai})`;
  const belumAda = !data.instansi;

  return (
    <div className="space-y-8">
      <form onSubmit={simpan} className="space-y-4 rounded-lg border border-gray-200 bg-white p-4 sm:p-6">
        {belumAda && (
          <p className="rounded-md bg-amber-50 p-3 text-sm text-amber-800">
            Pengaturan instansi belum ada. Isi dan simpan untuk membuatnya.
          </p>
        )}

        <div>
          <label className={label} htmlFor="nama_instansi">Nama Instansi</label>
          <input id="nama_instansi" className={input} value={form.nama_instansi}
            onChange={(e) => set("nama_instansi", e.target.value)} required />
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <div className="sm:col-span-1">
            <label className={label} htmlFor="nama_kabupaten">Nama Kabupaten</label>
            <input id="nama_kabupaten" className={input} value={form.nama_kabupaten}
              onChange={(e) => set("nama_kabupaten", e.target.value)} required />
          </div>
          <div>
            <label className={label} htmlFor="kode_prov">Kode Provinsi</label>
            <input id="kode_prov" className={input} inputMode="numeric" maxLength={2} value={form.kode_prov}
              onChange={(e) => set("kode_prov", e.target.value.replace(/\D/g, ""))} required />
          </div>
          <div>
            <label className={label} htmlFor="kode_kab">Kode Kabupaten</label>
            <input id="kode_kab" className={input} inputMode="numeric" maxLength={2} value={form.kode_kab}
              onChange={(e) => set("kode_kab", e.target.value.replace(/\D/g, ""))} required />
          </div>
        </div>
        <p className="-mt-2 text-xs text-gray-500">
          Kode provinsi/kabupaten dipakai untuk validasi import Sub SLS 16 digit. Ubah hanya bila benar-benar perlu.
        </p>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className={label} htmlFor="bendahara_id">Bendahara</label>
            <select id="bendahara_id" className={input} value={form.bendahara_id ?? ""}
              onChange={(e) => set("bendahara_id", e.target.value || null)} required>
              <option value="">— pilih —</option>
              {users.map((u) => <option key={u.user_id} value={u.user_id}>{userLabel(u)}</option>)}
            </select>
          </div>
          <div>
            <label className={label} htmlFor="ppk_id">PPK</label>
            <select id="ppk_id" className={input} value={form.ppk_id ?? ""}
              onChange={(e) => set("ppk_id", e.target.value || null)} required>
              <option value="">— pilih —</option>
              {users.map((u) => <option key={u.user_id} value={u.user_id}>{userLabel(u)}</option>)}
            </select>
          </div>
          <div>
            <label className={label} htmlFor="default_kec_asal_id">Kecamatan Asal Default</label>
            <select id="default_kec_asal_id" className={input} value={form.default_kec_asal_id ?? ""}
              onChange={(e) => set("default_kec_asal_id", e.target.value || null)} required>
              <option value="">— pilih —</option>
              {kecamatan.map((k) => <option key={k.kec_id} value={k.kec_id}>{k.nama_kec} ({k.kode_kec})</option>)}
            </select>
            {kecamatan.length === 0 && (
              <p className="mt-1 text-xs text-amber-700">
                Belum ada kecamatan. Kecamatan terbentuk dari import Sub SLS (P2.3).
              </p>
            )}
          </div>
          <div>
            <label className={label} htmlFor="default_pejabat_ttd_st_id">Pejabat TTD Surat Tugas (opsional)</label>
            <select id="default_pejabat_ttd_st_id" className={input} value={form.default_pejabat_ttd_st_id ?? ""}
              onChange={(e) => set("default_pejabat_ttd_st_id", e.target.value || null)}>
              <option value="">— tidak diatur —</option>
              {users.map((u) => <option key={u.user_id} value={u.user_id}>{userLabel(u)}</option>)}
            </select>
          </div>
        </div>

        <div className="max-w-xs">
          <label className={label} htmlFor="tahun_aktif">Tahun Aktif</label>
          <input id="tahun_aktif" type="number" min={2000} max={2100} className={input} value={form.tahun_aktif}
            onChange={(e) => set("tahun_aktif", Number(e.target.value))} required />
          <p className="mt-1 text-xs text-gray-500">
            Dashboard hanya menampilkan kegiatan tahun ini. Untuk pergantian tahun beserta pengarsipan, gunakan bagian di bawah.
          </p>
        </div>

        <Notice m={msg} />
        <div className="flex items-center gap-3">
          <button type="submit" disabled={saving}
            className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-60">
            {saving ? "Menyimpan…" : "Simpan"}
          </button>
          {data.instansi?.updated_at && (
            <span className="text-xs text-gray-500">
              Terakhir diubah {new Date(data.instansi.updated_at).toLocaleString("id-ID")}
            </span>
          )}
        </div>
      </form>

      {!belumAda && (
        <section className="space-y-3 rounded-lg border border-amber-200 bg-amber-50 p-4 sm:p-6">
          <h2 className="text-base font-semibold text-gray-900">Ganti Tahun & Arsipkan Kegiatan Tahun Sebelumnya</h2>
          <p className="text-sm text-gray-700">
            Tahun Aktif saat ini <strong>{data.instansi?.tahun_aktif}</strong>. Kegiatan tahun anggaran sebelum
            Tahun Aktif yang belum diarsipkan: <strong>{data.kegiatanBelumArsip}</strong>.
          </p>
          <div className="flex flex-wrap items-end gap-3">
            <div>
              <label className={label} htmlFor="tahun_baru">Tahun Aktif baru</label>
              <input id="tahun_baru" type="number" min={data.instansi?.tahun_aktif ?? 2000} max={2100}
                className={`${input} w-32`} value={tahunBaru}
                onChange={(e) => setTahunBaru(Number(e.target.value))} />
            </div>
            <button type="button" onClick={arsipkan} disabled={archiving}
              className="rounded-md bg-amber-600 px-4 py-2 text-sm font-medium text-white hover:bg-amber-700 disabled:opacity-60">
              {archiving ? "Memproses…" : "Arsipkan Kegiatan Tahun Sebelumnya"}
            </button>
          </div>
          <p className="text-xs text-gray-600">
            Kegiatan tidak dihapus: statusnya menjadi ARSIP dan tetap bisa dibuka di tab Arsip.
          </p>
          <Notice m={arsipMsg} />
        </section>
      )}
    </div>
  );
}

function Notice({ m }: { m: { type: "ok" | "err"; text: string } | null }) {
  if (!m) return null;
  const cls = m.type === "ok" ? "bg-green-50 text-green-700 border-green-200" : "bg-red-50 text-red-700 border-red-200";
  return <div className={`rounded-md border p-3 text-sm ${cls}`} role="status">{m.text}</div>;
}
