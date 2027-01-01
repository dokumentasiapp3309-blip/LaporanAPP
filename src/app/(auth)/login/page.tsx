"use client";

import Logo, { KEPANJANGAN, NAMA_APLIKASI } from "@/components/Logo";
import { useState, type FormEvent } from "react";
import KolomPassword from "@/components/KolomPassword";
import { Spinner } from "@/components/umpan-balik";

export default function LoginPage() {
  const [idPegawai, setIdPegawai] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idPegawai, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Login gagal.");
        return;
      }
      // Persediaan P2: ASN tanpa penugasan aktif langsung ke tujuannya, tanpa pemilih tampilan.
      if (!data.mustChange) {
        const awal = await fetch("/awal?json=1", { cache: "no-store" }).then((r) => r.json()).catch(() => null);
        if (awal?.langsung) {
          window.location.replace(awal.tujuan);
          return;
        }
      }
      // P5.1b/P5.3c: pasang cookie tampilan awal; bila pengguna punya >1 pilihan (Aturan 19c) arahkan ke pemilih /tampilan.
      let keTampilan = false;
      try {
        const rt = await fetch("/api/petugas/tampilan", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
        const jt = await rt.json().catch(() => null);
        keTampilan = !!jt?.perluPilih;
      } catch {
        /* abaikan */
      }
      const tujuan = data.redirectTo ?? "/dashboard";
      // Muat halaman penuh agar cookie sesi baru dipakai dan cache navigasi sebelum login terbuang.
      window.location.replace(keTampilan && tujuan === "/dashboard" ? "/tampilan" : tujuan);
    } catch {
      setError("Tidak dapat terhubung ke server. Periksa koneksi internet, lalu tekan Masuk lagi.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
      <form
        onSubmit={onSubmit}
        className="w-full max-w-sm space-y-4 rounded-xl border border-slate-200 bg-white p-6 shadow-sm"
      >
        <div className="text-center">
          <Logo className="mx-auto mb-3 h-16 w-16" />
          <h1 className="text-xl font-semibold tracking-wide text-slate-900">{NAMA_APLIKASI}</h1>
          <p className="mt-1 text-xs text-gray-600">{KEPANJANGAN}</p>
          <p className="mt-1 text-sm text-gray-500">Gunakan NIP / ID Sobat Anda</p>
        </div>

        <div className="space-y-1">
          <label htmlFor="idPegawai" className="block text-sm font-medium text-gray-700">
            NIP / ID Sobat
          </label>
          <input
            id="idPegawai"
            type="text"
            inputMode="text"
            autoComplete="username"
            required
            value={idPegawai}
            onChange={(e) => setIdPegawai(e.target.value)}
            className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-200"
          />
        </div>

        <div className="space-y-1">
          <label htmlFor="password" className="block text-sm font-medium text-gray-700">
            Password
          </label>
          <KolomPassword
            id="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>

        {error && (
          <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={loading}
          className="ui-btn ui-btn-utama w-full"
        >
          {loading ? <span className="inline-flex items-center gap-2"><Spinner /> Sedang masuk…</span> : "Masuk"}
        </button>

        <p className="rounded-lg bg-gray-50 px-3 py-2 text-center text-xs text-gray-600">
          Lupa password? Minta Admin mereset password Anda.
        </p>
      </form>
    </main>
  );
}
