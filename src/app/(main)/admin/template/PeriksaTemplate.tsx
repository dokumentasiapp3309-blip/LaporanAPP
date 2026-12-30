"use client";

import { useEffect, useState } from "react";
import type { HasilPeriksa } from "@/lib/periksa-template";
import { MemuatPanel } from "@/components/umpan-balik";

export default function PeriksaTemplate({ templateId, onTersimpan }: { templateId: string; onTersimpan: () => void }) {
  const [hasil, setHasil] = useState<(HasilPeriksa & { tersimpan?: boolean }) | null>(null);
  const [galat, setGalat] = useState("");

  useEffect(() => {
    let batal = false;
    (async () => {
      try {
        const r = await fetch(`/api/admin/template/periksa?template_id=${encodeURIComponent(templateId)}`, { method: "POST" });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error((j as { error?: string }).error ?? "Terjadi kesalahan.");
        if (!batal) {
          setHasil(j as HasilPeriksa & { tersimpan?: boolean });
          if ((j as { tersimpan?: boolean }).tersimpan) onTersimpan();
        }
      } catch (e) {
        if (!batal) setGalat(e instanceof Error ? e.message : "Gagal memeriksa.");
      }
    })();
    return () => {
      batal = true;
    };
  }, [templateId, onTersimpan]);

  if (galat) return <p className="text-sm text-red-700">{galat}</p>;
  if (!hasil) return <MemuatPanel nama="hasil periksa" />;

  return (
    <div className="space-y-3 text-sm">
      <p className="text-slate-600">
        {hasil.jumlah} placeholder terbaca.{hasil.tersimpan ? " Daftar placeholder sudah disamakan." : " Daftar placeholder tidak diubah."}
      </p>
      {hasil.temuan.length === 0 ? (
        <p className="rounded-lg border border-green-200 bg-green-50 p-3 text-green-800">Tidak ada masalah.</p>
      ) : (
        <>
          {(["galat", "lain"] as const).map((grup) => {
            const daftar = hasil.temuan.filter((t) => (t.tingkat === "galat") === (grup === "galat"));
            if (daftar.length === 0) return null;
            const merah = grup === "galat";
            return (
              <details key={grup} open={merah}>
                <summary className={`flex min-h-11 cursor-pointer items-center font-medium ${merah ? "text-red-700" : "text-amber-800"}`}>
                  {daftar.length} {merah ? "galat" : "peringatan"}
                </summary>
                <ul className="space-y-2">
                  {daftar.map((t) => (
                    <li key={`${t.teks}|${t.pesan}`} className={`rounded-lg border p-3 ${merah ? "border-red-200 bg-red-50 text-red-800" : "border-amber-200 bg-amber-50 text-amber-900"}`}>
                      <code className="break-all text-xs font-semibold">{t.teks}</code>
                      <span className="mt-1 block">{t.pesan}</span>
                    </li>
                  ))}
                </ul>
              </details>
            );
          })}
        </>
      )}
    </div>
  );
}
