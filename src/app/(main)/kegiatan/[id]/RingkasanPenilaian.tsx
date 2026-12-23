"use client";
// PN.3: ringkasan tab Penilaian satu kegiatan.
import Bintang from "../../Bintang";
import type { TargetNilai } from "@/lib/penilaian";

const mean = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
/** Rata-rata semua penilai, bobot sama. */
export const rerata = (t: TargetNilai) => mean([...(t.saya ? [t.saya.skor_rata_rata] : []), ...t.lainnya.map((l) => l.skor_rata_rata)]);
const nilaiDari = (a: TargetNilai[]) => mean(a.map(rerata).filter((n): n is number => n !== null));

export default function RingkasanPenilaian({ target, pml, onPilih }: { target: TargetNilai[]; pml: string; onPilih: (p: string) => void }) {
  const petugas = target.filter((t) => t.kategori === "PENILAIAN");
  const pengawas = target.filter((t) => t.kategori === "SUPERVISI");
  const grup = new Map<string, TargetNilai[]>();
  for (const t of petugas) if (t.pml) grup.set(t.pml, [...(grup.get(t.pml) ?? []), t]);
  const porsi = (a: TargetNilai[]) => a.filter((t) => t.dinilai_pml).length / a.length;

  return (
    <div className="mt-3 space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        {([["Petugas sudah dinilai", petugas], ["Pengawas sudah disupervisi", pengawas]] as const).map(([label, a]) => {
          const sudah = a.filter((t) => rerata(t) !== null).length;
          return (
            <div key={label} className="rounded-lg border border-gray-200 p-3">
              <p className="text-xs text-gray-500">{label}</p>
              <p className="text-2xl font-semibold tabular-nums text-gray-900">{sudah} <span className="text-sm font-normal text-gray-500">dari {a.length}</span></p>
              <progress value={sudah} max={a.length || 1} aria-label={label} className="h-2 w-full accent-blue-600" />
              <div className="mt-1 text-sm">Rata-rata <Bintang nilai={nilaiDari(a)} /></div>
            </div>
          );
        })}
      </div>
      {grup.size > 0 && (
        <div>
          <h3 className="text-sm font-semibold text-gray-900">Progres penilaian PML</h3>
          <p className="text-xs text-gray-500">Binaan yang sudah dinilai PML-nya. Klik untuk menyaring daftar.</p>
          <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {[...grup].sort((a, b) => porsi(a[1]) - porsi(b[1]) || a[0].localeCompare(b[0], "id")).map(([nama, a]) => (
              <button key={nama} type="button" aria-pressed={pml === nama} onClick={() => onPilih(pml === nama ? "" : nama)}
                className={`rounded-lg border p-3 text-left ${pml === nama ? "border-blue-600 bg-blue-50" : "border-gray-200"}`}>
                <span className="flex justify-between gap-2 text-sm">
                  <span className="truncate font-medium">{nama}</span>
                  <span className="shrink-0 text-xs tabular-nums text-gray-500">{a.filter((t) => t.dinilai_pml).length} dari {a.length}</span>
                </span>
                <progress value={porsi(a)} max={1} aria-label={`Progres ${nama}`} className={`h-2 w-full ${porsi(a) === 1 ? "accent-green-600" : "accent-blue-600"}`} />
                <span className="block text-xs text-gray-500">Rata-rata binaan <Bintang nilai={nilaiDari(a)} /></span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
