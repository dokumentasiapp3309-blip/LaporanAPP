"use client";
/** PL.1 — Sakelar pulsa per termin + siapa penerimanya, di form kegiatan. */

export interface NilaiPulsa {
  /** null = belum dijawab (kegiatan baru). */
  pulsa_pelatihan: boolean | null;
  pulsa_pelatihan_tugas: string[];
  pulsa_pelatihan_pegawai: string[];
  pulsa_lapangan: boolean | null;
  pulsa_lapangan_tugas: string[];
  pulsa_lapangan_pegawai: string[];
}

export function ambilNilaiPulsa(x?: Partial<NilaiPulsa>): NilaiPulsa {
  return {
    pulsa_pelatihan: x ? (x.pulsa_pelatihan ?? false) : null,
    pulsa_pelatihan_tugas: x?.pulsa_pelatihan_tugas ?? ["PENDATAAN"],
    pulsa_pelatihan_pegawai: x?.pulsa_pelatihan_pegawai ?? ["MITRA"],
    pulsa_lapangan: x ? (x.pulsa_lapangan ?? false) : null,
    pulsa_lapangan_tugas: x?.pulsa_lapangan_tugas ?? ["PENDATAAN"],
    pulsa_lapangan_pegawai: x?.pulsa_lapangan_pegawai ?? ["MITRA"],
  };
}

const TUGAS = [["PENDATAAN", "Pencacah"], ["PENGAWASAN", "Pengawas"], ["SUPERVISI", "Supervisor"]];
const PEGAWAI = [["MITRA", "Mitra"], ["ASN", "ASN"]];

export function ringkasPenerima(n: NilaiPulsa, t: "pulsa_pelatihan" | "pulsa_lapangan"): string {
  const nama = (opsi: string[][], pilih: string[]) => opsi.filter(([v]) => pilih.includes(v)).map(([, teks]) => teks).join(" & ") || "belum dipilih";
  return `${nama(TUGAS, n[`${t}_tugas`])}; ${nama(PEGAWAI, n[`${t}_pegawai`])}`;
}

/** Pertanyaan wajib dua pilihan, tanpa jawaban bawaan. */
export function TanyaWajib({ nama, tanya, ya = "Ada", nilai, salah, ubah, children }: { nama: string; tanya: string; ya?: string; nilai: boolean | null; salah: boolean; ubah: (v: boolean) => void; children?: React.ReactNode }) {
  const kosong = salah && nilai === null;
  return (
    <fieldset className={`rounded-lg border p-3 ${kosong ? "border-red-400 bg-red-50" : "border-gray-200"}`}>
      <legend className="px-1 text-sm font-medium text-gray-800">
        {tanya} <span className="text-red-600">*</span>
      </legend>
      <div className="flex gap-6">
        {[true, false].map((v) => (
          <label key={String(v)} className="flex min-h-11 cursor-pointer items-center gap-2 text-sm text-gray-700 sm:min-h-8">
            <input type="radio" name={nama} checked={nilai === v} onChange={() => ubah(v)} />
            {v ? ya : "Tidak"}
          </label>
        ))}
      </div>
      {kosong && <p className="text-xs text-red-700">Belum dijawab.</p>}
      {children}
    </fieldset>
  );
}

export default function PulsaPengaturan({ nilai, lapangan, adaPelatihan, salah, ubah }: { nilai: NilaiPulsa; lapangan: boolean; adaPelatihan: boolean; salah: boolean; ubah: (p: Partial<NilaiPulsa>) => void }) {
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
    <>
      {termin.map((t) => (
        <TanyaWajib
          key={t}
          nama={t}
          tanya={t === "pulsa_pelatihan" ? "Perlu bukti pulsa pelatihan?" : "Perlu bukti pulsa lapangan?"}
          nilai={nilai[t]}
          salah={salah}
          ubah={(v) => ubah({ [t]: v })}
        >
          {nilai[t] && (
            <div className="space-y-1 pl-6">
              {grup(`${t}_tugas`, TUGAS, "Tugas")}
              {grup(`${t}_pegawai`, PEGAWAI, "Pegawai")}
            </div>
          )}
        </TanyaWajib>
      ))}
    </>
  );
}
