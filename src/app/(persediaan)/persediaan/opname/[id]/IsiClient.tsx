"use client";

import { useRouter } from "next/navigation";
import { Fragment, useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Dialog, JudulHalaman, KeadaanGagal, KeadaanKosong, Segmen, Status } from "@/components/ui";
import { konfirmasi, toast, TombolProses } from "@/components/umpan-balik";
import { MemuatPanel } from "../../Memuat";
import { STATUS, type StatusOpname } from "../umum";
import { ambil, angka, hariIni, INPUT, json, tanggal, type GalatApi } from "@/lib/persediaan/klien";

const JENIS = [["siap", "Siap pakai"], ["rusak", "Rusak"], ["usang", "Usang"]] as const;
type Jenis = (typeof JENIS)[number][0];

type Item = {
  barang_id: string;
  harga: number;
  nama: string;
  satuan: string;
  kelompok: string;
  alasan: string | null;
} & Record<`buku_${Jenis}`, number> &
  Record<`fisik_${Jenis}`, number | null>;

type Isian = Record<Jenis, string> & { alasan: string };

interface Data {
  opname: { tanggal: string; status: StatusOpname; nomor_ba: string | null; tanggal_ttd: string | null };
  kode_kantor: string;
  items: Item[];
}

type Saring = "SEMUA" | "BELUM" | "SELISIH";

const kunci = (i: Item) => `${i.barang_id}|${i.harga}`;
const dariServer = (i: Item): Isian => ({
  siap: i.fisik_siap?.toString() ?? "",
  rusak: i.fisik_rusak?.toString() ?? "",
  usang: i.fisik_usang?.toString() ?? "",
  alasan: i.alasan ?? "",
});
const belum = (v: Isian) => JENIS.some(([j]) => v[j] === "");
const selisih = (i: Item, v: Isian) => JENIS.some(([j]) => v[j] !== "" && Number(v[j]) !== i[`buku_${j}`]);
const namaKelompok = (k: string) => (k === "SISA_KEGIATAN" ? "Sisa Kegiatan Sensus dan Survey" : "Persediaan Reguler");
/** Bentuk yang dikirim ke server. Dipakai juga untuk membandingkan, agar spasi di alasan tidak dianggap perubahan. */
function barisKirim(i: Item, v: Isian) {
  const angkaAtauNull = (s: string) => (s === "" ? null : Number(s));
  return {
    barang_id: i.barang_id,
    harga: i.harga,
    fisik_siap: angkaAtauNull(v.siap),
    fisik_rusak: angkaAtauNull(v.rusak),
    fisik_usang: angkaAtauNull(v.usang),
    alasan: selisih(i, v) ? v.alasan.trim() : "",
  };
}
const sidik = (i: Item, v: Isian) => JSON.stringify(barisKirim(i, v));

/** Cadangan isian belum tersimpan di perangkat. Penyimpanan browser boleh gagal: abaikan. */
type Cadangan = Record<string, { v: Isian; dasar: string }>;
const kunciCadangan = (id: string) => `persediaan:opname:${id}`;
function bacaCadangan(id: string): Cadangan {
  try {
    return JSON.parse(localStorage.getItem(kunciCadangan(id)) ?? "{}") ?? {};
  } catch {
    return {};
  }
}
function tulisCadangan(id: string, c: Cadangan) {
  try {
    if (Object.keys(c).length) localStorage.setItem(kunciCadangan(id), JSON.stringify(c));
    else localStorage.removeItem(kunciCadangan(id));
  } catch {}
}

/** Kolom tampilan tabel di laptop; dipakai judul kolom dan tiap baris. */
const KOLOM = "lg:grid-cols-[minmax(0,1fr)_6.5rem_5.5rem_5.5rem_7.5rem]";

/** Enter / "Berikutnya" di keyboard: pindah ke barang selanjutnya, di kolom yang sama bila tampak. */
function keBerikutnya(e: KeyboardEvent<HTMLUListElement>) {
  const el = e.target as HTMLInputElement;
  if (e.key !== "Enter" || e.nativeEvent.isComposing || el.tagName !== "INPUT") return;
  e.preventDefault();
  const li = el.closest("li")?.nextElementSibling;
  const cari = (j: string) => li?.querySelector<HTMLInputElement>(`input[data-isi="${j}"]`);
  const sama = cari(el.dataset.isi ?? "siap");
  const tujuan = sama?.offsetParent ? sama : cari("siap");
  if (!tujuan) return el.blur();
  tujuan.focus({ preventScroll: true });
  tujuan.select();
  tujuan.scrollIntoView({ block: "center" });
}

/** Lembar kertas untuk dibawa ke gudang: tanpa angka buku. Urutannya sama dengan di layar. */
function LembarHitung({ tgl, items }: { tgl: string; items: Item[] }) {
  const sel = "border border-black px-2 py-1.5";
  return (
    <div className="hidden text-[11px] text-black print:block">
      <h1 className="text-base font-semibold">Lembar hitung opname {tanggal(tgl)}</h1>
      <p className="mb-2">Petugas: ______________________ Tanggal hitung: ______________</p>
      <table className="w-full border-collapse">
        <thead>
          <tr>{["No", "Barang", "Satuan", "Harga (Rp)", "Siap pakai", "Rusak", "Usang", "Catatan"].map((h) => <th key={h} className={sel}>{h}</th>)}</tr>
        </thead>
        <tbody>
          {items.map((i, n) => (
            <Fragment key={kunci(i)}>
              {i.kelompok !== items[n - 1]?.kelompok && (
                <tr><th colSpan={8} className={`${sel} text-left`}>{namaKelompok(i.kelompok)}</th></tr>
              )}
              <tr className="break-inside-avoid">
                <td className={`${sel} text-right`}>{n + 1}</td>
                <td className={sel}>{i.nama}</td>
                <td className={sel}>{i.satuan}</td>
                <td className={`${sel} text-right`}>{angka(i.harga)}</td>
                <td className={`${sel} w-16`} />
                <td className={`${sel} w-14`} />
                <td className={`${sel} w-14`} />
                <td className={`${sel} w-28`} />
              </tr>
            </Fragment>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function IsiClient({ id }: { id: string }) {
  const router = useRouter();
  const url = `/api/persediaan/opname/${id}`;
  const [data, setData] = useState<Data | null>(null);
  const [isian, setIsian] = useState<Record<string, Isian>>({});
  const [galat, setGalat] = useState("");
  const [versi, setVersi] = useState(0);
  const [saring, setSaring] = useState<Saring>("SEMUA");
  const [cari, setCari] = useState("");
  const [sibuk, setSibuk] = useState("");
  const [menyimpan, setMenyimpan] = useState(false);
  const [gagalSimpan, setGagalSimpan] = useState<{ pesan: string; putus: boolean; tanda: string } | null>(null);
  const antre = useRef<Promise<void>>(Promise.resolve()); // simpanan berurutan, yang terbaru menang
  const [akhir, setAkhir] = useState<{ nomor: string; ttd: string } | null>(null);
  const [dibuka, setDibuka] = useState<Record<string, boolean>>({}); // Rusak/usang yang dibuka di HP

  useEffect(() => {
    let lepas = false;
    ambil<Data>(url)
      .then((j) => {
        if (lepas) return;
        setGalat("");
        setData(j);
        const cadangan = j.opname.status === "DRAF" ? bacaCadangan(id) : {};
        let pulih = 0;
        setIsian(Object.fromEntries(j.items.map((i) => {
          const c = cadangan[kunci(i)];
          // Pulihkan hanya bila data server belum diubah dari tempat lain.
          if (c && c.dasar === sidik(i, dariServer(i)) && sidik(i, c.v) !== c.dasar) {
            pulih++;
            return [kunci(i), c.v];
          }
          return [kunci(i), dariServer(i)];
        })));
        if (pulih) toast(`${pulih} isian yang belum tersimpan dipulihkan.`);
        else tulisCadangan(id, {});
      })
      .catch((e: Error) => {
        if (!lepas) setGalat(e.message);
      });
    return () => {
      lepas = true;
    };
  }, [url, versi, id]);

  const draf = data?.opname.status === "DRAF";
  const items = data?.items ?? [];
  const nilai = (i: Item) => isian[kunci(i)] ?? dariServer(i);
  const berubah = draf ? items.filter((i) => sidik(i, nilai(i)) !== sidik(i, dariServer(i))) : [];
  const tanda = berubah.map((i) => sidik(i, nilai(i))).join();
  const nBelum = items.filter((i) => belum(nilai(i))).length;
  const nSelisih = items.filter((i) => selisih(i, nilai(i))).length;
  const tanpaAlasan = items.filter((i) => selisih(i, nilai(i)) && !nilai(i).alasan.trim()).length;

  // Peringatan sebelum isian hilang: tutup/muat ulang, atau mengetuk tautan menu.
  const adaBerubah = berubah.length > 0;
  useEffect(() => {
    if (!adaBerubah) return;
    const tutup = (e: BeforeUnloadEvent) => e.preventDefault();
    const klik = (e: MouseEvent) => {
      if ((e.target as Element).closest?.("a[href]") && !window.confirm("Hitungan belum disimpan. Tinggalkan halaman?")) {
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
  }, [adaBerubah]);

  // Cadangkan setiap perubahan. Dilewati selama data belum termuat, agar cadangan lama tidak terhapus.
  useEffect(() => {
    if (!draf) return;
    tulisCadangan(id, Object.fromEntries(berubah.map((i) => [kunci(i), { v: nilai(i), dasar: sidik(i, dariServer(i)) }])));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, draf, tanda]);

  // Simpan otomatis 3 detik setelah berhenti mengetik; bila koneksi putus, coba lagi tiap 10 detik.
  useEffect(() => {
    if (!tanda || sibuk || menyimpan) return;
    if (gagalSimpan && !gagalSimpan.putus && gagalSimpan.tanda === tanda) return;
    const t = setTimeout(() => void kirimDraf().catch(() => {}), gagalSimpan?.tanda === tanda ? 10_000 : 3000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tanda, sibuk, menyimpan, gagalSimpan]);

  useEffect(() => {
    const sambung = () => setGagalSimpan(null);
    window.addEventListener("online", sambung);
    return () => window.removeEventListener("online", sambung);
  }, []);

  const ubah = (i: Item, baru: Partial<Isian>) => setIsian((s) => ({ ...s, [kunci(i)]: { ...(s[kunci(i)] ?? dariServer(i)), ...baru } }));
  const muatUlang = () => {
    setData(null);
    setVersi((v) => v + 1);
  };

  /** Kirim hanya baris yang berubah, lalu jadikan itu acuan baru. Isian di layar tidak disentuh. Melempar bila gagal. */
  function kirimDraf(): Promise<void> {
    if (!berubah.length) return antre.current.catch(() => {});
    const baris = berubah.map((i) => barisKirim(i, nilai(i)));
    const dikirim = tanda;
    setMenyimpan(true);
    const p = antre.current
      .catch(() => {})
      .then(async () => {
        await ambil(url, json("PUT", { items: baris }));
        const peta = new Map(baris.map((b) => [`${b.barang_id}|${b.harga}`, b]));
        setData((d) => d && {
          ...d,
          items: d.items.map((i) => {
            const b = peta.get(kunci(i));
            return b ? { ...i, ...b, alasan: b.alasan || null } : i;
          }),
        });
        setGagalSimpan(null);
      })
      .catch((e: GalatApi) => {
        setGagalSimpan({ pesan: e.message, putus: !!e.putus, tanda: dikirim });
        throw e;
      })
      .finally(() => {
        if (antre.current === p) setMenyimpan(false);
      });
    antre.current = p;
    return p;
  }

  async function simpan() {
    setSibuk("simpan");
    try {
      await kirimDraf();
      toast("Draf tersimpan.");
    } catch (e) {
      toast((e as Error).message, { gagal: true });
    } finally {
      setSibuk("");
    }
  }

  function mintaSelesai() {
    if (nBelum) {
      setCari("");
      setSaring("BELUM");
      return toast(`${nBelum} barang belum dihitung. Isi dulu.`, { gagal: true });
    }
    if (tanpaAlasan) {
      setCari("");
      setSaring("SELISIH");
      return toast(`${tanpaAlasan} barang selisih belum diberi alasan.`, { gagal: true });
    }
    const t = data!.opname.tanggal;
    setAkhir({ nomor: "", ttd: hariIni() < t ? t : hariIni() });
  }

  async function selesaikan() {
    if (!akhir) return;
    setSibuk("selesai");
    try {
      await kirimDraf();
      await ambil(url, json("POST", { nomor_ba: akhir.nomor, tanggal_ttd: akhir.ttd }));
      toast("Opname selesai. Stok sudah disesuaikan.");
      setAkhir(null);
      muatUlang();
    } catch (e) {
      const g = e as GalatApi;
      toast(g.message, { gagal: true });
      // 409 = data berubah di server.
      if (g.status === 409) {
        setAkhir(null);
        muatUlang();
      }
    } finally {
      setSibuk("");
    }
  }

  async function batalkan() {
    const ya = await konfirmasi({
      judul: draf ? "Batalkan draf opname?" : "Batalkan opname yang sudah selesai?",
      pesan: draf ? "Hasil hitung di draf ini tidak dipakai. Stok tidak berubah." : "Penyesuaian stok dikembalikan dan BA ini tidak berlaku.",
      labelYa: draf ? "Batalkan draf" : "Batalkan opname",
      labelBatal: "Tidak",
      bahaya: true,
    });
    if (!ya) return;
    setSibuk("batal");
    try {
      await antre.current.catch(() => {});
      await ambil(url, { method: "DELETE" });
      tulisCadangan(id, {});
      toast("Opname dibatalkan.");
      router.push("/persediaan/opname");
    } catch (e) {
      toast((e as Error).message, { gagal: true });
      setSibuk("");
    }
  }

  const kata = cari.trim().toLowerCase();
  const tampil = items.filter((i) => {
    const v = nilai(i);
    // Saringan "Belum" dan "Selisih" memakai isian tersimpan juga, agar baris tidak hilang saat sedang diketik.
    const s = dariServer(i);
    if (saring === "BELUM" && !belum(v) && !belum(s)) return false;
    if (saring === "SELISIH" && !selisih(i, v) && !selisih(i, s)) return false;
    return i.nama.toLowerCase().includes(kata);
  });

  return (
    <main className="mx-auto max-w-[90rem] space-y-4 p-4">
      <div className={`space-y-4 ${draf ? "print:hidden" : ""}`}>
        <JudulHalaman
          judul={data ? `Opname ${tanggal(data.opname.tanggal)}` : "Opname"}
          kembali={{ href: "/persediaan/opname", label: "Daftar opname" }}
          keterangan={data?.opname.nomor_ba}
          aksi={
            draf ? (
              <button type="button" onClick={() => window.print()} className="ui-btn ui-btn-sekunder min-h-11">Cetak lembar hitung</button>
            ) : (
              data?.opname.status === "SELESAI" && <a href={`${url}/ba`} download className="ui-btn ui-btn-utama min-h-11">Unduh BA</a>
            )
          }
        />
        {galat ? (
          <KeadaanGagal pesan={galat} onCobaLagi={() => setVersi((v) => v + 1)} />
        ) : !data ? (
          <MemuatPanel nama="opname" baris={5} />
        ) : (
          <>
            {/* Menempel di bawah header. Di layar pendek (keyboard HP terbuka) ikut tergulir agar isian tidak tertutup. */}
            <div className="sticky top-14 z-[5] -mx-4 space-y-2 border-b border-slate-200 bg-slate-50 px-4 py-2 [@media(max-height:500px)]:static">
              <div className="flex flex-wrap items-center gap-2 text-sm text-slate-700">
                <Status jenis={STATUS[data.opname.status][0]}>{STATUS[data.opname.status][1]}</Status>
                <span className="tabular-nums">{items.length - nBelum} dari {items.length} dihitung, {nSelisih} selisih</span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Segmen<Saring>
                  label="Saring barang"
                  aktif={saring}
                  onPilih={setSaring}
                  pilihan={[{ id: "SEMUA", nama: "Semua" }, { id: "BELUM", nama: "Belum dihitung" }, { id: "SELISIH", nama: "Selisih" }]}
                />
                <div className="min-w-40 flex-1">
                  <input type="search" value={cari} onChange={(e) => setCari(e.target.value)} placeholder="Cari barang" aria-label="Cari barang" className={INPUT} />
                </div>
              </div>
              <div aria-hidden="true" className={`hidden gap-2 px-3 text-xs font-semibold text-slate-700 lg:grid ${KOLOM}`}>
                <span>Barang</span>
                {JENIS.map(([j, label]) => <span key={j} className="text-right">{label}</span>)}
              </div>
            </div>
            {!tampil.length ? (
              <KeadaanKosong>Tidak ada barang yang cocok.</KeadaanKosong>
            ) : (
              <ul onKeyDown={keBerikutnya} className="space-y-3 lg:space-y-0">
                {tampil.map((i, n) => {
                  const v = nilai(i);
                  const s = dariServer(i);
                  // Di HP, Rusak/usang dilipat bila buku dan isiannya 0. Di laptop selalu tampak.
                  const nol = (x: string) => x === "0" || (!draf && x === "");
                  const lipat = !dibuka[kunci(i)] && (["rusak", "usang"] as const).every((j) => i[`buku_${j}`] === 0 && nol(v[j]) && nol(s[j]));
                  return (
                    <li key={kunci(i)}>
                      {i.kelompok !== tampil[n - 1]?.kelompok && (
                        <h2 className="mb-2 text-base font-semibold text-slate-900 lg:mt-3">{namaKelompok(i.kelompok)}</h2>
                      )}
                      <div className={`grid grid-cols-3 items-start gap-2 rounded-xl border border-slate-200 bg-white p-4 text-sm lg:rounded-none lg:border-t-0 lg:px-3 lg:py-2 ${KOLOM}`}>
                        <p className="col-span-2 min-w-0 break-words lg:col-span-1">
                          <span className="font-semibold text-slate-900">{i.nama}</span>
                          <span className="block text-xs text-slate-500">Rp{angka(i.harga)} per {i.satuan}</span>
                        </p>
                        <div className="justify-self-end lg:order-1">
                          {draf && belum(v) && (
                            <button type="button" disabled={!!sibuk} onClick={() => ubah(i, { siap: String(i.buku_siap), rusak: String(i.buku_rusak), usang: String(i.buku_usang) })} className="ui-btn ui-btn-sekunder min-h-11 whitespace-nowrap !px-2">Sesuai buku</button>
                          )}
                        </div>
                        {JENIS.map(([j, label]) => (
                          <label key={j} className={`min-w-0 ${j !== "siap" && lipat ? "hidden lg:block" : "block"} ${j === "siap" && lipat ? "col-span-2 lg:col-span-1" : ""}`}>
                            <span className="block text-xs font-medium lg:sr-only">{label}</span>
                            <span className="block text-right text-xs tabular-nums text-slate-500">Buku {angka(i[`buku_${j}`])}</span>
                            {draf ? (
                              <input
                                inputMode="numeric"
                                enterKeyHint="next"
                                data-isi={j}
                                aria-label={`Hitung fisik ${label} ${i.nama}`}
                                value={v[j]}
                                disabled={!!sibuk}
                                onChange={(e) => ubah(i, { [j]: e.target.value.replace(/\D/g, "").slice(0, 7) })}
                                className={`mt-1 text-right tabular-nums ${INPUT}`}
                              />
                            ) : (
                              <span className="mt-1 block text-right font-semibold tabular-nums">{v[j] === "" ? "-" : angka(Number(v[j]))}</span>
                            )}
                          </label>
                        ))}
                        {lipat && (
                          <button type="button" aria-label={`Tampilkan rusak dan usang ${i.nama}`} onClick={() => setDibuka((d) => ({ ...d, [kunci(i)]: true }))} className="ui-btn ui-btn-link min-h-11 self-end !px-1 lg:hidden">Rusak/usang</button>
                        )}
                        {selisih(i, v) && (
                          <div className="col-span-full space-y-2 lg:order-2">
                            <p className="text-xs text-amber-700">
                              ⚠ Selisih: {JENIS.filter(([j]) => v[j] !== "" && Number(v[j]) !== i[`buku_${j}`])
                                .map(([j, label]) => { const d = Number(v[j]) - i[`buku_${j}`]; return `${label} ${d > 0 ? "+" : ""}${angka(d)}`; })
                                .join(", ")}
                            </p>
                            {draf ? (
                              <input value={v.alasan} maxLength={200} enterKeyHint="next" disabled={!!sibuk} onChange={(e) => ubah(i, { alasan: e.target.value })} placeholder="Alasan selisih (wajib)" aria-label={`Alasan selisih ${i.nama}`} className={INPUT} />
                            ) : (
                              v.alasan && <p className="break-words text-xs text-slate-600">Alasan: {v.alasan}</p>
                            )}
                          </div>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
            {data.opname.status === "SELESAI" && (
              <button type="button" disabled={!!sibuk} onClick={() => void batalkan()} className="ui-btn ui-btn-bahaya min-h-11">Batalkan opname</button>
            )}
            {draf && (
              <>
                <button type="button" disabled={!!sibuk} onClick={() => void batalkan()} className="ui-btn ui-btn-bahaya min-h-11">Batalkan draf</button>
                <div className="sticky bottom-[var(--bar-bawah)] z-10 -mx-4 flex items-center justify-end gap-2 border-t border-slate-200 bg-white px-4 py-3">
                  <span role="status" className={`min-w-0 flex-1 text-xs ${gagalSimpan && adaBerubah && !menyimpan ? "text-red-700" : "text-slate-500"}`}>
                    {menyimpan ? "Menyimpan…" : gagalSimpan && adaBerubah ? `Gagal menyimpan. ${gagalSimpan.pesan} Isian dicadangkan di perangkat ini.` : adaBerubah ? `${berubah.length} belum disimpan` : "Tersimpan"}
                  </span>
                  <TombolProses className="ui-btn ui-btn-sekunder min-h-11" sibuk={sibuk === "simpan"} teksSibuk="Menyimpan…" disabled={!!sibuk || menyimpan || !adaBerubah} onClick={() => void simpan()}>Simpan draf</TombolProses>
                  <button type="button" disabled={!!sibuk} onClick={mintaSelesai} className="ui-btn ui-btn-utama min-h-11">Selesaikan</button>
                </div>
              </>
            )}
          </>
        )}
      </div>
      {draf && <LembarHitung tgl={data!.opname.tanggal} items={items} />}
      {akhir && (
        <Dialog
          judul="Selesaikan opname"
          onTutup={() => { if (!sibuk) setAkhir(null); }}
          aksi={
            <>
              <button type="button" disabled={!!sibuk} onClick={() => setAkhir(null)} className="ui-btn ui-btn-sekunder min-h-11">Tutup</button>
              <TombolProses className="ui-btn ui-btn-utama min-h-11" sibuk={sibuk === "selesai"} teksSibuk="Menyelesaikan…" disabled={!akhir.nomor.trim() || !akhir.ttd || akhir.ttd < data!.opname.tanggal} onClick={() => void selesaikan()}>Selesaikan</TombolProses>
            </>
          }
        >
          <div className="space-y-3 text-sm">
            <p>{nSelisih ? `Stok ${nSelisih} barang akan disesuaikan.` : "Tidak ada selisih."} Transaksi bertanggal sampai {tanggal(data!.opname.tanggal)} akan dikunci.</p>
            <label className="block">
              <span className="font-medium">Nomor BA</span>
              <input value={akhir.nomor} maxLength={100} disabled={!!sibuk} onChange={(e) => setAkhir({ ...akhir, nomor: e.target.value })} placeholder={`B-557/${data!.kode_kantor}0/PL.600/${data!.opname.tanggal.slice(0, 4)}`} className={`mt-1 ${INPUT}`} />
            </label>
            <label className="block">
              <span className="font-medium">Tanggal tanda tangan</span>
              <input type="date" value={akhir.ttd} min={data!.opname.tanggal} disabled={!!sibuk} onChange={(e) => setAkhir({ ...akhir, ttd: e.target.value })} className={`mt-1 ${INPUT}`} />
            </label>
          </div>
        </Dialog>
      )}
    </main>
  );
}
