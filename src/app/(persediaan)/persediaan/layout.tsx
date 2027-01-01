import { Suspense } from "react";
import { redirect } from "next/navigation";
import { aksesPersediaan } from "@/lib/persediaan/akses";
import { UmpanBalikHost } from "@/components/umpan-balik";
import ikon from "./ikon-header.svg";
import { MemuatPanel } from "./Memuat";
import Navigasi from "./Navigasi";

export const metadata = { title: "Persediaan" };

async function Isi({ children }: { children: React.ReactNode }) {
  let akses = null;
  let kode = "";
  try {
    akses = await aksesPersediaan();
  } catch (e) {
    kode = e instanceof Error ? e.message : "ERROR";
  }
  if (kode === "UNAUTHORIZED") redirect("/api/auth/sesi-habis");
  if (kode === "MUST_CHANGE_PASSWORD") redirect("/ganti-password");
  if (kode) throw new Error("Gagal memuat Persediaan.");

  return (
    <div className="tema-teal min-h-dvh bg-slate-50 pb-[var(--bar-bawah)] [--bar-bawah:calc(3.5rem+1px+env(safe-area-inset-bottom))] lg:[--bar-bawah:0px] print:min-h-0 print:bg-white print:pb-0">
      <header className="sticky top-0 z-10 flex h-14 items-center justify-between gap-3 bg-teal-700 px-4 text-white print:hidden">
        <p className="min-w-0 flex-1 truncate">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={ikon.src} alt="" width={36} height={36} className="mr-2 inline-block rounded-lg align-middle" />
          <span className="align-middle text-base font-semibold">Persediaan</span>
          {akses && <span className="ml-3 align-middle text-xs text-teal-100">{akses.nama}{akses.pengelola && ", Pengelola"}</span>}
        </p>
      </header>
      <div className="print:hidden"><UmpanBalikHost /></div>
      <div className="flex">
        {akses && <Navigasi pengelola={akses.pengelola} />}
        <div className="min-w-0 flex-1">
          {akses ? children : <p className="m-4 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">Persediaan khusus ASN.</p>}
        </div>
      </div>
    </div>
  );
}

export default function LayoutPersediaan({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<MemuatPanel nama="Persediaan" />}>
      <Isi>{children}</Isi>
    </Suspense>
  );
}
