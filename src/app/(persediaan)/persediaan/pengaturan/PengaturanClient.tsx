"use client";

import { useEffect, useState, useRef } from "react";
import { useLapis } from "@/components/tombolKembali";
import { useRouter } from "next/navigation";
import PilihCari from "@/components/PilihCari";
import { Dialog, JudulHalaman, KeadaanGagal, KeadaanKosong, Segmen, TabHalaman } from "@/components/ui";
import { konfirmasi, toast, TombolProses } from "@/components/umpan-balik";
import { MemuatPanel } from "../Memuat";
import { ambil, INPUT, json, type GalatApi } from "@/lib/persediaan/klien";
import type { Identitas } from "@/lib/persediaan/ttd";

interface Orang { user_id: string; nama: string; nip: string }
interface Tim { tim_id: string; nama: string; ketua: string[] }
interface Barang { barang_id: string; nama: string; satuan: string; kode: string | null }
interface Data {
  isAdmin: boolean;
  tim: Tim[];
  ketuaOpsi: Orang[];
  asn: Orang[];
  ttd: { pengelola_ttd_id: string | null; kasubbag_id: string | null; kepala_id: string | null };
  pengelola: string[];
  barang: Barang[];
  kantor: Identitas;
}
/** true = tersimpan. */
type Kirim = (kunci: string, body: object, pesan: string) => Promise<boolean>;
type SaringKode = "SEMUA" | "BELUM";
type SimpanKode = (items: { barang_id: string; kode: string }[]) => Promise<string[]>;

const KARTU = "rounded-xl border border-slate-200 bg-white p-4";

const muatData = () => ambil<Data>("/api/persediaan/pengaturan");

const tanyaTinggalkan = () =>
  konfirmasi({ judul: "Tinggalkan halaman?", pesan: "Ada isian yang belum disimpan dan akan hilang.", labelYa: "Tinggalkan", bahaya: true });

/** Peringatan selama ada elemen [data-belum-simpan]: tombol Kembali, tutup/muat ulang halaman, atau mengetuk tautan. */
function useJagaIsian() {
  const router = useRouter();
  const [adaIsian, setAdaIsian] = useState(false);
  const bertanya = useRef(false);
  // Tombol Kembali: selama ada isian, satu entri riwayat menahannya.
  const tutupLapis = useLapis(adaIsian, () => {
    if (bertanya.current) return;
    bertanya.current = true;
    void tanyaTinggalkan().then((ya) => {
      bertanya.current = false;
      if (ya) tutupLapis(() => window.history.back());
    });
  });
  useEffect(() => {
    const kotor = () => !!document.querySelector("[data-belum-simpan]");
    const pantau = new MutationObserver(() => setAdaIsian(kotor()));
    pantau.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["data-belum-simpan"] });
    const tutup = (e: BeforeUnloadEvent) => {
      if (!kotor()) return;
      e.preventDefault();
      e.returnValue = "";
    };
    const klik = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element).closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || a.target === "_blank" || a.hasAttribute("download") || !kotor()) return;
      const url = new URL(a.href);
      if (url.origin !== location.origin || url.pathname === location.pathname) return;
      // Ditangkap di window, sebelum <Link> sempat memindahkan halaman.
      e.preventDefault();
      e.stopPropagation();
      void tanyaTinggalkan().then((ya) => {
        if (!ya) return;
        // Buang dulu entri penahan tombol Kembali.
        tutupLapis(() => {
        // Halaman di luar Persediaan dimuat penuh, sama seperti tautan aslinya.
        if (url.pathname.startsWith("/persediaan")) router.push(url.pathname + url.search);
        else {
          window.removeEventListener("beforeunload", tutup);
          location.assign(url.href);
        }
        });
      });
    };
    window.addEventListener("beforeunload", tutup);
    window.addEventListener("click", klik, true);
    return () => {
      pantau.disconnect();
      window.removeEventListener("beforeunload", tutup);
      window.removeEventListener("click", klik, true);
    };
  }, [router, tutupLapis]);
}

export default function PengaturanClient() {
  const [data, setData] = useState<Data | null>(null);
  const [galat, setGalat] = useState("");
  const [tab, setTab] = useState("tim");
  const [sibuk, setSibuk] = useState("");
  const [saringKode, setSaringKode] = useState<SaringKode>("SEMUA");

  useJagaIsian();

  useEffect(() => {
    muatData().then(setData, (e: Error) => setGalat(e.message));
  }, []);

  async function muat() {
    try {
      setData(await muatData());
      setGalat("");
    } catch (e) {
      setGalat((e as Error).message);
    }
  }

  const kirim: Kirim = async (kunci, body, pesan) => {
    setSibuk(kunci);
    let ok = false;
    let usang = false;
    try {
      await ambil("/api/persediaan/pengaturan", json("PUT", body));
      ok = true;
      toast(pesan);
    } catch (e) {
      const g = e as GalatApi;
      usang = g.status === 404 || g.status === 409; // data di layar sudah usang
      toast(g.message, { gagal: true });
    }
    if (ok || usang) await muat();
    setSibuk("");
    return ok;
  };

  /** Satu permintaan untuk semua kode. Mengembalikan barang_id yang tersimpan. */
  const simpanKode: SimpanKode = async (items) => {
    setSibuk("kode");
    let tersimpan: string[] = [];
    try {
      const j = await ambil<{ tersimpan: string[]; gagal: string[] }>("/api/persediaan/pengaturan", json("PUT", { aksi: "KODE_BANYAK", items }));
      tersimpan = j.tersimpan;
      if (j.gagal.length)
        toast(`${tersimpan.length} kode tersimpan, ${j.gagal.length} gagal. Barang mungkin sudah nonaktif.`, { gagal: true });
      else toast(`${tersimpan.length} kode barang tersimpan.`);
    } catch (e) {
      toast((e as Error).message, { gagal: true });
    }
    await muat();
    setSibuk("");
    return tersimpan;
  };

  // Yang belum lengkap, tampil di atas tab.
  const ttdKurang = data ? Object.values(data.ttd).filter((id) => !id || !data.asn.some((o) => o.user_id === id)).length : 0;
  const timKosong = data?.tim.filter((t) => !t.ketua.length) ?? [];
  const timKurang = data && !data.tim.length ? 1 : timKosong.length;
  const tanpaKode = data?.barang.filter((b) => !b.kode).length ?? 0;
  const kurang: { tab: string; teks: string }[] = [];
  if (ttdKurang) kurang.push({ tab: "ttd", teks: `${ttdKurang} penanda tangan belum dipilih atau tidak aktif` });
  if (timKurang) kurang.push({ tab: "tim", teks: timKosong.length ? `Tim tanpa Ketua: ${timKosong.map((t) => t.nama).join(", ")}` : "Belum ada tim" });
  if (tanpaKode) kurang.push({ tab: "kode", teks: `${tanpaKode} barang belum punya kode` });

  return (
    <main className="mx-auto max-w-[90rem] space-y-4 p-4">
      <JudulHalaman judul="Pengaturan" />
      {/* Halaman selebar yang lain, isian tetap sempit. */}
      <div className="max-w-3xl space-y-4">
      {galat && <KeadaanGagal pesan={galat} onCobaLagi={() => void muat()} />}
      {!data ? (
        !galat && <MemuatPanel nama="pengaturan" baris={5} />
      ) : (
        <>
          {kurang.length > 0 && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 p-2 text-sm text-amber-900">
              <h2 className="px-2 pt-1 font-semibold">Belum lengkap</h2>
              <ul>
                {kurang.map((k) => (
                  <li key={k.tab}>
                    <button
                      type="button"
                      onClick={() => {
                        setTab(k.tab);
                        if (k.tab === "kode") setSaringKode("BELUM");
                      }}
                      className="flex min-h-11 w-full items-center justify-between gap-3 rounded-lg px-2 text-left hover:bg-amber-100"
                    >
                      <span className="min-w-0 break-words">{k.teks}</span>
                      <span aria-hidden="true">→</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <TabHalaman
            aktif={tab}
            onPilih={setTab}
            tab={[
              { id: "tim", nama: "Tim", kurang: timKurang },
              { id: "ttd", nama: "Penanda tangan", kurang: ttdKurang },
              { id: "kode", nama: "Kode barang", kurang: tanpaKode },
              { id: "kantor", nama: "Identitas kantor" },
              ...(data.isAdmin ? [{ id: "pengelola", nama: "Pengelola" }] : []),
            ]}
          />
          {/* Disembunyikan, bukan dibongkar, agar isian belum disimpan tidak hilang saat pindah tab. */}
          <div hidden={tab !== "tim"}><TabTim data={data} sibuk={sibuk} kirim={kirim} /></div>
          <div hidden={tab !== "ttd"}><TabTtd data={data} sibuk={sibuk} kirim={kirim} /></div>
          <div hidden={tab !== "kode"}><TabKode barang={data.barang} sibuk={sibuk} simpanKode={simpanKode} saring={saringKode} onSaring={setSaringKode} /></div>
          <div hidden={tab !== "kantor"}><TabKantor data={data} sibuk={sibuk} kirim={kirim} /></div>
          {data.isAdmin && <div hidden={tab !== "pengelola"}><TabPengelola data={data} sibuk={sibuk} kirim={kirim} /></div>}
        </>
      )}
      </div>
    </main>
  );
}

interface PropsTab { data: Data; sibuk: string; kirim: Kirim }

/** Daftar centang yang bisa dicari. `terkunci` = id -> alasan tidak bisa dipilih. */
function PilihBanyak({ opsi, pilih, onUbah, terkunci = {} }: { opsi: Orang[]; pilih: string[]; onUbah: (ids: string[]) => void; terkunci?: Record<string, string> }) {
  const [cari, setCari] = useState("");
  const kata = cari.trim().toLowerCase();
  const tampil = opsi.filter((o) => `${o.nama} ${o.nip}`.toLowerCase().includes(kata));
  return (
    <div className="space-y-2">
      <input type="search" value={cari} onChange={(e) => setCari(e.target.value)} placeholder="Cari nama atau NIP" aria-label="Cari nama atau NIP" className={INPUT} />
      <ul className="max-h-60 overflow-y-auto rounded-lg border border-slate-200">
        {tampil.map((o) => (
          <li key={o.user_id}>
            <label className="flex min-h-11 items-center gap-3 px-3 py-1 text-sm">
              <input
                type="checkbox"
                className="h-5 w-5 shrink-0"
                checked={pilih.includes(o.user_id)}
                disabled={!!terkunci[o.user_id]}
                onChange={(e) => onUbah(e.target.checked ? [...pilih, o.user_id] : pilih.filter((id) => id !== o.user_id))}
              />
              <span className="min-w-0 break-words">
                {o.nama}
                <span className="block text-xs text-slate-500">{terkunci[o.user_id] ?? o.nip}</span>
              </span>
            </label>
          </li>
        ))}
        {!tampil.length && <li className="p-3 text-sm text-slate-500">Tidak ditemukan.</li>}
      </ul>
      <p className="text-xs text-slate-500">{pilih.length} dipilih</p>
    </div>
  );
}

function TabTim({ data, sibuk, kirim }: PropsTab) {
  const [form, setForm] = useState<{ tim_id: string | null; nama: string; ketua: string[] } | null>(null);
  const nama = new Map(data.ketuaOpsi.map((o) => [o.user_id, o.nama]));
  const terkunci: Record<string, string> = {};
  for (const t of data.tim) if (t.tim_id !== form?.tim_id) for (const id of t.ketua) terkunci[id] = `Sudah di tim ${t.nama}`;

  async function simpan() {
    if (form && (await kirim("tim", { aksi: "TIM_SIMPAN", ...form }, "Tim tersimpan."))) setForm(null);
  }
  async function hapus(t: Tim) {
    const ya = await konfirmasi({ judul: `Hapus tim ${t.nama}?`, pesan: "Ketua timnya dilepas. Pengajuan yang sudah ada tidak berubah.", labelYa: "Hapus", bahaya: true });
    if (ya) await kirim("hapus", { aksi: "TIM_HAPUS", tim_id: t.tim_id }, "Tim dihapus.");
  }

  return (
    <section className="space-y-3">
      <button type="button" className="ui-btn ui-btn-utama min-h-11" onClick={() => setForm({ tim_id: null, nama: "", ketua: [] })}>Tambah tim</button>
      {!data.tim.length && <KeadaanKosong>Belum ada tim. Tambahkan tim agar pemohon bisa memilih Ketua Tim.</KeadaanKosong>}
      {data.tim.map((t) => (
        <div key={t.tim_id} className={`${KARTU} flex flex-wrap items-center justify-between gap-3`}>
          <div className="min-w-0 flex-1">
            <h2 className="break-words text-base font-semibold text-slate-900">{t.nama}</h2>
            <p className={`text-xs ${t.ketua.length ? "text-slate-500" : "text-amber-700"}`}>{t.ketua.map((id) => nama.get(id)).join(", ") || "Belum ada Ketua Tim"}</p>
          </div>
          <div className="flex gap-2">
            <button type="button" className="ui-btn ui-btn-sekunder min-h-11" onClick={() => setForm({ ...t })}>Ubah</button>
            <button type="button" className="ui-btn ui-btn-bahaya min-h-11" disabled={!!sibuk} onClick={() => void hapus(t)}>Hapus</button>
          </div>
        </div>
      ))}
      {form && (
        <Dialog
          judul={form.tim_id ? "Ubah tim" : "Tambah tim"}
          onTutup={() => { if (!sibuk) setForm(null); }}
          aksi={
            <>
              <button type="button" className="ui-btn ui-btn-sekunder min-h-11" disabled={!!sibuk} onClick={() => setForm(null)}>Batal</button>
              <TombolProses className="ui-btn ui-btn-utama min-h-11" sibuk={sibuk === "tim"} teksSibuk="Menyimpan…" disabled={!form.nama.trim()} onClick={() => void simpan()}>Simpan</TombolProses>
            </>
          }
        >
          <div className="space-y-3">
            <label className="block text-sm font-medium">
              Nama tim
              <input value={form.nama} maxLength={100} onChange={(e) => setForm({ ...form, nama: e.target.value })} className={`${INPUT} mt-1`} />
            </label>
            <p className="text-sm font-medium">Ketua Tim</p>
            <PilihBanyak opsi={data.ketuaOpsi} pilih={form.ketua} terkunci={terkunci} onUbah={(ketua) => setForm({ ...form, ketua })} />
          </div>
        </Dialog>
      )}
    </section>
  );
}

function TabTtd({ data, sibuk, kirim }: PropsTab) {
  const [draf, setDraf] = useState<Data["ttd"] | null>(null);
  const nilai = draf ?? data.ttd;
  const opsi = data.asn.map((o) => ({ value: o.user_id, label: o.nip ? `${o.nama} (${o.nip})` : o.nama }));

  const berubah = !!draf && (Object.keys(draf) as (keyof Data["ttd"])[]).some((k) => draf[k] !== data.ttd[k]);

  async function simpan() {
    if (await kirim("ttd", { aksi: "TTD", ...nilai }, "Penanda tangan tersimpan.")) setDraf(null);
  }

  return (
    <section className={`${KARTU} space-y-4`} data-belum-simpan={berubah || undefined}>
      {([["pengelola_ttd_id", "Pengelola Barang"], ["kasubbag_id", "Ka. Subbag Umum"], ["kepala_id", "Kepala BPS (untuk BA opname)"]] as const).map(([k, judul]) => (
        <div key={k} className="space-y-1">
          <label htmlFor={k} className="text-sm font-medium">{judul}</label>
          <PilihCari id={k} value={nilai[k] ?? ""} opsi={opsi} kosong="(Belum dipilih)" className={INPUT} onChange={(v) => setDraf({ ...nilai, [k]: v || null })} />
          {nilai[k] && !opsi.some((o) => o.value === nilai[k]) && <p className="text-xs text-red-700">Orang yang tersimpan sudah tidak aktif. Pilih ulang.</p>}
        </div>
      ))}
      <TombolProses className="ui-btn ui-btn-utama min-h-11" sibuk={sibuk === "ttd"} teksSibuk="Menyimpan…" disabled={!berubah} onClick={() => void simpan()}>Simpan</TombolProses>
    </section>
  );
}

const ISIAN_KANTOR: [keyof Identitas, string, number, boolean][] = [
  ["nama_kabupaten", "Nama kabupaten/kota (contoh: Kabupaten Boyolali)", 60, true],
  ["alamat", "Alamat dan telepon", 150, false],
  ["web", "Alamat web", 80, false],
  ["email", "E-mail", 80, false],
  ["kota_ttd", "Kota tanda tangan", 40, true],
  ["kode_kantor", "Kode kantor (dipakai di nomor pengajuan baru)", 10, true],
];

function TabKantor({ data, sibuk, kirim }: PropsTab) {
  const [draf, setDraf] = useState<Identitas | null>(null);
  const nilai = draf ?? data.kantor;
  const berubah = !!draf && ISIAN_KANTOR.some(([k]) => draf[k] !== data.kantor[k]);
  const kosong = ISIAN_KANTOR.some(([k, , , wajib]) => wajib && !nilai[k].trim());

  async function simpan() {
    if (await kirim("kantor", { aksi: "KANTOR", ...nilai }, "Identitas kantor tersimpan.")) setDraf(null);
  }

  return (
    <section className={`${KARTU} space-y-3`} data-belum-simpan={berubah || undefined}>
      <p className="text-sm text-slate-600">Tercetak di formulir permintaan, laporan, dan BA opname, termasuk saat mencetak ulang yang lama.</p>
      {ISIAN_KANTOR.map(([k, label, maks, wajib]) => (
        <label key={k} className="block text-sm font-medium">
          {label}
          <input value={nilai[k]} maxLength={maks} required={wajib} disabled={sibuk === "kantor"} onChange={(e) => setDraf({ ...nilai, [k]: e.target.value })} className={`${INPUT} mt-1`} />
        </label>
      ))}
      <TombolProses className="ui-btn ui-btn-utama min-h-11" sibuk={sibuk === "kantor"} teksSibuk="Menyimpan…" disabled={!berubah || kosong} onClick={() => void simpan()}>Simpan</TombolProses>
    </section>
  );
}

function TabKode({ barang, sibuk, simpanKode, saring, onSaring }: { barang: Barang[]; sibuk: string; simpanKode: SimpanKode; saring: SaringKode; onSaring: (s: SaringKode) => void }) {
  const [cari, setCari] = useState("");
  const [draf, setDraf] = useState<Record<string, string>>({});
  // Saringan memakai kode tersimpan, agar baris tidak hilang saat sedang diketik.
  const tampil = barang.filter((b) => (saring === "SEMUA" || !b.kode) && b.nama.toLowerCase().includes(cari.trim().toLowerCase()));

  // Semua yang berubah, termasuk yang sedang tersembunyi oleh saringan atau pencarian.
  const berubah = barang
    .filter((b) => b.barang_id in draf && draf[b.barang_id].trim() !== (b.kode ?? ""))
    .map((b) => ({ barang_id: b.barang_id, kode: draf[b.barang_id] }));

  async function simpan() {
    const ok = new Set(await simpanKode(berubah));
    const terkirim = new Map(berubah.map((x) => [x.barang_id, x.kode]));
    // Ketikan yang berubah sesudah dikirim tetap dipertahankan.
    setDraf((d) => Object.fromEntries(Object.entries(d).filter(([k, v]) => !ok.has(k) || v !== terkirim.get(k))));
  }

  return (
    <section className="space-y-3" data-belum-simpan={berubah.length > 0 || undefined}>
      <div className="flex flex-wrap items-center gap-2">
        <Segmen<SaringKode> label="Saring kode barang" aktif={saring} onPilih={onSaring} pilihan={[{ id: "SEMUA", nama: "Semua" }, { id: "BELUM", nama: "Belum ada kode" }]} />
        <div className="min-w-48 flex-1">
          <input type="search" value={cari} onChange={(e) => setCari(e.target.value)} placeholder="Cari nama barang" aria-label="Cari nama barang" className={INPUT} />
        </div>
      </div>
      {!tampil.length ? (
        <KeadaanKosong>{saring === "BELUM" && !cari.trim() ? "Semua barang sudah punya kode." : "Tidak ada barang."}</KeadaanKosong>
      ) : (
        <ul className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
          {tampil.map((b) => {
            const nilai = draf[b.barang_id] ?? b.kode ?? "";
            return (
              <li key={b.barang_id} className="flex flex-wrap items-center gap-2 p-3">
                <p className="min-w-0 basis-full break-words text-sm sm:flex-1 sm:basis-0">
                  {b.nama} <span className="text-xs text-slate-500">({b.satuan})</span>
                </p>
                <input
                  data-kode
                  value={nilai}
                  maxLength={50}
                  enterKeyHint="next"
                  aria-label={`Kode barang ${b.nama}, ${b.satuan}`}
                  placeholder="Kode"
                  onChange={(e) => setDraf({ ...draf, [b.barang_id]: e.target.value })}
                  onKeyDown={(e) => {
                    if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
                    e.preventDefault();
                    const berikut = e.currentTarget.closest("li")?.nextElementSibling?.querySelector<HTMLInputElement>("input[data-kode]");
                    if (berikut) {
                      berikut.focus();
                      berikut.select();
                    } else e.currentTarget.blur();
                  }}
                  className={`${INPUT} min-w-0 flex-1 sm:w-48 sm:flex-none`}
                />
              </li>
            );
          })}
        </ul>
      )}
      <div className="sticky bottom-[var(--bar-bawah)] z-10 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-white px-4 py-3">
        <p role="status" className="text-sm text-slate-600">{berubah.length ? `${berubah.length} kode belum disimpan` : "Tidak ada perubahan"}</p>
        <TombolProses className="ui-btn ui-btn-utama min-h-11" sibuk={sibuk === "kode"} teksSibuk="Menyimpan…" disabled={!!sibuk || !berubah.length} onClick={() => void simpan()}>Simpan semua</TombolProses>
      </div>
    </section>
  );
}

function TabPengelola({ data, sibuk, kirim }: PropsTab) {
  const [draf, setDraf] = useState<string[] | null>(null);
  const pilih = draf ?? data.pengelola;

  const berubah = !!draf && (draf.length !== data.pengelola.length || draf.some((id) => !data.pengelola.includes(id)));

  async function simpan() {
    if (await kirim("pengelola", { aksi: "PENGELOLA", user_id: pilih }, "Pengelola tersimpan.")) setDraf(null);
  }

  return (
    <section className={`${KARTU} space-y-3`} data-belum-simpan={berubah || undefined}>
      <p className="text-sm text-slate-600">Admin otomatis berhak mengelola, tidak perlu dicentang.</p>
      <PilihBanyak opsi={data.asn} pilih={pilih} onUbah={setDraf} />
      <TombolProses className="ui-btn ui-btn-utama min-h-11" sibuk={sibuk === "pengelola"} teksSibuk="Menyimpan…" disabled={!berubah} onClick={() => void simpan()}>Simpan</TombolProses>
    </section>
  );
}
