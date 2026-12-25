"use client";
/** PL.1 — Sakelar pulsa per termin + siapa penerimanya, di form kegiatan. */

export interface NilaiPulsa {
  pulsa_pelatihan: boolean;
  pulsa_pelatihan_tugas: string[];
  pulsa_pelatihan_pegawai: string[];
  pulsa_lapangan: boolean;
  pulsa_lapangan_tugas: string[];
  pulsa_lapangan_pegawai: string[];
}

export function ambilNilaiPulsa(x?: Partial<NilaiPulsa>): NilaiPulsa {
  return {
    pulsa_pelatihan: x?.pulsa_pelatihan ?? false,
    pulsa_pelatihan_tugas: x?.pulsa_pelatihan_tugas ?? ["PENDATAAN"],
    pulsa_pelatihan_pegawai: x?.pulsa_pelatihan_pegawai ?? ["MITRA"],
    pulsa_lapangan: x?.pulsa_lapangan ?? false,
    pulsa_lapangan_tugas: x?.pulsa_lapangan_tugas ?? ["PENDATAAN"],
    pulsa_lapangan_pegawai: x?.pulsa_lapangan_pegawai ?? ["MITRA"],
  };
}

const TUGAS = [["PENDATAAN", "Pencacah"], ["PENGAWASAN", "Pengawas"], ["SUPERVISI", "Supervisor"]];
const PEGAWAI = [["MITRA", "Mitra"], ["ASN", "ASN"]];

export default function PulsaPengaturan({ nilai, lapangan, adaPelatihan, ubah }: { nilai: NilaiPulsa; lapangan: boolean; adaPelatihan: boolean; ubah: (p: Partial<NilaiPulsa>) => void }) {
  const semuaTermin = lapangan ? (["pulsa_pelatihan", "pulsa_lapangan"] as const) : (["pulsa_pelatihan"] as const);
  const termin = semuaTermin.filter((t) => t !== "pulsa_pelatihan" || !lapangan || adaPelatihan);

  const grup = (kunci: `${"pulsa_pelatihan" | "pulsa_lapangan"}_${"tugas" | "pegawai"}`, opsi: string[][], judul: string) => (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
      <span className="w-20 text-xs text-gray-500">{judul}</span>
      {opsi.map(([v, teks]) => (
        <label key={v} className="flex items-center gap-1.5">
          <input
            type="checkbox"
            checked={nilai[kunci].includes(v)}
            onChange={(e) => ubah({ [kunci]: e.target.checked ? [...nilai[kunci], v] : nilai[kunci].filter((x) => x !== v) })}
          />
          {teks}
        </label>
      ))}
    </div>
  );

  return (
    <fieldset className="space-y-3 rounded-lg border border-gray-200 px-3 py-2.5 text-sm text-gray-700">
      <legend className="px-1 text-xs font-semibold">Bukti transfer pulsa</legend>
      {termin.map((t) => (
        <div key={t} className="space-y-1.5">
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={nilai[t]} onChange={(e) => ubah({ [t]: e.target.checked })} />
            {t === "pulsa_pelatihan" ? "Pulsa pelatihan" : "Pulsa lapangan"}
          </label>
          {nilai[t] && (
            <div className="space-y-1 pl-6">
              {grup(`${t}_tugas`, TUGAS, "Tugas")}
              {grup(`${t}_pegawai`, PEGAWAI, "Pegawai")}
            </div>
          )}
        </div>
      ))}
    </fieldset>
  );
}
