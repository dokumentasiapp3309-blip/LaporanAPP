"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Dialog, JudulHalaman, KeadaanKosong, Status } from "@/components/ui";
import MitraImporPanel from "./MitraImporPanel";
import JabatanMassal from "./JabatanMassal";
import { konfirmasi, Sibuk, Skeleton, toast } from "@/components/umpan-balik";
import { IkonBerkas, IkonCari, IkonDaya, IkonFilter, IkonKunci, IkonLainnya, IkonTambah } from "@/components/ikon";

type RoleGlobal = "ADMIN" | "KETUA_TIM" | "USER" | "VIEWER";

interface UserRow {
  user_id: string;
  id_pegawai: string;
  nik: string;
  nama_lengkap: string;
  status_pegawai: "ASN" | "MITRA";
  pangkat: string;
  golongan: string;
  jabatan: string;
  role_global: RoleGlobal;
  is_aktif: boolean;
  must_change_password: boolean;
}

interface FormState {
  user_id: string | null;
  id_pegawai: string;
  nik: string;
  nama_lengkap: string;
  status_pegawai: "ASN" | "MITRA";
  pangkat: string;
  golongan: string;
  jabatan: string;
  role_global: RoleGlobal;
}

interface ImportError {
  baris: number;
  kolom: string | null;
  pesan: string;
}

interface ImportResult {
  ok: boolean;
  error?: string;
  totalBaris?: number;
  dibuat?: number;
  diperbarui?: number;
  dilewati?: number;
  jumlahError?: number;
  errors?: ImportError[];
}

const FORM_KOSONG: FormState = {
  user_id: null,
  id_pegawai: "",
  nik: "",
  nama_lengkap: "",
  status_pegawai: "ASN",
  pangkat: "",
  golongan: "",
  jabatan: "",
  role_global: "USER",
};

const PAGE_SIZE = 25;

async function callApi<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  let data: unknown = null;
  try {
    data = await res.json();
  } catch {
    /* bukan JSON */
  }
  if (!res.ok) {
    const msg = (data as { error?: string } | null)?.error ?? `Permintaan gagal (${res.status}).`;
    throw new Error(msg);
  }
  return data as T;
}

export default function UsersClient({ currentUserId }: { currentUserId: string }) {
  const [users, setUsers] = useState<UserRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);

  const [qInput, setQInput] = useState("");
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [aktif, setAktif] = useState("true");
  const [role, setRole] = useState("");
  const [belumGanti, setBelumGanti] = useState(false);
  const [galatForm, setGalatForm] = useState("");
  const urutanMuat = useRef(0);

  const setPesan = (p: { tipe: "ok" | "err"; teks: string } | null) => {
    if (p) toast(p.teks, { gagal: p.tipe === "err" });
  };
  const [form, setForm] = useState<FormState | null>(null);
  const [saving, setSaving] = useState(false);

  const [file, setFile] = useState<File | null>(null);
  const [perbarui, setPerbarui] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importHasil, setImportHasil] = useState<ImportResult | null>(null);
  const [fileKey, setFileKey] = useState(0);

  const [panel, setPanel] = useState<"excel" | "jabatan" | "mitra" | null>(null);
  const [bukaAksiMassal, setBukaAksiMassal] = useState(false);
  const [bukaFilter, setBukaFilter] = useState(false);
  const [menuId, setMenuId] = useState<string | null>(null);
  const [prosesId, setProsesId] = useState<string | null>(null);

  useEffect(() => {
    if (!menuId && !bukaAksiMassal) return;
    const tutup = () => {
      setMenuId(null);
      setBukaAksiMassal(false);
    };
    const klik = (e: MouseEvent) => {
      if (!(e.target as HTMLElement).closest("[data-menu]")) tutup();
    };
    const tombolEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") tutup();
    };
    document.addEventListener("click", klik);
    document.addEventListener("keydown", tombolEsc);
    return () => {
      document.removeEventListener("click", klik);
      document.removeEventListener("keydown", tombolEsc);
    };
  }, [menuId, bukaAksiMassal]);

  const totalHalaman = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const muat = useCallback(async () => {
    const urutan = ++urutanMuat.current;
    setLoading(true);
    try {
      const sp = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
      if (q) sp.set("q", q);
      if (status) sp.set("status", status);
      if (aktif) sp.set("aktif", aktif);
      if (role) sp.set("role", role);
      if (belumGanti) sp.set("ganti", "belum");
      const d = await callApi<{ users: UserRow[]; total: number }>(`/api/admin/users?${sp.toString()}`);
      if (urutan !== urutanMuat.current) return; // jawaban usang
      const halamanAkhir = Math.max(1, Math.ceil(d.total / PAGE_SIZE));
      if (page > halamanAkhir) {
        setPage(halamanAkhir);
        return;
      }
      setUsers(d.users);
      setTotal(d.total);
    } catch (e) {
      if (urutan !== urutanMuat.current) return;
      setPesan({ tipe: "err", teks: (e as Error).message });
    } finally {
      if (urutan === urutanMuat.current) setLoading(false);
    }
  }, [page, q, status, aktif, role, belumGanti]);

  useEffect(() => {
    void muat();
  }, [muat]);

  function cari(e: React.FormEvent) {
    e.preventDefault();
    setPage(1);
    setQ(qInput.trim());
  }

  function bukaTambah() {
    setPesan(null);
    setGalatForm("");
    setForm({ ...FORM_KOSONG });
  }

  function bukaEdit(u: UserRow) {
    setPesan(null);
    setGalatForm("");
    setForm({
      user_id: u.user_id,
      id_pegawai: u.id_pegawai,
      nik: u.nik === "-" ? "" : u.nik,
      nama_lengkap: u.nama_lengkap,
      status_pegawai: u.status_pegawai,
      pangkat: u.pangkat === "-" ? "" : u.pangkat,
      golongan: u.golongan === "-" ? "" : u.golongan,
      jabatan: u.jabatan === "-" ? "" : u.jabatan,
      role_global: u.role_global,
    });
  }

  async function simpan(e: React.FormEvent) {
    e.preventDefault();
    if (!form) return;
    setSaving(true);
    setPesan(null);
    setGalatForm("");
    try {
      const { user_id, ...isi } = form;
      await callApi(`/api/admin/users`, {
        method: user_id ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(user_id ? { user_id, ...isi } : isi),
      });
      setPesan({
        tipe: "ok",
        teks: user_id ? `Data ${form.nama_lengkap} disimpan.` : `${form.nama_lengkap} ditambahkan. Password awal: 123456 (wajib diganti saat login pertama).`,
      });
      setForm(null);
      await muat();
    } catch (err) {
      setGalatForm((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function resetPassword(u: UserRow) {
    if (!(await konfirmasi({ judul: "Reset password?", pesan: `Password ${u.nama_lengkap} (${u.id_pegawai}) kembali ke 123456.`, bahaya: true }))) return;
    setPesan(null);
    setProsesId(u.user_id);
    try {
      await callApi(`/api/auth/reset-password`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ user_id: u.user_id }),
      });
      setPesan({ tipe: "ok", teks: `Password ${u.nama_lengkap} direset ke 123456. Wajib diganti saat login berikutnya.` });
      await muat();
    } catch (err) {
      setPesan({ tipe: "err", teks: (err as Error).message });
    } finally {
      setProsesId(null);
    }
  }

  async function ubahAktif(u: UserRow) {
    const aksi = u.is_aktif ? "menonaktifkan" : "mengaktifkan kembali";
    setPesan(null);
    setProsesId(u.user_id);
    let peringatanTugas = "";
    if (u.is_aktif) {
      try {
        const { tugas: t } = await callApi<{ tugas: { ketuaTim: number; operator: number; petugas: number; pengawas: number; total: number } }>(`/api/admin/users?tugas=${u.user_id}`);
        if (t.total > 0) {
          const rincian = ([["Ketua Tim", t.ketuaTim], ["Operator", t.operator], ["Petugas", t.petugas], ["Pengawas", t.pengawas]] as const)
            .filter(([, n]) => n > 0)
            .map(([peran, n]) => `${peran}: ${n}`)
            .join(", ");
          peringatanTugas = `\n\nMasih bertugas di ${t.total} kegiatan yang belum diarsipkan (${rincian}).`;
        }
      } catch {
        peringatanTugas = "\n\nTugas aktifnya tidak bisa diperiksa.";
      }
    }
    if (!(await konfirmasi({ judul: u.is_aktif ? "Nonaktifkan petugas?" : "Aktifkan petugas?", pesan: `Yakin ${aksi} ${u.nama_lengkap} (${u.id_pegawai})?${peringatanTugas}`, bahaya: u.is_aktif }))) {
      setProsesId(null);
      return;
    }
    try {
      await callApi(`/api/admin/users`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ user_id: u.user_id, is_aktif: !u.is_aktif }),
      });
      setPesan({ tipe: "ok", teks: `${u.nama_lengkap} ${u.is_aktif ? "dinonaktifkan" : "diaktifkan kembali"}.` });
      await muat();
    } catch (err) {
      setPesan({ tipe: "err", teks: (err as Error).message });
    } finally {
      setProsesId(null);
    }
  }

  async function importExcel(e: React.FormEvent) {
    e.preventDefault();
    if (!file) return;
    setImporting(true);
    setImportHasil(null);
    setPesan(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("perbarui", perbarui ? "true" : "false");
      const res = await fetch("/api/admin/users/import", { method: "POST", body: fd });
      let data: ImportResult;
      try {
        data = (await res.json()) as ImportResult;
      } catch {
        data = { ok: false, error: `Permintaan gagal (${res.status}).` };
      }
      if (!res.ok) data.ok = false;
      setImportHasil(data);
      if (data.ok) {
        setFile(null);
        setFileKey((k) => k + 1);
        setPage(1);
        await muat();
      }
    } catch (err) {
      setImportHasil({ ok: false, error: (err as Error).message });
    } finally {
      setImporting(false);
    }
  }

  const input = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500 disabled:bg-slate-100 disabled:text-slate-500";

  return (
    <main className="mx-auto max-w-[90rem] space-y-4 p-4 sm:p-6">
      <JudulHalaman
        judul="Master Petugas"
        keterangan="Kelola akun ASN & Mitra, impor data Excel, role, dan reset password."
        aksi={
          <div className="flex flex-wrap gap-2">
            <div className="relative" data-menu>
              <button
                type="button"
                aria-expanded={bukaAksiMassal}
                onClick={() => setBukaAksiMassal(!bukaAksiMassal)}
                className="ui-btn ui-btn-sekunder"
              >
                <IkonBerkas /> Impor &amp; massal
              </button>
              {bukaAksiMassal && (
                <div className="absolute left-0 z-20 mt-1 w-52 rounded-lg border border-slate-200 bg-white py-1 shadow-lg sm:left-auto sm:right-0">
                  {([["excel", "Import Excel"], ["jabatan", "Ubah Jabatan Mitra"], ["mitra", "Impor Mitra Tahunan"]] as const).map(([k, teks]) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => {
                        setPanel(k);
                        setBukaAksiMassal(false);
                      }}
                      className="flex min-h-11 w-full items-center px-3 text-left text-sm text-slate-700 hover:bg-blue-50"
                    >
                      {teks}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <button type="button" onClick={bukaTambah} className={`ui-btn ${panel ? "ui-btn-sekunder" : "ui-btn-utama"}`}>
              <IkonTambah /> Tambah Petugas
            </button>
          </div>
        }
      />


      {form && (
        <Dialog
          judul={form.user_id ? "Ubah Petugas" : "Tambah Petugas"}
          onTutup={() => {
            if (!saving) setForm(null);
          }}
          aksi={
            <>
              <button type="button" disabled={saving} onClick={() => setForm(null)} className="ui-btn ui-btn-sekunder">
                Batal
              </button>
              <button type="submit" form="form-petugas" disabled={saving} className="ui-btn ui-btn-utama">
                {saving ? <Sibuk>Menyimpan...</Sibuk> : "Simpan"}
              </button>
            </>
          }
        >
          <form id="form-petugas" onSubmit={simpan} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-sm text-slate-700">
                ID Pegawai (NIP / ID Sobat) *
                <input className={input} value={form.id_pegawai} required onChange={(e) => setForm({ ...form, id_pegawai: e.target.value })} />
              </label>
              <label className="text-sm text-slate-700">
                Nama Lengkap *
                <input className={input} value={form.nama_lengkap} required onChange={(e) => setForm({ ...form, nama_lengkap: e.target.value })} />
              </label>
              <label className="text-sm text-slate-700">
                Status Pegawai *
                <select className={input} value={form.status_pegawai} onChange={(e) => setForm({ ...form, status_pegawai: e.target.value as "ASN" | "MITRA" })}>
                  <option value="ASN">ASN</option>
                  <option value="MITRA">MITRA</option>
                </select>
              </label>
              <label className="text-sm text-slate-700">
                Jabatan
                <input className={input} value={form.jabatan} onChange={(e) => setForm({ ...form, jabatan: e.target.value })} />
              </label>
              <label className="text-sm text-slate-700 sm:col-span-2">
                Role Global
                <select
                  className={input}
                  value={form.role_global}
                  disabled={form.user_id === currentUserId}
                  onChange={(e) => setForm({ ...form, role_global: e.target.value as RoleGlobal })}
                >
                  <option value="USER">USER</option>
                  <option value="KETUA_TIM">Ketua Tim</option>
                  <option value="ADMIN">ADMIN</option>
                  <option value="VIEWER">Viewer (hanya-lihat)</option>
                </select>
              </label>
            </div>
            <details>
              <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium text-blue-700 sm:min-h-8">Data tambahan (NIK, pangkat, golongan)</summary>
              <div className="grid gap-3 pt-1 sm:grid-cols-2">
                <label className="text-sm text-slate-700">
                  NIK (16 digit, kosong = -)
                  <input className={input} value={form.nik} inputMode="numeric" maxLength={16} onChange={(e) => setForm({ ...form, nik: e.target.value })} />
                </label>
                <label className="text-sm text-slate-700">
                  Pangkat
                  <input className={input} value={form.pangkat} onChange={(e) => setForm({ ...form, pangkat: e.target.value })} />
                </label>
                <label className="text-sm text-slate-700">
                  Golongan
                  <input className={input} value={form.golongan} onChange={(e) => setForm({ ...form, golongan: e.target.value })} />
                </label>
              </div>
            </details>
            {galatForm && (
              <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{galatForm}</p>
            )}
          </form>
        </Dialog>
      )}

      {panel && (
        <div className="flex justify-end">
          <button type="button" onClick={() => setPanel(null)} className="min-h-11 text-sm font-medium text-blue-700 hover:underline sm:min-h-8">
            Tutup panel
          </button>
        </div>
      )}
      <div hidden={panel !== "excel"}>
        <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <h2 className="text-base font-semibold text-slate-900">Import Excel</h2>
          <p className="text-sm text-slate-600">
            Unduh template, isi di sheet <b>Data</b>, lalu unggah. Bila ada kesalahan di file, tidak ada data yang disimpan.
            Petugas baru berpassword 123456. Kolom role_global (USER / KETUA_TIM) boleh kosong: petugas baru jadi USER, role petugas lama tetap.
          </p>
          <form onSubmit={importExcel} className="flex flex-wrap items-center gap-3">
            <a href="/api/admin/users/template" className="ui-btn ui-btn-sekunder">
              Unduh Template
            </a>
            <input
              key={fileKey}
              type="file"
              accept=".xlsx"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              className="text-sm"
            />
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input type="checkbox" checked={perbarui} onChange={(e) => setPerbarui(e.target.checked)} />
              Perbarui data petugas yang sudah ada
            </label>
            <button type="submit" disabled={!file || importing} className="ui-btn ui-btn-utama">
              {importing ? <Sibuk>Mengimpor...</Sibuk> : "Import"}
            </button>
          </form>

          {importHasil && importHasil.ok && (
            <div className="rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-800">
              Import selesai: {importHasil.dibuat} baru, {importHasil.diperbarui} diperbarui, {importHasil.dilewati} dilewati
              (sudah ada) dari {importHasil.totalBaris} baris.
            </div>
          )}
          {importHasil && !importHasil.ok && (
            <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
              <p className="font-medium">{importHasil.error}</p>
              {importHasil.errors && importHasil.errors.length > 0 && (
                <>
                  <p className="mt-1">
                    {importHasil.jumlahError} kesalahan
                    {importHasil.jumlahError! > importHasil.errors.length ? ` (menampilkan ${importHasil.errors.length} pertama)` : ""}:
                  </p>
                  <ul className="mt-1 max-h-60 list-disc space-y-0.5 overflow-auto pl-5">
                    {importHasil.errors.map((er, i) => (
                      <li key={i}>
                        {er.baris > 0 ? `Baris ${er.baris}` : "File"}
                        {er.kolom ? ` · ${er.kolom}` : ""}: {er.pesan}
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>
          )}
        </section>
      </div>
      <div hidden={panel !== "jabatan"}>
        <JabatanMassal onSelesai={() => void muat()} />
      </div>
      <div hidden={panel !== "mitra"}>
        <MitraImporPanel onSelesai={() => (page === 1 ? void muat() : setPage(1))} />
      </div>

      <section className="space-y-3">
        <form onSubmit={cari} className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-0 flex-1 sm:max-w-xs">
            <input
              className="min-h-11 w-full rounded-lg border border-slate-300 bg-white pl-3 pr-11 text-sm text-slate-900 sm:min-h-9"
              placeholder="Cari ID atau nama..."
              value={qInput}
              onChange={(e) => setQInput(e.target.value)}
            />
            {qInput && (
              <button
                type="button"
                onClick={() => {
                  setQInput("");
                  setPage(1);
                  setQ("");
                }}
                aria-label="Hapus pencarian"
                className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-slate-400 transition-colors hover:text-slate-700"
              >
                ×
              </button>
            )}
          </div>
          <button type="submit" aria-label="Cari" title="Cari" className="ui-btn ui-btn-sekunder min-w-11 !px-2.5 sm:min-w-9">
            <IkonCari />
          </button>
          <button type="button" aria-label="Filter" title="Filter" aria-expanded={bukaFilter} onClick={() => setBukaFilter(!bukaFilter)} className="ui-btn ui-btn-sekunder relative min-w-11 !px-2.5 sm:min-w-9">
            <IkonFilter />
            {(status !== "" || aktif !== "true" || role !== "" || belumGanti) && <span className="absolute right-1 top-1 h-2 w-2 rounded-full bg-blue-600" />}
          </button>
          {bukaFilter && (
            <div className="order-last flex w-full flex-wrap gap-2 rounded-xl border border-slate-200 bg-white p-3">
              <select aria-label="Status pegawai" className="min-h-11 rounded-lg border border-slate-300 bg-white px-2 text-sm sm:min-h-9" value={status} onChange={(e) => { setPage(1); setStatus(e.target.value); }}>
                <option value="">Semua status</option>
                <option value="ASN">ASN</option>
                <option value="MITRA">MITRA</option>
              </select>
              <select aria-label="Status akun" className="min-h-11 rounded-lg border border-slate-300 bg-white px-2 text-sm sm:min-h-9" value={aktif} onChange={(e) => { setPage(1); setAktif(e.target.value); }}>
                <option value="true">Aktif</option>
                <option value="false">Nonaktif</option>
                <option value="">Aktif &amp; nonaktif</option>
              </select>
              <select aria-label="Role" className="min-h-11 rounded-lg border border-slate-300 bg-white px-2 text-sm sm:min-h-9" value={role} onChange={(e) => { setPage(1); setRole(e.target.value); }}>
                <option value="">Semua role</option>
                <option value="USER">USER</option>
                <option value="KETUA_TIM">Ketua Tim</option>
                <option value="ADMIN">ADMIN</option>
                <option value="VIEWER">Viewer</option>
              </select>
              <label className="flex min-h-11 items-center gap-2 text-sm text-slate-700 sm:min-h-9">
                <input type="checkbox" checked={belumGanti} onChange={(e) => { setPage(1); setBelumGanti(e.target.checked); }} />
                Belum ganti password
              </label>
            </div>
          )}
          <span className="ml-auto text-sm tabular-nums text-slate-600">{total} petugas</span>
        </form>

        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
          <table className="ui-daftar w-full text-left text-sm">
            <thead className="bg-slate-100 text-xs text-slate-700">
              <tr>
                <th className="px-3 py-2 font-semibold">Nama</th>
                <th className="px-3 py-2 font-semibold">Status</th>
                <th className="px-3 py-2 font-semibold">Jabatan</th>
                <th className="px-3 py-2 font-semibold">Role</th>
                <th className="px-3 py-2 font-semibold">Akun</th>
                <th className="px-3 py-2"><span className="sr-only">Aksi</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading && users.length === 0 && (
                <tr><td colSpan={6} className="px-3 py-6 text-center text-slate-500"><Skeleton /></td></tr>
              )}
              {!loading && users.length === 0 && (
                <tr>
                  <td colSpan={6} className="p-4">
                    <KeadaanKosong>Tidak ada data petugas yang cocok.</KeadaanKosong>
                  </td>
                </tr>
              )}
              {users.map((u) => (
                <tr
                  key={u.user_id}
                  data-klik
                  onClick={(e) => {
                    if (!(e.target as HTMLElement).closest("[data-menu]")) bukaEdit(u);
                  }}
                  className={`transition-colors ${u.is_aktif ? "" : "bg-slate-50 text-slate-500"}`}
                >
                  <td className="px-3 py-2">
                    <button type="button" className="text-left font-medium text-blue-700 hover:underline" aria-label={`Ubah ${u.nama_lengkap}`}>{u.nama_lengkap}</button>
                    <span className="block font-mono text-xs text-slate-500">{u.id_pegawai}</span>
                  </td>
                  <td data-label="Status" className="px-3 py-2 text-xs sm:text-sm">{u.status_pegawai}</td>
                  <td data-label="Jabatan" className="px-3 py-2 text-xs sm:text-sm">{u.jabatan}</td>
                  <td data-label="Role" className="px-3 py-2 text-xs sm:text-sm">{u.role_global === "VIEWER" ? "Viewer" : u.role_global === "KETUA_TIM" ? "Ketua Tim" : u.role_global}</td>
                  <td data-label="Akun" className="px-3 py-2 text-xs sm:text-sm">
                    <span className="inline-flex flex-wrap items-center gap-1">
                      {u.is_aktif ? "Aktif" : <Status jenis="netral">Nonaktif</Status>}
                      {u.must_change_password && <Status jenis="belum">Belum ganti password</Status>}
                    </span>
                  </td>
                  <td data-aksi className="px-3 py-2 text-right">
                    {u.user_id !== currentUserId && (
                      <div className="relative inline-block cursor-auto text-left" data-menu>
                        <button
                          type="button"
                          aria-label={`Lainnya untuk ${u.nama_lengkap}`}
                          title="Lainnya"
                          aria-expanded={menuId === u.user_id}
                          disabled={prosesId === u.user_id}
                          onClick={() => setMenuId(menuId === u.user_id ? null : u.user_id)}
                          className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 sm:min-h-8 sm:min-w-8"
                        >
                          {prosesId === u.user_id ? "…" : <IkonLainnya />}
                        </button>
                        {menuId === u.user_id && (
                          <div className="absolute right-0 z-20 mt-1 w-44 rounded-lg border border-slate-200 bg-white py-1 shadow-lg">
                            <button
                              type="button"
                              onClick={() => {
                                setMenuId(null);
                                void resetPassword(u);
                              }}
                              className="flex min-h-11 w-full items-center gap-2 px-3 text-xs font-medium text-amber-800 hover:bg-amber-50"
                            >
                              <IkonKunci /> Reset Password
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setMenuId(null);
                                void ubahAktif(u);
                              }}
                              className={`flex min-h-11 w-full items-center gap-2 px-3 text-xs font-medium ${u.is_aktif ? "text-red-700 hover:bg-red-50" : "text-green-700 hover:bg-green-50"}`}
                            >
                              <IkonDaya /> {u.is_aktif ? "Nonaktifkan" : "Aktifkan"}
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-slate-700">
          <button type="button" disabled={page <= 1 || loading} onClick={() => setPage((p) => p - 1)} className="ui-btn ui-btn-sekunder">
            ‹ Sebelumnya
          </button>
          <span className="tabular-nums">Halaman {page} dari {totalHalaman}</span>
          <button type="button" disabled={page >= totalHalaman || loading} onClick={() => setPage((p) => p + 1)} className="ui-btn ui-btn-sekunder">
            Berikutnya ›
          </button>
        </div>
      </section>
    </main>
  );
}
