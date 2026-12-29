"use client";
// PN.3: pemantauan tab Penilaian: siapa yang sudah menilai, tanpa menampilkan nilainya.
import { labelPml, type TargetNilai } from "@/lib/penilaian";

function Baris({ nama, total, belum }: { nama: string; total: number; belum: string[] }) {
  const sudah = total - belum.length;
  return (
    <details className="rounded-lg border border-gray-200 px-3">
      <summary className="flex min-h-11 cursor-pointer flex-wrap items-center gap-x-3 py-1 text-sm">
        <span className="min-w-0 flex-1 truncate font-medium text-gray-900">{nama}</span>
        <span className={`tabular-nums ${belum.length ? "text-gray-700" : "font-semibold text-green-700"}`}>
          {belum.length ? `${sudah} dari ${total}` : `✓ ${total} dari ${total}`}
        </span>
        <progress value={sudah} max={total} aria-label={`Progres ${nama}`} className={`h-2 w-full ${belum.length ? "accent-blue-600" : "accent-green-600"}`} />
      </summary>
      <p className="pb-2 text-sm text-gray-600">{belum.length ? `Belum dinilai: ${belum.join(", ")}` : "Semua sudah dinilai."}</p>
    </details>
  );
}

export default function RingkasanPenilaian({ target }: { target: TargetNilai[] }) {
  const petugas = target.filter((t) => t.kategori === "PENILAIAN");
  const pengawas = target.filter((t) => t.kategori === "SUPERVISI");
  const belumKetua = (a: TargetNilai[]) => a.filter((t) => !t.dinilai_ketua).map((t) => t.nama);
  const grup = new Map<string, TargetNilai[]>();
  for (const t of petugas) if (t.pml_id) grup.set(t.pml_id, [...(grup.get(t.pml_id) ?? []), t]);
  const label = labelPml(petugas);
  const porsi = (a: TargetNilai[]) => a.filter((t) => t.dinilai_pml).length / a.length;

  return (
    <div className="mt-3 space-y-3">
      <div className="space-y-2">
        <h3 className="text-sm font-semibold text-gray-900">Penilaian Ketua Tim</h3>
        {petugas.length > 0 && <Baris nama="Petugas" total={petugas.length} belum={belumKetua(petugas)} />}
        {pengawas.length > 0 && <Baris nama="Pengawas" total={pengawas.length} belum={belumKetua(pengawas)} />}
      </div>
      {grup.size > 0 && (
        <div className="space-y-2">
          <h3 className="text-sm font-semibold text-gray-900">Penilaian Pengawas atas pencacahnya</h3>
          {[...grup]
            .sort((a, b) => porsi(a[1]) - porsi(b[1]) || (label.get(a[0]) ?? "").localeCompare(label.get(b[0]) ?? "", "id"))
            .map(([id, a]) => (
              <Baris key={id} nama={label.get(id) ?? ""} total={a.length} belum={a.filter((t) => !t.dinilai_pml).map((t) => t.nama)} />
            ))}
        </div>
      )}
    </div>
  );
}
