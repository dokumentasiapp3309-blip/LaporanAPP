"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

export default function GantiPasswordPage() {
  const router = useRouter();
  const [passwordLama, setPasswordLama] = useState("");
  const [passwordBaru, setPasswordBaru] = useState("");
  const [konfirmasi, setKonfirmasi] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    if (passwordBaru.length < 6) {
      setError("Password baru minimal 6 karakter.");
      return;
    }
    if (passwordBaru !== konfirmasi) {
      setError("Konfirmasi password tidak sama.");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/auth/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ passwordLama, passwordBaru, konfirmasi }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Gagal mengganti password.");
        return;
      }
      router.replace(data.redirectTo ?? "/dashboard");
      router.refresh();
    } catch {
      setError("Tidak dapat terhubung ke server.");
    } finally {
      setLoading(false);
    }
  }

  async function onLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.replace("/login");
    router.refresh();
  }

  const inputCls =
    "w-full rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-200";

  return (
    <main className="flex min-h-screen items-center justify-center bg-gray-50 px-4">
      <form
        onSubmit={onSubmit}
        className="w-full max-w-sm space-y-4 rounded-xl bg-white p-6 shadow-md"
      >
        <div className="text-center">
          <h1 className="text-xl font-bold text-gray-900">Ganti Password</h1>
          <p className="mt-1 text-sm text-gray-500">
            Demi keamanan, Anda wajib mengganti password awal sebelum melanjutkan.
          </p>
        </div>

        <div className="space-y-1">
          <label htmlFor="lama" className="block text-sm font-medium text-gray-700">
            Password lama
          </label>
          <input
            id="lama"
            type="password"
            autoComplete="current-password"
            required
            value={passwordLama}
            onChange={(e) => setPasswordLama(e.target.value)}
            className={inputCls}
          />
        </div>

        <div className="space-y-1">
          <label htmlFor="baru" className="block text-sm font-medium text-gray-700">
            Password baru
          </label>
          <input
            id="baru"
            type="password"
            autoComplete="new-password"
            required
            minLength={6}
            value={passwordBaru}
            onChange={(e) => setPasswordBaru(e.target.value)}
            className={inputCls}
          />
        </div>

        <div className="space-y-1">
          <label htmlFor="konfirmasi" className="block text-sm font-medium text-gray-700">
            Ulangi password baru
          </label>
          <input
            id="konfirmasi"
            type="password"
            autoComplete="new-password"
            required
            value={konfirmasi}
            onChange={(e) => setKonfirmasi(e.target.value)}
            className={inputCls}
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
          {loading ? "Menyimpan..." : "Simpan Password Baru"}
        </button>

        <button
          type="button"
          onClick={onLogout}
          className="w-full text-center text-xs text-gray-500 underline"
        >
          Keluar
        </button>
      </form>
    </main>
  );
}
