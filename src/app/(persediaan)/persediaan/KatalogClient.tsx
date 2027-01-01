/* eslint-disable @next/next/no-img-element */
"use client";

import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";
import { KeadaanGagal, KeadaanKosong } from "@/components/ui";
import { toast } from "@/components/umpan-balik";
import { MemuatPanel } from "./Memuat";
import { siapkanFotoSampel } from "@/lib/foto-client";
import DialogAjukan, { type Ubah } from "./DialogAjukan";
import { ambil, ambilSimpan, angka, tersimpan } from "@/lib/persediaan/klien";

const MAKS_BARANG = 100; // sama dengan batas di server

interface Barang {
  barang_id: string;
  nama: string;
  satuan: string;
  stok: number;
  /** Total pengajuan DIAJUKAN (tanpa yang sedang diubah). Informasi saja. */
  diajukan: number;
  foto: string | null;
}

type Asli = { barang_id: string; nama: string; jumlah_diminta: number };

/** Pilihan belum terkirim, per tab. Penyimpanan browser boleh gagal: abaikan. */
const SIMPAN = "persediaan:pilihan";
function bacaPilihan(): Record<string, number> {
  try {
    const x: unknown = JSON.parse(sessionStorage.getItem(SIMPAN) ?? "{}");
    return Object.fromEntries(Object.entries(x ?? {}).filter((e): e is [string, number] => Number.isInteger(e[1]) && e[1] > 0));
  } catch {
    return {};
  }
}

/** Pilihan tampilan Kotak / Daftar, diingat di perangkat ini. */
const TAMPILAN = "persediaan:tampilan";
let tampilanKini: "kotak" | "daftar" | null = null;
const pendengar = new Set<() => void>();
function bacaTampilan(): "kotak" | "daftar" {
  if (!tampilanKini) {
    try {
      tampilanKini = localStorage.getItem(TAMPILAN) === "daftar" ? "daftar" : "kotak";
    } catch {
      tampilanKini = "kotak";
    }
  }
  return tampilanKini;
}
function aturTampilan(v: "kotak" | "daftar") {
  tampilanKini = v;
  try {
    localStorage.setItem(TAMPILAN, v);
  } catch {}
  pendengar.forEach((f) => f());
}
function langganan(f: () => void) {
  pendengar.add(f);
  return () => { pendengar.delete(f); };
}

const urlFoto = (b: Barang) => `/api/persediaan/barang/${b.barang_id}/foto?kecil=1&v=${b.foto}`;

/** Nama barang di mode daftar. Foto baru dimuat saat disorot, difokus, atau diketuk. */
function NamaBerfoto({ b }: { b: Barang }) {
  const [buka, setBuka] = useState(false);
  if (!b.foto) return <p className="flex min-h-11 items-center break-words text-sm font-semibold text-slate-900">{b.nama}</p>;
  return (
    <div className="relative">
      <button
        type="button"
        aria-expanded={buka}
        onPointerEnter={(e) => { if (e.pointerType === "mouse") setBuka(true); }}
        onPointerLeave={(e) => { if (e.pointerType === "mouse") setBuka(false); }}
        onFocus={(e) => { if (e.currentTarget.matches(":focus-visible")) setBuka(true); }}
        onBlur={() => setBuka(false)}
        onKeyDown={(e) => { if (e.key === "Escape") setBuka(false); }}
        onClick={(e) => {
          const jenis = (e.nativeEvent as PointerEvent).pointerType;
          setBuka((v) => (jenis === "touch" || jenis === "pen" ? !v : true));
        }}
        className="min-h-11 w-full break-words text-left text-sm font-semibold text-slate-900 underline decoration-dotted underline-offset-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600"
      >
        {b.nama}
      </button>
      {buka && <img src={urlFoto(b)} alt={`Foto ${b.nama}`} className="pointer-events-none absolute left-0 top-full z-[4] aspect-square w-48 rounded-xl border border-slate-300 bg-white object-cover shadow-lg" />}
    </div>
  );
}

export default function KatalogClient({ pengelola, ubah }: { pengelola: boolean; ubah?: string }) {
  // Data terakhir tampil dulu, lalu diperbarui di belakang.
  const [items, setItems] = useState<Barang[] | null>(() => (ubah ? null : tersimpan<{ items: Barang[] }>("/api/persediaan/barang")?.items ?? null));
  const [galat, setGalat] = useState("");
  const [cari, setCari] = useState("");
  const [versi, setVersi] = useState(0);
  const [unggah, setUnggah] = useState("");
  /** barang_id -> jumlah yang diisi. 0 = kolom sedang dikosongkan. */
  const [pilih, setPilih] = useState<Record<string, number>>(() => (ubah ? {} : bacaPilihan()));
  const [ajukan, setAjukan] = useState(false);
  /** Pengajuan yang sedang diubah. */
  const [lama, setLama] = useState<(Ubah & { nomor: string; items: Asli[] }) | null>(null);
  const [galatUbah, setGalatUbah] = useState("");
  const [versiUbah, setVersiUbah] = useState(0);
  const [kelolaFoto, setKelolaFoto] = useState(false);
  const tampilan = useSyncExternalStore(langganan, bacaTampilan, () => "kotak" as const);
  /** Keterangan sesudah "Ajukan lagi" dari Riwayat. */
  const [catatan, setCatatan] = useState<string[]>([]);

  // Mode ubah memakai pilihan sendiri, jadi simpanan pengajuan baru tidak disentuh.
  useEffect(() => {
    if (ubah) return;
    try {
      sessionStorage.setItem(SIMPAN, JSON.stringify(pilih));
    } catch {}
  }, [ubah, pilih]);

  useEffect(() => {
    if (!ubah) return;
    let lepas = false;
    ambil<{ permintaan: Ubah & { nomor: string; status: string; permintaan_id: string }; items: Asli[] }>(`/api/persediaan/permintaan/${encodeURIComponent(ubah)}`)
      .then((j) => {
        if (j.permintaan.status !== "DIAJUKAN") throw new Error("Pengajuan ini sudah tidak bisa diubah. Buka Riwayat.");
        if (lepas) return;
        setGalatUbah("");
        setLama({ ...j.permintaan, id: j.permintaan.permintaan_id, items: j.items });
        setPilih(Object.fromEntries(j.items.map((i) => [i.barang_id, i.jumlah_diminta])));
      })
      .catch((e: Error) => {
        if (!lepas) setGalatUbah(e.message);
      });
    return () => {
      lepas = true;
    };
  }, [ubah, versiUbah]);

  useEffect(() => {
    let lepas = false;
    ambilSimpan<{ items: Barang[] }>(`/api/persediaan/barang${ubah ? `?ubah=${encodeURIComponent(ubah)}` : ""}`)
      .then((j) => {
        if (!lepas) {
          setGalat("");
          setItems(j.items);
        }
      })
      .catch((e: Error) => {
        if (!lepas) setGalat(e.message);
      });
    return () => {
      lepas = true;
    };
  }, [versi, ubah]);

  // "Ajukan lagi" dari Riwayat (?ulang=): isi pilihan, disesuaikan dengan stok. Pilihan lain dipertahankan.
  useEffect(() => {
    if (!items || ubah) return;
    const url = new URL(window.location.href);
    const id = url.searchParams.get("ulang");
    if (!id) return;
    // Dibuang dari alamat, agar muat ulang tidak mengisi ulang.
    url.searchParams.delete("ulang");
    window.history.replaceState(null, "", url);
    // Stok diambil baru: yang di layar bisa masih data simpanan.
    Promise.all([
      ambil<{ items: Asli[] }>(`/api/persediaan/permintaan/${encodeURIComponent(id)}`),
      ambilSimpan<{ items: Barang[] }>("/api/persediaan/barang"),
    ])
      .then(([j, { items: segar }]) => {
        setItems(segar);
        const baru = { ...bacaPilihan() };
        const lain = Object.keys(baru).filter((k) => !j.items.some((a) => a.barang_id === k)).length;
        const kosong: string[] = [];
        const kurang: string[] = [];
        for (const a of j.items) {
          const stok = segar.find((b) => b.barang_id === a.barang_id)?.stok ?? 0;
          if (!stok || (!(a.barang_id in baru) && Object.keys(baru).length >= MAKS_BARANG)) kosong.push(a.nama);
          else {
            baru[a.barang_id] = Math.min(a.jumlah_diminta, stok);
            if (stok < a.jumlah_diminta) kurang.push(a.nama);
          }
        }
        setPilih(baru);
        setCatatan([
          j.items.length > kosong.length ? "Pilihan diisi dari pengajuan lama. Periksa, lalu tekan Ajukan." : "Tidak ada barang dari pengajuan lama yang bisa dipilih.",
          ...(kosong.length ? [`Tidak tersedia: ${kosong.join(", ")}.`] : []),
          ...(kurang.length ? [`Jumlah dikurangi sesuai stok: ${kurang.join(", ")}.`] : []),
          ...(lain ? [`${lain} barang yang Anda pilih sebelumnya masih ada di daftar.`] : []),
        ]);
      })
      .catch((e: Error) => toast(`${e.message} Tekan Ajukan lagi dari Riwayat.`, { gagal: true }));
  }, [items, ubah]);

  async function kirim(id: string, file?: File) {
    if (!file) return;
    setUnggah(id);
    try {
      const data = new FormData();
      data.set("foto", await siapkanFotoSampel(file));
      await ambil(`/api/persediaan/barang/${id}/foto`, { method: "POST", body: data });
      toast("Foto tersimpan.");
      setVersi((v) => v + 1);
    } catch (e) {
      toast(e instanceof Error ? e.message : "Gagal mengunggah. Coba lagi.", { gagal: true });
    } finally {
      setUnggah("");
    }
  }

  // Barang habis di urutan bawah; urutan abjad dari server tetap.
  const tampil = (items?.filter((b) => b.nama.toLowerCase().includes(cari.trim().toLowerCase())) ?? []).sort((a, b) => Number(a.stok <= 0) - Number(b.stok <= 0));
  // Dibatasi stok terbaru: setelah dimuat ulang, barang habis keluar dari pilihan.
  const dipilih = (items ?? [])
    .map((b) => ({ barang_id: b.barang_id, nama: b.nama, satuan: b.satuan, jumlah: Math.min(pilih[b.barang_id] ?? 0, b.stok) }))
    .filter((b) => b.jumlah > 0);
  const penuh = dipilih.length >= MAKS_BARANG;
  // Saat mengubah: barang lama yang kini habis, nonaktif, atau stoknya kurang.
  const berkurang = items && lama ? lama.items.filter((a) => (items.find((b) => b.barang_id === a.barang_id)?.stok ?? 0) < a.jumlah_diminta) : [];
  const menunggu = !!ubah && !lama;

  /** null = keluarkan dari pilihan. */
  function isi(id: string, jumlah: number | null) {
    setPilih((lama) => {
      const baru = { ...lama };
      if (jumlah === null) delete baru[id];
      else baru[id] = jumlah;
      return baru;
    });
  }

  const teksStok = (b: Barang) => (
    <p className={`text-xs ${b.stok ? "text-slate-500" : "font-semibold text-red-700"}`}>
      {b.stok ? `Tersedia ${angka(Math.max(b.stok - b.diajukan, 0))} ${b.satuan}` : "Habis"}
      {b.stok > 0 && b.diajukan > 0 && <span className="text-amber-800"> ({angka(b.diajukan)} sedang diajukan)</span>}
    </p>
  );

  const kontrol = (b: Barang) => (
    b.barang_id in pilih ? (
        <div className="flex items-center gap-1">
          <button type="button" aria-label={`Kurangi ${b.nama}`} onClick={() => isi(b.barang_id, pilih[b.barang_id] > 1 ? Math.min(pilih[b.barang_id], b.stok) - 1 : null)} className="ui-btn ui-btn-sekunder min-h-11 min-w-11">−</button>
          <input
            type="text"
            inputMode="numeric"
            aria-label={`Jumlah ${b.nama}, maksimal ${b.stok}`}
            value={pilih[b.barang_id] ? Math.min(pilih[b.barang_id], b.stok) : ""}
            onChange={(e) => isi(b.barang_id, Math.min(Number(e.target.value.replace(/\D/g, "")), b.stok))}
            onBlur={() => { if (!pilih[b.barang_id]) isi(b.barang_id, null); }}
            className="min-h-11 w-full min-w-0 rounded-lg border border-blue-600 text-center text-base font-semibold text-slate-900 sm:text-sm"
          />
          <button type="button" aria-label={`Tambah ${b.nama}`} disabled={pilih[b.barang_id] >= b.stok} onClick={() => isi(b.barang_id, Math.min(pilih[b.barang_id] + 1, b.stok))} className="ui-btn ui-btn-sekunder min-h-11 min-w-11">+</button>
        </div>
      ) : (
        <button type="button" disabled={penuh} onClick={() => isi(b.barang_id, 1)} className="ui-btn ui-btn-sekunder min-h-11 w-full">Pilih</button>
      )
  );

  const tombolFoto = (b: Barang, kelas: string) => (
    <label className={`ui-btn ui-btn-link min-h-11 cursor-pointer focus-within:ring-2 ${kelas}`}>
      {unggah === b.barang_id ? "Mengunggah…" : b.foto ? "Ganti foto" : "Unggah foto"}
      <input type="file" accept="image/jpeg,image/png" className="sr-only" disabled={!!unggah} onChange={(e) => { void kirim(b.barang_id, e.target.files?.[0]); e.target.value = ""; }} />
    </label>
  );

  return (
    <>
    <main className="mx-auto max-w-[90rem] space-y-4 p-4">
      {ubah && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white p-4 text-sm">
            <p className="font-semibold text-slate-900">{lama ? `Mengubah pengajuan ${lama.nomor}` : "Mengubah pengajuan"}</p>
            <Link href="/persediaan/riwayat" className="ui-btn ui-btn-sekunder min-h-11">Batal ubah</Link>
          </div>
          {berkurang.length > 0 && (
            <p role="alert" className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
              Stok sekarang kurang dari permintaan lama untuk: {berkurang.map((a) => a.nama).join(", ")}. Jumlahnya disesuaikan atau barangnya dikeluarkan. Periksa sebelum menyimpan.
            </p>
          )}
        </div>
      )}
      {catatan.length > 0 && (
        <div role="status" className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          {catatan.map((c) => <p key={c}>{c}</p>)}
          <button type="button" onClick={() => setCatatan([])} className="ui-btn ui-btn-link min-h-11">Tutup keterangan</button>
        </div>
      )}
      {/* Menempel di bawah header saat daftar digulir. */}
      <div className="sticky top-14 z-[5] -mx-4 flex flex-wrap items-center gap-2 bg-slate-50 px-4 py-2">
        <input type="search" value={cari} onChange={(e) => setCari(e.target.value)} placeholder="Cari nama barang" aria-label="Cari nama barang" className="min-h-11 w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 text-base sm:max-w-sm sm:text-sm" />
        <div role="group" aria-label="Tampilan" className="flex shrink-0 gap-1">
          {(["kotak", "daftar"] as const).map((v) => (
            <button key={v} type="button" aria-pressed={tampilan === v} onClick={() => aturTampilan(v)} className={`ui-btn min-h-11 ${tampilan === v ? "!border-teal-700 bg-teal-50 text-teal-800" : "ui-btn-sekunder"}`}>
              {v === "kotak" ? "Kotak" : "Daftar"}
            </button>
          ))}
        </div>
        {pengelola && (
          <button type="button" role="switch" aria-checked={kelolaFoto} onClick={() => setKelolaFoto((v) => !v)} className={`ui-btn min-h-11 shrink-0 ${kelolaFoto ? "!border-teal-700 bg-teal-50 text-teal-800" : "ui-btn-sekunder"}`}>
            {kelolaFoto && <span aria-hidden="true">✓</span>}Kelola foto
          </button>
        )}
      </div>
      {/* Gagal memperbarui: data terakhir tetap tampil di bawahnya. */}
      {galat && items && <KeadaanGagal pesan={galat} onCobaLagi={() => setVersi((v) => v + 1)} />}
      {galatUbah ? (
        <KeadaanGagal pesan={galatUbah} onCobaLagi={() => setVersiUbah((v) => v + 1)} />
      ) : galat && !items ? (
        <KeadaanGagal pesan={galat} onCobaLagi={() => setVersi((v) => v + 1)} />
      ) : !items || menunggu ? (
        <MemuatPanel nama="daftar barang" baris={6} />
      ) : !tampil.length ? (
        <KeadaanKosong>Tidak ada barang.</KeadaanKosong>
      ) : tampilan === "daftar" ? (
        <ul className="grid gap-2 lg:grid-cols-2">
          {tampil.map((b) => (
            <li key={b.barang_id} className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-3 py-2">
              <div className="min-w-0 flex-1">
                <NamaBerfoto b={b} />
                {teksStok(b)}
                {pengelola && kelolaFoto && tombolFoto(b, "mt-1")}
              </div>
              {b.stok > 0 && <div className="w-36 shrink-0 sm:w-40">{kontrol(b)}</div>}
            </li>
          ))}
        </ul>
      ) : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5 xl:grid-cols-6">
          {tampil.map((b) => (
            <li key={b.barang_id} className="flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white">
              {b.foto ? (
                <img src={urlFoto(b)} alt={b.nama} loading="lazy" className="aspect-square w-full object-cover" />
              ) : (
                <div className="flex aspect-square items-center justify-center bg-slate-100 text-xs text-slate-500">Belum ada foto</div>
              )}
              <div className="flex flex-1 flex-col gap-1 p-3">
                <p className="text-sm font-semibold text-slate-900">{b.nama}</p>
                {teksStok(b)}
                {/* mt-auto: tombol menempel di dasar kartu, sejajar walau panjang nama berbeda. */}
                {b.stok > 0 && <div className="mt-auto pt-2">{kontrol(b)}</div>}
                {pengelola && kelolaFoto && tombolFoto(b, b.stok > 0 ? "mt-1" : "mt-auto")}
              </div>
            </li>
          ))}
        </ul>
      )}
    </main>
      {dipilih.length > 0 && !menunggu && !galatUbah && (
        <div className="sticky bottom-[var(--bar-bawah)] z-10 border-t border-slate-300 bg-white lg:pb-[env(safe-area-inset-bottom)]">
          <div className="mx-auto max-w-[90rem] px-4 py-3">
            <details>
              <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold text-slate-900">
                {dipilih.length} barang dipilih{penuh && ` (batas ${MAKS_BARANG})`}. Lihat daftar
              </summary>
              <ul className="max-h-[40dvh] divide-y divide-slate-200 overflow-y-auto">
                {dipilih.map((b) => (
                  <li key={b.barang_id} className="flex items-center justify-between gap-3 py-1 text-sm">
                    <span className="min-w-0 break-words">{b.nama}</span>
                    <span className="flex shrink-0 items-center gap-2">
                      {angka(b.jumlah)} {b.satuan}
                      <button type="button" aria-label={`Hapus ${b.nama} dari pilihan`} onClick={() => isi(b.barang_id, null)} className="ui-btn ui-btn-link min-h-11">Hapus</button>
                    </span>
                  </li>
                ))}
              </ul>
            </details>
            <button type="button" onClick={() => setAjukan(true)} className="ui-btn ui-btn-utama mt-2 min-h-11 w-full sm:w-auto">{ubah ? "Simpan perubahan" : "Ajukan"}</button>
          </div>
        </div>
      )}
      {ajukan && (
        <DialogAjukan
          items={dipilih}
          ubah={lama ?? undefined}
          onTutup={() => setAjukan(false)}
          onSukses={() => {
            // Hapus langsung: halaman segera pindah ke cetak, efek simpan bisa tidak sempat jalan.
            if (!ubah) try { sessionStorage.removeItem(SIMPAN); } catch {}
            setAjukan(false);
            setCatatan([]);
            setPilih({});
          }}
          onBerubah={() => setVersi((v) => v + 1)}
        />
      )}
    </>
  );
}
