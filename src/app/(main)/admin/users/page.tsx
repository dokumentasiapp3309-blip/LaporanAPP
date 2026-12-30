import { Skeleton } from "@/components/umpan-balik";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { requireAdmin, type SessionUser } from "@/lib/auth";
import UsersClient from "./UsersClient";

async function AdminUsersContent() {
  let admin: SessionUser | null = null;
  let kode: string | null = null;
  try {
    admin = await requireAdmin();
  } catch (e) {
    kode = e instanceof Error ? e.message : "ERROR";
  }

  if (kode === "UNAUTHORIZED") redirect("/api/auth/sesi-habis");
  if (kode === "MUST_CHANGE_PASSWORD") redirect("/ganti-password");

  if (!admin) {
    return (
      <main className="mx-auto max-w-2xl p-6">
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {kode === "FORBIDDEN"
            ? "Halaman ini khusus Admin."
            : "Terjadi kesalahan saat memeriksa akses. Coba muat ulang halaman."}
        </div>
      </main>
    );
  }

  return <UsersClient currentUserId={admin.userId} />;
}

export default function AdminUsersPage() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto max-w-[90rem] p-6 text-sm text-slate-500">
          <Skeleton baris={6} />
        </main>
      }
    >
      <AdminUsersContent />
    </Suspense>
  );
}