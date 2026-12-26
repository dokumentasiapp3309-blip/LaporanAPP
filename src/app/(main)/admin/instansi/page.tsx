import { redirect } from "next/navigation";
import { verifySession } from "@/lib/auth";
import InstansiForm from "./InstansiForm";

export default async function AdminInstansiPage() {
  const session = await verifySession();
  if (!session) redirect("/api/auth/sesi-habis");
  if (session.mustChange) redirect("/ganti-password");

  if (session.role !== "ADMIN") {
    return (
      <main className="mx-auto max-w-3xl p-6">
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          Halaman ini khusus Admin.
        </div>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-3xl space-y-6 p-4 sm:p-6">
      <header>
        <h1 className="text-xl font-semibold text-gray-900">Pengaturan Instansi</h1>
        <p className="text-sm text-gray-600">
          Data instansi, pejabat penandatangan, Tahun Aktif, dan pergantian tahun anggaran.
        </p>
      </header>
      <InstansiForm />
    </main>
  );
}
