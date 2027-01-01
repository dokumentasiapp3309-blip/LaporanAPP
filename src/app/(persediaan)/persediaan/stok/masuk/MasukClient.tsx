"use client";

import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent, type KeyboardEvent } from "react";
import PilihCari from "@/components/PilihCari";
import { JudulHalaman, KeadaanGagal } from "@/components/ui";
import { konfirmasi, TombolProses, toast } from "@/components/umpan-balik";
import { MemuatPanel } from "../../Memuat";
import { ambil, angka, hariIni, idBaru, INPUT, json, tanggal, type GalatApi } from "@/lib/persediaan/klien";
import FormBarang, { type IsiBarang } from "../FormBarang";

interface Barang { barang_id: string; nama: string; satuan: string; aktif?: boolean }
interface Baris { id: string; barang_id: string; jumlah: string; harga: string }


const barisBaru = (): Baris => ({ id: idBaru(), barang_id: "", jumlah: "", harga: "" });
const terisi = (x: Baris) => !!(x.barang_id || x.jumlah || x.harga);
const lengkap = (x: Baris) => !!x.barang_id && Number(x.jumlah) > 0 && x.harga !== "";

/** Draf nota di perangkat ini. id baris (= stok_id) ikut disimpan agar nota tidak tercatat dua kali. */
const DRAF = "persediaan:nota-draf";
type Draf = { tanggal: string; keterangan: string; baris: Baris[] };
function bacaDraf(): Draf | null {
  try {
    const d = JSON.parse(localStorage.getItem(DRAF) ?? "null");
    const sah = typeof d?.tanggal === "string" && typeof d.keterangan === "string" && Array.isArray(d.baris) && d.baris.length > 0 &&
      d.baris.every((x: Baris) => [x?.id, x?.barang_id, x?.jumlah, x?.harga].every((v) => typeof v === "string"));
    return sah ? d : null;
  } catch {
    return null;
  }
}

const ribuan = (s: string) => (s === "" ? "" : angka(Number(s)));
/** Ambil angkanya saja, lalu kembalikan kursor ke posisi semula setelah titik ribuan disisipkan. */
function digit(e: ChangeEvent<HTMLInputElement>, maks: number) {
  const el = e.target;
  const kiri = el.value.slice(0, el.selectionStart ?? el.value.length).replace(/\D/g, "").length;
  requestAnimationFrame(() => {
    let pos = 0;
    for (let n = 0; pos < el.value.length && n < kiri; pos++) if (/\d/.test(el.value[pos])) n++;
    el.setSelectionRange(pos, pos);
  });
  return el.value.replace(/\D/g, "").slice(0, maks);
}

type Harga = { harga: number; tanggal: string } | null;

export default function MasukClient() {
  const [barang, setBarang] = useState<Barang[] | null>(null);
  const [gagal, setGagal] = useState("");
  const [draf] = useState(bacaDraf); // form baru tampil setelah barang termuat, jadi aman saat hidrasi
  const [tanggalMasuk, setTanggalMasuk] = useState(() => draf?.tanggal ?? hariIni());
  const [keterangan, setKeterangan] = useState(draf?.keterangan ?? "");
  const [baris, setBaris] = useState<Baris[]>(() => draf?.baris ?? [barisBaru()]);
  const [terakhir, setTerakhir] = useState<Record<string, Harga>>({});
  const diminta = useRef(new Set<string>());
  const [galat, setGalat] = useState("");
  const [sibuk, setSibuk] = useState(false);
  const [tambah, setTambah] = useState(false);

  const muat = useCallback(async () => {
    setGagal("");
    try {
      setBarang((await ambil<{ barang: Barang[] }>("/api/persediaan/stok")).barang.filter((b) => b.aktif !== false));
    } catch (e) {
      setGagal((e as Error).message);
    }
  }, []);
  useEffect(() => { void muat(); }, [muat]);

  const isi = baris.filter(terisi);
  const total = isi.reduce((n, x) => n + Number(x.jumlah) * Number(x.harga), 0);
  const ada = isi.length > 0;

  useEffect(() => {
    try {
      if (baris.some(terisi) || keterangan) localStorage.setItem(DRAF, JSON.stringify({ tanggal: tanggalMasuk, keterangan, baris }));
      else localStorage.removeItem(DRAF);
    } catch {}
  }, [tanggalMasuk, keterangan, baris]);

  // Harga terakhir tiap barang yang dipilih, hanya sebagai saran.
  const dipilih = baris.map((x) => x.barang_id).filter(Boolean).join();
  useEffect(() => {
    for (const id of dipilih.split(",").filter(Boolean)) {
      if (diminta.current.has(id)) continue;
      diminta.current.add(id);
      ambil<{ lapisan: NonNullable<Harga>[] }>(`/api/persediaan/stok?barang_id=${id}`)
        .then(({ lapisan }) => setTerakhir((t) => ({ ...t, [id]: lapisan[lapisan.length - 1] ?? null })))
        .catch(() => diminta.current.delete(id)); // saran tidak penting: diamkan
    }
  }, [dipilih]);

  function kosongkan() {
    setBaris([barisBaru()]);
    setKeterangan("");
    setGalat("");
  }

  // Peringatan sebelum isian hilang: tutup/muat ulang, atau mengetuk tautan menu.
  useEffect(() => {
    if (!ada) return;
    const tutup = (e: BeforeUnloadEvent) => e.preventDefault();
    const klik = (e: MouseEvent) => {
      if ((e.target as Element).closest?.("a[href]") && !window.confirm("Nota belum disimpan ke stok. Draf tetap ada di perangkat ini. Tinggalkan halaman?")) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener("beforeunload", tutup);
    document.addEventListener("click", klik, true);
    return () => {
      window.removeEventListener("beforeunload", tutup);
      document.removeEventListener("click", klik, true);
    };
  }, [ada]);

  function ubah(id: string, nilai: Partial<Baris>) {
    setGalat("");
    setBaris((lama) => {
      const baru = lama.map((x) => (x.id === id ? { ...x, ...nilai } : x));
      // Selalu ada satu baris kosong di bawah.
      return terisi(baru[baru.length - 1]) && baru.length < 100 ? [...baru, barisBaru()] : baru;
    });
  }

  // Dari tombol "Tambah stok" (?barang_id=). Draf yang sudah ada tidak ditimpa.
  useEffect(() => {
    if (!barang) return;
    const url = new URL(window.location.href);
    const id = url.searchParams.get("barang_id");
    if (!id) return;
    // Dibuang dari alamat, agar muat ulang tidak menambahkannya lagi.
    url.searchParams.delete("barang_id");
    window.history.replaceState(null, "", url);
    if (!barang.some((b) => b.barang_id === id)) return void toast("Barang tidak ditemukan atau sudah nonaktif.", { gagal: true });
    const tujuan = baris.find((x) => x.barang_id === id) ?? baris.find((x) => !terisi(x));
    if (!tujuan) return void toast("Nota sudah penuh. Simpan dulu nota ini.", { gagal: true });
    if (!tujuan.barang_id) ubah(tujuan.id, { barang_id: id });
    if (baris.some((x) => x !== tujuan && terisi(x))) toast("Draf nota sebelumnya masih ada, isinya tetap dipertahankan.");
    setTimeout(() => document.getElementById(`jumlah-${tujuan.id}`)?.focus(), 50);
    // Hanya saat daftar barang selesai dimuat.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [barang]);

  /** Barang baru langsung dipilih di baris kosong pertama. */
  function sesudahTambah(b: IsiBarang) {
    setTambah(false);
    setBarang((l) => [...(l ?? []).filter((x) => x.barang_id !== b.barang_id), b].sort((x, y) => x.nama.localeCompare(y.nama, "id")));
    const kosong = baris.find((x) => !x.barang_id);
    if (!kosong) return;
    ubah(kosong.id, { barang_id: b.barang_id });
    setTimeout(() => document.getElementById(`jumlah-${kosong.id}`)?.focus(), 50);
  }

  /** Enter pindah ke isian berikutnya, bukan mengirim form. */
  function enter(e: KeyboardEvent<HTMLFormElement>) {
    const el = e.target as HTMLElement;
    if (e.key !== "Enter" || e.defaultPrevented || el.tagName !== "INPUT") return;
    e.preventDefault();
    const semua = Array.from(e.currentTarget.querySelectorAll<HTMLInputElement>("input"));
    semua[semua.indexOf(el as HTMLInputElement) + 1]?.focus();
  }

  async function simpan(e: FormEvent) {
    e.preventDefault();
    if (sibuk) return;
    const kurang = baris.findIndex((x) => terisi(x) && !lengkap(x));
    if (!ada || kurang >= 0) return setGalat(ada ? `Baris ${kurang + 1} belum lengkap. Isi barang, jumlah, dan harga.` : "Isi minimal satu barang.");
    setSibuk(true);
    setGalat("");
    try {
      await ambil("/api/persediaan/stok/nota", json("POST", { tanggal: tanggalMasuk, keterangan, items: isi.map((x) => ({ stok_id: x.id, barang_id: x.barang_id, jumlah: Number(x.jumlah), harga: Number(x.harga) })) }));
      toast(`${isi.length} barang masuk stok.`);
      kosongkan();
      diminta.current.clear();
      setTerakhir({});
    } catch (err) {
      const g = err as GalatApi;
      // Aman disimpan ulang: stok_id yang sama ditolak server bila sudah tercatat.
      setGalat(g.putus ? "Koneksi bermasalah. Isian masih ada, tekan Simpan lagi." : g.message);
    }
    setSibuk(false);
  }

  const opsi = (barang ?? []).map((b) => ({ value: b.barang_id, label: `${b.nama} (${b.satuan})` }));

  return (
    <main className="mx-auto max-w-[90rem] space-y-4 p-4">
      <JudulHalaman judul="Stok masuk" keterangan="Satu nota, banyak barang. Semua tersimpan sekaligus." kembali={{ href: "/persediaan/stok", label: "Stok" }} />
      {/* Halaman selebar yang lain, form dibatasi agar tetap nyaman dibaca. */}
      <div className="max-w-6xl space-y-4">
      {gagal && <KeadaanGagal pesan={gagal} onCobaLagi={muat} />}
      {!barang && !gagal && <MemuatPanel nama="barang" />}
      {barang && (
        <form onSubmit={simpan} onKeyDown={enter} className="space-y-4">
          <div className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-[1fr_2fr]">
            <label className="text-sm text-slate-700">Tanggal masuk
              <input type="date" required max={hariIni()} value={tanggalMasuk} disabled={sibuk} onChange={(e) => setTanggalMasuk(e.target.value)} className={`mt-1 ${INPUT}`} />
            </label>
            <label className="text-sm text-slate-700">Nomor nota atau keterangan (boleh kosong)
              <input type="text" maxLength={200} value={keterangan} disabled={sibuk} onChange={(e) => setKeterangan(e.target.value)} className={`mt-1 ${INPUT}`} />
            </label>
          </div>
          <div aria-hidden="true" className="hidden gap-3 px-4 text-xs font-semibold text-slate-700 lg:grid lg:grid-cols-[minmax(0,1fr)_7rem_11rem_10rem_6rem]">
            <span>Barang</span>
            <span className="text-right">Jumlah</span>
            <span className="text-right">Harga satuan (Rp)</span>
            <span className="text-right">Subtotal</span>
          </div>
          <ol className="space-y-3 lg:!mt-2 lg:space-y-2">
            {baris.map((x, n) => (
              <li key={x.id} className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-[3fr_1fr_1.5fr] lg:items-center lg:py-2 lg:grid-cols-[minmax(0,1fr)_7rem_11rem_10rem_6rem]">
                <div className="col-span-2 text-sm text-slate-700 sm:col-span-1">
                  <label htmlFor={`barang-${x.id}`} className="lg:sr-only">Barang {n + 1}</label>
                  <PilihCari id={`barang-${x.id}`} value={x.barang_id} opsi={opsi} disabled={sibuk} className={`mt-1 ${INPUT}`}
                    onChange={(v) => { ubah(x.id, { barang_id: v }); setTimeout(() => document.getElementById(`jumlah-${x.id}`)?.focus()); }} />
                </div>
                <label className="text-sm text-slate-700"><span className="lg:sr-only">Jumlah</span>
                  <input id={`jumlah-${x.id}`} inputMode="numeric" value={ribuan(x.jumlah)} disabled={sibuk} onChange={(e) => ubah(x.id, { jumlah: digit(e, 7) })} className={`mt-1 ${INPUT} text-right`} />
                </label>
                <label className="text-sm text-slate-700"><span className="lg:sr-only">Harga satuan (Rp)</span>
                  <input inputMode="numeric" value={ribuan(x.harga)} disabled={sibuk} onChange={(e) => ubah(x.id, { harga: digit(e, 10) })} className={`mt-1 ${INPUT} text-right`} />
                </label>
                {terakhir[x.barang_id] && String(terakhir[x.barang_id]!.harga) !== x.harga && (
                  <button type="button" disabled={sibuk} onClick={() => ubah(x.id, { harga: String(terakhir[x.barang_id]!.harga) })} className="ui-btn ui-btn-link col-span-2 min-h-11 justify-self-start text-left sm:col-span-3 lg:order-1 lg:col-span-3 lg:col-start-3">
                    Pakai harga terakhir Rp{angka(terakhir[x.barang_id]!.harga)} ({tanggal(terakhir[x.barang_id]!.tanggal)})
                  </button>
                )}
                {terisi(x) && (
                  <div className="col-span-2 flex items-center justify-between gap-3 text-sm sm:col-span-3 lg:contents">
                    <span className="text-slate-600 lg:text-right lg:text-sm lg:tabular-nums"><span className="lg:sr-only">Subtotal </span>Rp{angka(Number(x.jumlah) * Number(x.harga))}</span>
                    <button type="button" disabled={sibuk} aria-label={`Hapus baris ${n + 1}`} onClick={() => setBaris((l) => l.filter((y) => y.id !== x.id))} className="ui-btn ui-btn-link min-h-11">Hapus baris</button>
                  </div>
                )}
              </li>
            ))}
          </ol>
          <button type="button" disabled={sibuk} onClick={() => setTambah(true)} className="ui-btn ui-btn-sekunder min-h-11">+ Barang baru</button>
          {(ada || keterangan) && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
              <p>Draf tersimpan di perangkat ini. Stok belum berubah sebelum Simpan nota.</p>
              <button type="button" disabled={sibuk} onClick={async () => { if (await konfirmasi({ judul: "Kosongkan isian nota?", pesan: "Draf di perangkat ini ikut dihapus.", labelYa: "Kosongkan", labelBatal: "Tidak", bahaya: true })) kosongkan(); }} className="ui-btn ui-btn-link min-h-11">Kosongkan isian</button>
            </div>
          )}
          {galat && <p role="alert" className="text-sm text-red-700">{galat}</p>}
          <div className="sticky bottom-[var(--bar-bawah)] z-10 -mx-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-white px-4 py-3">
            <span className="text-sm text-slate-700">{isi.length} barang, total <b className="text-slate-900">Rp{angka(total)}</b></span>
            <TombolProses type="submit" sibuk={sibuk} teksSibuk="Menyimpan…" disabled={!ada}>Simpan nota</TombolProses>
          </div>
        </form>
      )}
      {tambah && <FormBarang onTutup={() => setTambah(false)} onSimpan={sesudahTambah} />}
      </div>
    </main>
  );
}
