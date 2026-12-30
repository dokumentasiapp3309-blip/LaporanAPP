import { redirect } from "next/navigation";
import { verifySession } from "@/lib/auth";
import { JudulHalaman } from "@/components/ui";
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
    <main className="mx-auto max-w-3xl space-y-4 p-4 sm:p-6">
      <JudulHalaman judul="Pengaturan Instansi" keterangan="Data instansi, pejabat penandatangan, Tahun Aktif, dan pergantian tahun anggaran." />
      <InstansiForm />
    </main>
  );
}
