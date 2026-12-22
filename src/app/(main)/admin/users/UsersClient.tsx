"use client";

import { useCallback, useEffect, useState } from "react";
import MitraImporPanel from "./MitraImporPanel";
import JabatanMassal from "./JabatanMassal";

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

  const [pesan, setPesan] = useState<{ tipe: "ok" | "err"; teks: string } | null>(null);
  const [form, setForm] = useState<FormState | null>(null);
  const [saving, setSaving] = useState(false);

  const [file, setFile] = useState<File | null>(null);
  const [perbarui, setPerbarui] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importHasil, setImportHasil] = useState<ImportResult | null>(null);
  const [fileKey, setFileKey] = useState(0);

  const totalHalaman = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const muat = useCallback(async () => {
    setLoading(true);
    try {
      const sp = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
      if (q) sp.set("q", q);
      if (status) sp.set("status", status);
      if (aktif) sp.set("aktif", aktif);
      const d = await callApi<{ users: UserRow[]; total: number }>(`/api/admin/users?${sp.toString()}`);
      setUsers(d.users);
      setTotal(d.total);
    } catch (e) {
      setPesan({ tipe: "err", teks: (e as Error).message });
    } finally {
      setLoading(false);
    }
  }, [page, q, status, aktif]);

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
    setForm({ ...FORM_KOSONG });
  }

  function bukaEdit(u: UserRow) {
    setPesan(null);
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
    try {
      const { user_id, ...isi } = form;
      await callApi(`/api/admin/users`, {
        method: user_id ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(user_id ? { user_id, ...isi } : isi),
      });
      setPesan({
        tipe: "ok",
        teks: user_id ? "Data petugas disimpan." : "Petugas ditambahkan. Password awal: 123456 (wajib diganti saat login pertama).",
      });
      setForm(null);
      await muat();
    } catch (err) {
      setPesan({ tipe: "err", teks: (err as Error).message });
    } finally {
      setSaving(false);
    }
  }

  async function resetPassword(u: UserRow) {
    if (!window.confirm(`Reset password ${u.nama_lengkap} (${u.id_pegawai}) ke 123456?`)) return;
    setPesan(null);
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
    }
  }

  async function ubahAktif(u: UserRow) {
    const aksi = u.is_aktif ? "menonaktifkan" : "mengaktifkan kembali";
    if (!window.confirm(`Yakin ${aksi} ${u.nama_lengkap} (${u.id_pegawai})?`)) return;
    setPesan(null);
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

  const input = "w-full rounded border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none";
  const tombol = "rounded px-3 py-1.5 text-xs font-medium";

  return (
    <main className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">Master Petugas</h1>
          <p className="text-sm text-gray-600">Kelola akun pengguna. Password awal 123456, wajib diganti saat login pertama.</p>
        </div>
        <button onClick={bukaTambah} className="rounded bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700">
          + Tambah Petugas
        </button>
      </header>

      {pesan && (
        <div
          role="status"
          className={`rounded-lg border p-3 text-sm ${
            pesan.tipe === "ok" ? "border-green-200 bg-green-50 text-green-800" : "border-red-200 bg-red-50 text-red-700"
          }`}
        >
          {pesan.teks}
        </div>
      )}

      {form && (
        <form onSubmit={simpan} className="space-y-4 rounded-lg border border-gray-200 bg-white p-4 shadow-sm">
          <h2 className="font-medium">{form.user_id ? "Ubah Petugas" : "Tambah Petugas"}</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-sm">
              ID Pegawai (NIP / ID Sobat) *
              <input className={input} value={form.id_pegawai} required onChange={(e) => setForm({ ...form, id_pegawai: e.target.value })} />
            </label>
            <label className="text-sm">
              Nama Lengkap *
              <input className={input} value={form.nama_lengkap} required onChange={(e) => setForm({ ...form, nama_lengkap: e.target.value })} />
            </label>
            <label className="text-sm">
              NIK (16 digit, kosong = -)
              <input className={input} value={form.nik} inputMode="numeric" maxLength={16} onChange={(e) => setForm({ ...form, nik: e.target.value })} />
            </label>
            <label className="text-sm">
              Status Pegawai *
              <select className={input} value={form.status_pegawai} onChange={(e) => setForm({ ...form, status_pegawai: e.target.value as "ASN" | "MITRA" })}>
                <option value="ASN">ASN</option>
                <option value="MITRA">MITRA</option>
              </select>
            </label>
            <label className="text-sm">
              Pangkat
              <input className={input} value={form.pangkat} onChange={(e) => setForm({ ...form, pangkat: e.target.value })} />
            </label>
            <label className="text-sm">
              Golongan
              <input className={input} value={form.golongan} onChange={(e) => setForm({ ...form, golongan: e.target.value })} />
            </label>
            <label className="text-sm">
              Jabatan
              <input className={input} value={form.jabatan} onChange={(e) => setForm({ ...form, jabatan: e.target.value })} />
            </label>
            <label className="text-sm">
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
          <div className="flex gap-2">
            <button type="submit" disabled={saving} className="rounded bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50">
              {saving ? "Menyimpan..." : "Simpan"}
            </button>
            <button type="button" onClick={() => setForm(null)} className="rounded border border-gray-300 px-4 py-2 text-sm">
              Batal
            </button>
          </div>
        </form>
      )}

      <section className="space-y-3 rounded-lg border border-gray-200 bg-white p-4 shadow-sm">
        <h2 className="font-medium">Import Excel</h2>
        <p className="text-sm text-gray-600">
          Unduh template, isi di sheet <b>Data</b>, lalu unggah. Bila ada kesalahan di file, tidak ada data yang disimpan.
          Petugas baru berpassword 123456. Kolom role_global (USER / KETUA_TIM) boleh kosong: petugas baru jadi USER, role petugas lama tetap.
        </p>
        <form onSubmit={importExcel} className="flex flex-wrap items-center gap-3">
          <a href="/api/admin/users/template" className="rounded border border-gray-300 px-3 py-2 text-sm hover:bg-gray-50">
            Unduh Template
          </a>
          <input
            key={fileKey}
            type="file"
            accept=".xlsx"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            className="text-sm"
          />
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={perbarui} onChange={(e) => setPerbarui(e.target.checked)} />
            Perbarui data petugas yang sudah ada
          </label>
          <button type="submit" disabled={!file || importing} className="rounded bg-green-600 px-4 py-2 text-sm font-medium text-white hover:bg-green-700 disabled:opacity-50">
            {importing ? "Mengimpor..." : "Import"}
          </button>
        </form>

        {importHasil && importHasil.ok && (
          <div className="rounded border border-green-200 bg-green-50 p-3 text-sm text-green-800">
            Import selesai: {importHasil.dibuat} baru, {importHasil.diperbarui} diperbarui, {importHasil.dilewati} dilewati
            (sudah ada) dari {importHasil.totalBaris} baris.
          </div>
        )}
        {importHasil && !importHasil.ok && (
          <div className="rounded border border-red-200 bg-red-50 p-3 text-sm text-red-700">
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

      <JabatanMassal onSelesai={() => void muat()} />

      <MitraImporPanel onSelesai={() => (page === 1 ? void muat() : setPage(1))} />

      <section className="space-y-3">
        <form onSubmit={cari} className="flex flex-wrap items-center gap-2">
          <input
            className="w-64 rounded border border-gray-300 px-3 py-2 text-sm"
            placeholder="Cari ID atau nama..."
            value={qInput}
            onChange={(e) => setQInput(e.target.value)}
          />
          <select className="rounded border border-gray-300 px-2 py-2 text-sm" value={status} onChange={(e) => { setPage(1); setStatus(e.target.value); }}>
            <option value="">Semua status</option>
            <option value="ASN">ASN</option>
            <option value="MITRA">MITRA</option>
          </select>
          <select className="rounded border border-gray-300 px-2 py-2 text-sm" value={aktif} onChange={(e) => { setPage(1); setAktif(e.target.value); }}>
            <option value="true">Aktif</option>
            <option value="false">Nonaktif</option>
            <option value="">Semua</option>
          </select>
          <button type="submit" className="rounded border border-gray-300 px-3 py-2 text-sm hover:bg-gray-50">
            Cari
          </button>
          <span className="ml-auto text-sm text-gray-600">{total} petugas</span>
        </form>

        <div className="overflow-x-auto rounded-lg border border-gray-200 bg-white">
          <table className="min-w-full text-left text-sm">
            <thead className="bg-gray-50 text-xs uppercase text-gray-600">
              <tr>
                <th className="px-3 py-2">ID Pegawai</th>
                <th className="px-3 py-2">Nama</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2">Jabatan</th>
                <th className="px-3 py-2">Role</th>
                <th className="px-3 py-2">Akun</th>
                <th className="px-3 py-2 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {loading && users.length === 0 && (
                <tr><td colSpan={7} className="px-3 py-6 text-center text-gray-500">Memuat...</td></tr>
              )}
              {!loading && users.length === 0 && (
                <tr><td colSpan={7} className="px-3 py-6 text-center text-gray-500">Tidak ada data.</td></tr>
              )}
              {users.map((u) => (
                <tr key={u.user_id} className={u.is_aktif ? "" : "bg-gray-50 text-gray-500"}>
                  <td className="px-3 py-2 font-mono text-xs">{u.id_pegawai}</td>
                  <td className="px-3 py-2">{u.nama_lengkap}</td>
                  <td className="px-3 py-2">{u.status_pegawai}</td>
                  <td className="px-3 py-2">{u.jabatan}</td>
                  <td className="px-3 py-2">{u.role_global === "VIEWER" ? "Viewer" : u.role_global === "KETUA_TIM" ? "Ketua Tim" : u.role_global}</td>
                  <td className="px-3 py-2">
                    {u.is_aktif ? "Aktif" : "Nonaktif"}
                    {u.must_change_password && <span className="ml-1 text-xs text-amber-600">(belum ganti password)</span>}
                  </td>
                  <td className="px-3 py-2">
                    <div className="flex flex-wrap justify-end gap-1">
                      <button onClick={() => bukaEdit(u)} className={`${tombol} border border-gray-300 hover:bg-gray-50`}>Ubah</button>
                      <button onClick={() => resetPassword(u)} className={`${tombol} border border-amber-300 text-amber-700 hover:bg-amber-50`}>Reset Password</button>
                      {u.user_id !== currentUserId && (
                        <button
                          onClick={() => ubahAktif(u)}
                          className={`${tombol} border ${u.is_aktif ? "border-red-300 text-red-700 hover:bg-red-50" : "border-green-300 text-green-700 hover:bg-green-50"}`}
                        >
                          {u.is_aktif ? "Nonaktifkan" : "Aktifkan"}
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="flex items-center justify-between text-sm">
          <button disabled={page <= 1 || loading} onClick={() => setPage((p) => p - 1)} className="rounded border border-gray-300 px-3 py-1.5 disabled:opacity-40">
            ‹ Sebelumnya
          </button>
          <span>Halaman {page} dari {totalHalaman}</span>
          <button disabled={page >= totalHalaman || loading} onClick={() => setPage((p) => p + 1)} className="rounded border border-gray-300 px-3 py-1.5 disabled:opacity-40">
            Berikutnya ›
          </button>
        </div>
      </section>
    </main>
  );
}
