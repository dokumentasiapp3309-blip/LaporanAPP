"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

export default function LoginPage() {
  const router = useRouter();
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
      // P5.1b: pasang cookie tampilan awal (petugas -> /petugas, pengelola -> /dashboard); gagal pun tidak menghalangi login.
      try {
        await fetch("/api/petugas/tampilan", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
      } catch {
        /* abaikan */
      }
      router.replace(data.redirectTo ?? "/dashboard");
      router.refresh();
    } catch {
      setError("Tidak dapat terhubung ke server.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-gray-50 px-4">
      <form
        onSubmit={onSubmit}
        className="w-full max-w-sm space-y-4 rounded-xl bg-white p-6 shadow-md"
      >
        <div className="text-center">
          <h1 className="text-xl font-bold text-gray-900">Masuk Aplikasi</h1>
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
          <input
            id="password"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-200"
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
          className="w-full rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
        >
          {loading ? "Memproses..." : "Masuk"}
        </button>

        <p className="text-center text-xs text-gray-400">
          Lupa password? Hubungi Admin untuk reset.
        </p>
      </form>
    </main>
  );
}
