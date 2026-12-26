"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import KolomPassword from "@/components/KolomPassword";
import { Spinner } from "@/components/umpan-balik";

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
          <KolomPassword
            id="lama"
            autoComplete="current-password"
            required
            value={passwordLama}
            onChange={(e) => setPasswordLama(e.target.value)}
          />
        </div>

        <div className="space-y-1">
          <label htmlFor="baru" className="block text-sm font-medium text-gray-700">
            Password baru
          </label>
          <KolomPassword
            id="baru"
            autoComplete="new-password"
            required
            minLength={6}
            value={passwordBaru}
            onChange={(e) => setPasswordBaru(e.target.value)}
          />
        </div>

        <p className={`text-xs ${passwordBaru.length >= 6 ? "text-green-700" : "text-gray-600"}`}>
          {passwordBaru.length >= 6 ? "✓ " : ""}Password baru minimal 6 karakter.
        </p>

        <div className="space-y-1">
          <label htmlFor="konfirmasi" className="block text-sm font-medium text-gray-700">
            Ulangi password baru
          </label>
          <KolomPassword
            id="konfirmasi"
            autoComplete="new-password"
            required
            value={konfirmasi}
            onChange={(e) => setKonfirmasi(e.target.value)}
          />
        </div>

        {konfirmasi && (
          <p aria-live="polite" className={`text-xs ${passwordBaru === konfirmasi ? "text-green-700" : "text-amber-800"}`}>
            {passwordBaru === konfirmasi ? "✓ Ulangan password cocok." : "Ulangan password belum sama."}
          </p>
        )}

        {error && (
          <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={loading}
          className="min-h-11 w-full rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
        >
          {loading ? <span className="inline-flex items-center gap-2"><Spinner /> Menyimpan…</span> : "Simpan Password Baru"}
        </button>

        <button
          type="button"
          onClick={onLogout}
          className="ui-btn ui-btn-sekunder w-full"
        >
          Keluar
        </button>
      </form>
    </main>
  );
}
