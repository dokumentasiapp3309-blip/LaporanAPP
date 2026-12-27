"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { konfirmasi, Skeleton, toast } from "@/components/umpan-balik";

type Akun = { user_id: string; nama_lengkap: string; is_aktif: boolean; dikunci_at: string | null; dikunci_alasan: string | null };
type Data = {
  terkunci: { user_id: string; nama_lengkap: string; sampai: string }[];
  ip: { ip: string; sampai: string }[];
  diblokir: { ip: string; alasan: string | null; dibuat_at: string }[];
  ipSaya: string;
  dikunci: Akun[];
  awal: { jumlah: number; items: Akun[] };
  hasil: Akun[];
};

const inp = "w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm";
const waktu = (v: string) => new Date(v).toLocaleString("id-ID", { timeZone: "Asia/Jakarta", dateStyle: "medium", timeStyle: "short" });

function Bagian({ judul, ket, kosong, children }: { judul: string; ket?: string; kosong?: string; children: ReactNode[] }) {
  return (
    <section className="rounded-lg border border-gray-200 bg-white">
      <div className="border-b border-gray-200 p-3">
        <h2 className="text-sm font-semibold">{judul}</h2>
        {ket ? <p className="text-xs text-gray-600">{ket}</p> : null}
      </div>
      <ul className="divide-y divide-gray-200">
        {children.length ? children : kosong ? <li className="p-3 text-sm text-gray-500">{kosong}</li> : null}
      </ul>
    </section>
  );
}

function Baris({ nama, ket, children }: { nama: string; ket?: string; children: ReactNode }) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
      <div className="min-w-0">
        <div className="font-medium break-words">{nama}</div>
        {ket ? <div className="text-xs text-gray-500">{ket}</div> : null}
      </div>
      {children}
    </li>
  );
}

export default function KeamananClient() {
  const [cari, setCari] = useState("");
  const [q, setQ] = useState("");
  const [alasan, setAlasan] = useState("");
  const [ipBaru, setIpBaru] = useState("");
  const [alasanIp, setAlasanIp] = useState("");
  const [data, setData] = useState<Data | null>(null);
  const [galat, setGalat] = useState("");
  const [sibuk, setSibuk] = useState(false);

  const muat = useCallback(async () => {
    const res = await fetch(`/api/admin/keamanan?q=${encodeURIComponent(q)}`, { cache: "no-store" }).catch(() => null);
    const json = await res?.json().catch(() => null);
    if (!res?.ok || !json) setGalat(json?.error ?? "Gagal memuat data.");
    else {
      setGalat("");
      setData(json as Data);
    }
  }, [q]);

  useEffect(() => {
    void muat();
  }, [muat]);

  async function aksi(body: Record<string, string>, sukses: string) {
    setSibuk(true);
    try {
      const res = await fetch("/api/admin/keamanan", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const json = await res.json().catch(() => null);
      if (!res.ok) return toast(json?.error ?? "Gagal menyimpan.", { gagal: true });
      toast(sukses);
      await muat();
      return true;
    } catch {
      toast("Tidak dapat terhubung ke server.", { gagal: true });
    } finally {
      setSibuk(false);
    }
  }

  async function kunci(a: Akun) {
    const ya = await konfirmasi({
      judul: `Kunci akun ${a.nama_lengkap}?`,
      pesan: "Akun langsung keluar dan tidak bisa login sampai dibuka Admin. Data dan penugasannya tetap ada.",
      bahaya: true,
    });
    if (ya) await aksi({ aksi: "kunci", user_id: a.user_id, alasan }, "Akun dikunci.");
  }

  async function blokir(ip: string) {
    const ya = await konfirmasi({
      judul: `Blokir permanen ${ip}?`,
      pesan: "Semua orang yang memakai jaringan ini (misalnya satu kantor atau satu operator seluler) tidak bisa login sampai blokir dibuka.",
      bahaya: true,
    });
    if (ya && (await aksi({ aksi: "blokir_ip", ip, alasan: alasanIp }, "Alamat IP diblokir."))) {
      setIpBaru("");
      setAlasanIp("");
    }
  }

  const tombolKunci = (a: Akun) =>
    a.dikunci_at ? (
      <button type="button" className="ui-btn ui-btn-sekunder" disabled={sibuk} onClick={() => aksi({ aksi: "buka_kunci", user_id: a.user_id }, "Kunci dibuka.")}>Buka kunci</button>
    ) : (
      <button type="button" className="ui-btn ui-btn-bahaya" disabled={sibuk} onClick={() => kunci(a)}>Kunci permanen</button>
    );

  return (
    <main className="mx-auto max-w-4xl space-y-4 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-semibold">Keamanan Akun</h1>
        <button type="button" className="ui-btn ui-btn-sekunder" disabled={sibuk} onClick={() => void muat()}>Muat ulang</button>
      </div>

      {galat ? <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">{galat}</div> : null}
      {!data ? (galat ? null : <Skeleton baris={6} />) : (
        <>
          <Bagian judul={`Terkunci sementara (${data.terkunci.length + data.ip.length})`} ket="Karena terlalu banyak percobaan login. Terbuka sendiri sesudah 15 menit." kosong="Tidak ada yang terkunci.">
            {[
              ...data.terkunci.map((t) => (
                <Baris key={t.user_id} nama={t.nama_lengkap} ket={`Sampai ${waktu(t.sampai)}`}>
                  <button type="button" className="ui-btn ui-btn-sekunder" disabled={sibuk} onClick={() => aksi({ aksi: "buka_sementara", user_id: t.user_id }, "Kunci dibuka.")}>Buka</button>
                </Baris>
              )),
              ...data.ip.map((t) => (
                <Baris key={t.ip} nama={`Alamat IP ${t.ip}`} ket={`Sampai ${waktu(t.sampai)}`}>
                  <div className="flex gap-2">
                    <button type="button" className="ui-btn ui-btn-sekunder" disabled={sibuk} onClick={() => aksi({ aksi: "buka_ip", ip: t.ip }, "Kunci dibuka.")}>Buka</button>
                    {t.ip === data.ipSaya ? null : <button type="button" className="ui-btn ui-btn-bahaya" disabled={sibuk} onClick={() => blokir(t.ip)}>Blokir permanen</button>}
                  </div>
                </Baris>
              )),
            ]}
          </Bagian>

          <Bagian judul={`IP diblokir permanen (${data.diblokir.length})`} ket={`IP Anda saat ini: ${data.ipSaya}`} kosong="Belum ada IP yang diblokir.">
            {data.diblokir.map((b) => (
              <Baris key={b.ip} nama={b.ip} ket={`Sejak ${waktu(b.dibuat_at)}${b.alasan ? ` · ${b.alasan}` : ""}`}>
                <button type="button" className="ui-btn ui-btn-sekunder" disabled={sibuk} onClick={() => aksi({ aksi: "buka_blokir_ip", ip: b.ip }, "Blokir dibuka.")}>Buka blokir</button>
              </Baris>
            ))}
          </Bagian>
          <form className="flex flex-wrap items-end gap-2 rounded-lg border border-gray-200 bg-gray-50 p-3" onSubmit={(e) => { e.preventDefault(); if (ipBaru.trim()) void blokir(ipBaru.trim()); }}>
            <label className="min-w-40 flex-1 text-xs font-medium text-gray-700">Blokir alamat IP
              <input className={inp} value={ipBaru} placeholder="contoh: 203.0.113.7" onChange={(e) => setIpBaru(e.target.value)} />
            </label>
            <label className="min-w-40 flex-1 text-xs font-medium text-gray-700">Alasan (opsional)
              <input className={inp} value={alasanIp} maxLength={200} onChange={(e) => setAlasanIp(e.target.value)} />
            </label>
            <button type="submit" className="ui-btn ui-btn-bahaya" disabled={sibuk || !ipBaru.trim()}>Blokir</button>
          </form>

          <Bagian judul={`Dikunci permanen (${data.dikunci.length})`} kosong="Belum ada akun yang dikunci.">
            {data.dikunci.map((a) => (
              <Baris key={a.user_id} nama={a.nama_lengkap} ket={`Sejak ${waktu(a.dikunci_at!)}${a.dikunci_alasan ? ` · ${a.dikunci_alasan}` : ""}`}>
                {tombolKunci(a)}
              </Baris>
            ))}
          </Bagian>

          <section className="space-y-2 rounded-lg border border-gray-200 bg-gray-50 p-3">
            <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); if (cari.trim() === q) void muat(); else setQ(cari.trim()); }}>
              <label className="min-w-48 flex-1 text-xs font-medium text-gray-700">Cari akun untuk dikunci
                <input className={inp} value={cari} placeholder="Nama atau NIP / ID Sobat" onChange={(e) => setCari(e.target.value)} />
              </label>
              <button type="submit" className="ui-btn ui-btn-utama">Cari</button>
            </form>
            <label className="block text-xs font-medium text-gray-700">Alasan mengunci (opsional, hanya dilihat Admin)
              <input className={inp} value={alasan} maxLength={200} onChange={(e) => setAlasan(e.target.value)} />
            </label>
          </section>
          {q ? (
            <Bagian judul={`Hasil pencarian "${q}"`} kosong="Tidak ditemukan.">
              {data.hasil.map((a) => (
                <Baris key={a.user_id} nama={a.nama_lengkap} ket={a.is_aktif ? undefined : "Nonaktif"}>{tombolKunci(a)}</Baris>
              ))}
            </Bagian>
          ) : null}

          <Bagian
            judul={`Masih memakai password awal (${data.awal.jumlah})`}
            ket={`Akun aktif yang belum mengganti password, paling rawan dibobol.${data.awal.jumlah > data.awal.items.length ? ` Ditampilkan ${data.awal.items.length} pertama.` : ""}`}
            kosong="Semua akun sudah mengganti password."
          >
            {data.awal.items.map((a) => <Baris key={a.user_id} nama={a.nama_lengkap}>{tombolKunci(a)}</Baris>)}
          </Bagian>
        </>
      )}
    </main>
  );
}
