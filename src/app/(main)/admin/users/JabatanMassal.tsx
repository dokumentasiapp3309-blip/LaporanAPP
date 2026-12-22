"use client";

import { useState } from "react";

/** Ubah jabatan semua mitra sekaligus (Admin): hitung dulu, konfirmasi, lalu ubah. */
export default function JabatanMassal({ onSelesai }: { onSelesai: () => void }) {
  const [jabatan, setJabatan] = useState("Mitra Statistik");
  const [hanyaKosong, setHanyaKosong] = useState(false);
  const [jumlah, setJumlah] = useState<number | null>(null); // terisi = menunggu konfirmasi
  const [sibuk, setSibuk] = useState(false);
  const [pesan, setPesan] = useState<{ ok: boolean; teks: string } | null>(null);

  async function kirim(hitungSaja: boolean) {
    setSibuk(true);
    setPesan(null);
    try {
      const res = await fetch("/api/admin/users/jabatan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jabatan, hanyaKosong, hitungSaja }),
      });
      const data = (await res.json().catch(() => null)) as { jumlah?: number; error?: string } | null;
      if (!res.ok || typeof data?.jumlah !== "number") throw new Error(data?.error ?? `Permintaan gagal (${res.status}).`);
      if (hitungSaja && data.jumlah > 0) setJumlah(data.jumlah);
      else {
        setJumlah(null);
        setPesan({
          ok: true,
          teks: hitungSaja ? "Tidak ada mitra yang perlu diubah." : `Jabatan ${data.jumlah} mitra diubah menjadi "${jabatan.trim()}".`,
        });
        if (!hitungSaja) onSelesai();
      }
    } catch (e) {
      setJumlah(null);
      setPesan({ ok: false, teks: (e as Error).message });
    } finally {
      setSibuk(false);
    }
  }

  const tombol = "rounded px-4 py-2 text-sm font-medium disabled:opacity-50";

  return (
    <section className="space-y-3 rounded-lg border border-gray-200 bg-white p-4 shadow-sm">
      <h2 className="font-medium">Ubah Jabatan Mitra</h2>
      <p className="text-sm text-gray-600">Berlaku untuk semua akun mitra, termasuk yang nonaktif. ASN tidak berubah.</p>
      <form
        onSubmit={(e) => { e.preventDefault(); void kirim(true); }}
        className="flex flex-wrap items-center gap-3"
      >
        <input
          aria-label="Jabatan baru"
          value={jabatan}
          required
          maxLength={100}
          disabled={sibuk}
          onChange={(e) => { setJabatan(e.target.value); setJumlah(null); }}
          className="w-64 rounded border border-gray-300 px-3 py-2 text-sm"
        />
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={hanyaKosong}
            disabled={sibuk}
            onChange={(e) => { setHanyaKosong(e.target.checked); setJumlah(null); }}
          />
          Hanya yang jabatannya masih kosong
        </label>
        <button type="submit" disabled={sibuk || !jabatan.trim() || jumlah !== null} className={`${tombol} bg-blue-600 text-white hover:bg-blue-700`}>
          Ubah...
        </button>
      </form>

      {jumlah !== null && (
        <div className="space-y-2 rounded border border-blue-200 bg-blue-50 p-3 text-sm">
          <p>Ubah jabatan <b>{jumlah}</b> mitra menjadi <b>{jabatan.trim()}</b>?</p>
          <div className="flex gap-2">
            <button type="button" disabled={sibuk} onClick={() => void kirim(false)} className={`${tombol} bg-blue-600 text-white hover:bg-blue-700`}>
              {sibuk ? "Mengubah..." : "Ya, ubah"}
            </button>
            <button type="button" disabled={sibuk} onClick={() => setJumlah(null)} className={`${tombol} border border-gray-300 bg-white`}>
              Batal
            </button>
          </div>
        </div>
      )}

      {pesan && (
        <div role="status" className={`rounded border p-3 text-sm ${pesan.ok ? "border-green-200 bg-green-50 text-green-800" : "border-red-200 bg-red-50 text-red-700"}`}>
          {pesan.teks}
        </div>
      )}
    </section>
  );
}
