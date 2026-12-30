"use client";

// Pemilih orang dengan ketik-cari; hasil dikelompokkan ASN di atas, Mitra di bawah.
import { useState } from "react";

export interface OrangPilihan {
  user_id: string;
  nama_lengkap: string;
  status_pegawai: string;
  domisili?: string | null;
  ket?: string;
}

const BATAS = 50;

export const urutPegawai = <T extends { status_pegawai: string }>(l: T[]) =>
  [...l].sort((a, b) => Number(b.status_pegawai === "ASN") - Number(a.status_pegawai === "ASN"));

export const namaKelompok = (s: string) => (s === "ASN" ? "ASN" : "Mitra");

export default function PilihOrang({ daftar, kembar, nilai = "", onPilih, placeholder, keAtas }: {
  /** Daftar membuka ke atas (dipakai di bilah bawah). */
  keAtas?: boolean;
  daftar: OrangPilihan[];
  kembar: Set<string>;
  nilai?: string;
  onPilih: (id: string) => void;
  placeholder: string;
}) {
  const [buka, setBuka] = useState(false);
  const [cari, setCari] = useState("");
  const kata = cari.trim().toLowerCase();
  const cocok = daftar.filter((u) => !kata || u.nama_lengkap.toLowerCase().includes(kata) || (u.domisili ?? "").toLowerCase().includes(kata));
  const kelompok = ["ASN", "Mitra"].map((judul) => ({ judul, isi: cocok.filter((u) => namaKelompok(u.status_pegawai) === judul) }));
  const terpilih = daftar.find((u) => u.user_id === nilai);

  function pilih(id: string) {
    onPilih(id);
    setBuka(false);
    setCari("");
  }

  return (
    <div className="relative w-full max-w-sm" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) { setBuka(false); setCari(""); } }}>
      <div className="flex gap-1">
        <input
          value={buka ? cari : (terpilih?.nama_lengkap ?? "")}
          placeholder={terpilih?.nama_lengkap ?? placeholder}
          aria-label={placeholder}
          onFocus={() => setBuka(true)}
          onClick={() => setBuka(true)}
          onChange={(e) => { setCari(e.target.value); setBuka(true); }}
          onKeyDown={(e) => {
            if (e.key === "Escape") setBuka(false);
            if (e.key === "Enter") {
              e.preventDefault();
              const pertama = kelompok.flatMap((g) => g.isi)[0];
              if (buka && kata && pertama) pilih(pertama.user_id);
            }
          }}
          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none"
        />
        {nilai && (
          <button type="button" onClick={() => pilih("")} aria-label="Kosongkan pilihan" className="rounded-lg border border-slate-300 bg-white px-2 text-sm text-slate-600 min-h-11 min-w-11 sm:min-h-8 sm:min-w-8">×</button>
        )}
      </div>
      {buka && (
        // preventDefault menjaga fokus di kotak cari saat daftar diklik atau digulir.
        <div onMouseDown={(e) => e.preventDefault()} className={`absolute left-0 right-0 z-20 ${keAtas ? "bottom-full mb-1" : "mt-1"} max-h-72 overflow-y-auto rounded-lg border border-slate-300 bg-white shadow-lg`}>
          {kelompok.map((g) => g.isi.length > 0 && (
            <div key={g.judul}>
              <p className="sticky top-0 bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">{g.judul} ({g.isi.length})</p>
              {g.isi.slice(0, BATAS).map((u) => (
                <button key={u.user_id} type="button" onClick={() => pilih(u.user_id)} className="block w-full px-3 py-1.5 text-left text-sm text-slate-900 hover:bg-blue-50 min-h-11 sm:min-h-8">
                  <span className="block">
                    {u.nama_lengkap}
                    {kembar.has(u.user_id) && <span className="ml-1.5 rounded bg-amber-100 px-1 py-0.5 text-xs font-medium text-amber-800">nama sama</span>}
                  </span>
                  {(u.domisili || u.ket) && <span className="block text-xs text-slate-500">{[u.domisili, u.ket].filter(Boolean).join(" · ")}</span>}
                </button>
              ))}
              {g.isi.length > BATAS && <p className="px-3 py-1 text-xs text-slate-500">{g.isi.length - BATAS} lainnya: ketik untuk mempersempit.</p>}
            </div>
          ))}
          {cocok.length === 0 && <p className="px-3 py-2 text-xs text-slate-500">Tidak ada yang cocok.</p>}
        </div>
      )}
    </div>
  );
}
