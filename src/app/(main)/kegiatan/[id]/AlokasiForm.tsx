"use client";

import { useEffect, useState } from "react";
import { Fragment } from "react";
import PilihOrang, { namaKelompok, urutPegawai } from "./PilihOrang";
import { namaKembar } from "@/lib/domisili";
import { konfirmasi, Sibuk } from "@/components/umpan-balik";
import { LipatIsian, isianBawaan, isianLengkap, type Isian, type TugasIsian } from "./isian-tugas";

/** AL.1 — Form alokasi PML–PPL. Rencana disusun di browser; server memeriksa ulang semuanya saat disimpan. */

interface User {
  user_id: string;
  nama_lengkap: string;
  jabatan: string;
  status_pegawai: string;
  domisili?: string | null;
}
interface Props {
  kegiatanId: string;
  users: User[];
  items: (TugasIsian & { user_id: string; pengawas_id: string | null; nama_pengawas: string | null })[];
  tglMulai: string;
  tglSelesai: string;
  maksPerjadin: number;
  maksSekali: number;
  proses: boolean;
  onBatal: () => void;
  onSimpan: (body: Record<string, unknown>) => void;
}

const INPUT = "rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500";
const BTN = "rounded-md px-3 py-1.5 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-50";
const BTN_GARIS = `${BTN} min-h-11 sm:min-h-8 border border-gray-300 bg-white text-gray-700 hover:bg-gray-50`;

export default function AlokasiForm(p: Props) {
  const [pmls, setPmls] = useState<string[]>([]);
  const [aktif, setAktif] = useState("");
  const [rencana, setRencana] = useState<Record<string, string>>({}); // PPL -> PML
  const [cari, setCari] = useState("");
  const [sumber, setSumber] = useState<{ kegiatan_id: string; nama_kegiatan: string; tahun_anggaran: number }[]>([]);
  const [pesan, setPesan] = useState("");
  const [ubahPencacah, setUbahPencacah] = useState<Partial<Isian>>({});
  const [ubahPengawas, setUbahPengawas] = useState<Partial<Isian>>({});

  useEffect(() => {
    void (async () => {
      const ambil = async (tab: string) => {
        const res = await fetch(`/api/kegiatan?tab=${tab}&pageSize=50`, { cache: "no-store" }).catch(() => null);
        const json = res?.ok ? await res.json().catch(() => null) : null;
        return (json?.items ?? []) as ((typeof sumber)[number] & { tipe_kegiatan: string })[];
      };
      const semua = [...(await ambil("aktif")), ...(await ambil("arsip"))];
      setSumber(semua.filter((k) => k.tipe_kegiatan === "LAPANGAN" && k.kegiatan_id !== p.kegiatanId));
    })();
  }, [p.kegiatanId]);

  const nama = new Map(p.users.map((u) => [u.user_id, u.nama_lengkap]));
  const domisili = new Map(p.users.map((u) => [u.user_id, u.domisili]));
  const kembar = namaKembar(p.users);
  const tugas = new Map(p.items.map((i) => [i.user_id, i]));
  /** Alasan PPL tidak bisa dipilih, atau null. Hanya yang belum bertugas atau Pencacah tanpa PML. */
  const kunci = (id: string): string | null => {
    if (p.items.some((i) => i.pengawas_id === id)) return "sudah PML";
    const t = tugas.get(id);
    if (!t) return null;
    if (t.status_tugas !== "PENDATAAN") return "bertugas lain";
    return t.pengawas_id ? `PML: ${t.nama_pengawas ?? "-"}` : null;
  };
  const dipilih = Object.keys(rencana);
  const pasangSaja = dipilih.filter((id) => tugas.has(id)).length;
  const bolehPml = (id: string) => (tugas.get(id)?.status_tugas ?? "PENGAWASAN") === "PENGAWASAN";
  const binaan = (pml: string) => p.items.filter((i) => i.pengawas_id === pml).map((i) => i.user_id);
  const kata = cari.trim().toLowerCase();
  const tampil = urutPegawai(p.users.filter((u) => !pmls.includes(u.user_id) && (!kata || u.nama_lengkap.toLowerCase().includes(kata) || u.jabatan.toLowerCase().includes(kata) || (u.domisili ?? "").toLowerCase().includes(kata))));

  function tambahPml(id: string) {
    if (!id) return;
    setPmls((l) => (l.includes(id) ? l : [...l, id]));
    setAktif(id);
    setRencana((r) => Object.fromEntries(Object.entries(r).filter(([ppl]) => ppl !== id)));
  }

  function hapusPml(id: string) {
    const sisa = pmls.filter((x) => x !== id);
    setPmls(sisa);
    if (aktif === id) setAktif(sisa[0] ?? "");
    setRencana((r) => Object.fromEntries(Object.entries(r).filter(([, pml]) => pml !== id)));
  }

  function toggle(id: string) {
    setPesan("");
    setRencana((r) => {
      const baru = { ...r };
      if (baru[id] === aktif) delete baru[id];
      else if (baru[id] || Object.keys(baru).length < p.maksSekali) baru[id] = aktif;
      return baru;
    });
  }

  function pilihSemua(jenis: "MITRA" | "ASN") {
    const calon = tampil.filter((u) => u.status_pegawai === jenis && !rencana[u.user_id] && !kunci(u.user_id));
    const muat = calon.slice(0, Math.max(0, p.maksSekali - dipilih.length));
    setRencana((r) => ({ ...r, ...Object.fromEntries(muat.map((u) => [u.user_id, aktif])) }));
    setPesan(`${muat.length} ${jenis} ditambahkan${calon.length > muat.length ? `; ${calon.length - muat.length} tidak muat (maks ${p.maksSekali} sekali simpan)` : ""}.`);
  }

  function bagiRata() {
    const urut = [...dipilih].sort((a, b) => (nama.get(a) ?? "").localeCompare(nama.get(b) ?? "", "id"));
    // Total per PML (lama + baru) diseimbangkan; PPL lama tidak dipindah.
    const total = new Map(pmls.map((pml) => [pml, binaan(pml).length]));
    const hasil: Record<string, string> = {};
    for (const id of urut) {
      const pml = pmls.reduce((a, b) => (total.get(b)! < total.get(a)! ? b : a));
      hasil[id] = pml;
      total.set(pml, total.get(pml)! + 1);
    }
    setRencana(hasil);
    setPesan(`${urut.length} PPL dibagi ke ${pmls.length} PML.`);
  }

  async function salin(id: string) {
    if (!id) return;
    setPesan("Menyalin…");
    const res = await fetch(`/api/kegiatan/${p.kegiatanId}/penugasan?salin=${id}`, { cache: "no-store" }).catch(() => null);
    const json = res ? await res.json().catch(() => null) : null;
    if (!res?.ok || !json) return setPesan(json?.error ?? "Gagal menyalin.");

    const baru = { ...rencana };
    const daftarPml = [...pmls];
    let masuk = 0;
    let lewat = 0;
    for (const g of json.pasangan as { pengawas_id: string; user_ids: string[] }[]) {
      for (const u of g.user_ids) {
        // Dilewati: nonaktif, terkunci, sudah direncanakan, bentrok peran PML/PPL, atau melebihi batas.
        const bisa =
          nama.has(g.pengawas_id) && bolehPml(g.pengawas_id) && !baru[g.pengawas_id] && nama.has(u) && !kunci(u) && !baru[u] && !daftarPml.includes(u) && Object.keys(baru).length < p.maksSekali;
        if (!bisa) {
          lewat++;
          continue;
        }
        if (!daftarPml.includes(g.pengawas_id)) daftarPml.push(g.pengawas_id);
        baru[u] = g.pengawas_id;
        masuk++;
      }
    }
    setRencana(baru);
    setPmls(daftarPml);
    setAktif(aktif || daftarPml[0] || "");
    setPesan(masuk + lewat === 0 ? "Kegiatan itu belum punya pasangan PML–PPL." : `${masuk} PPL disalin, ${lewat} dilewati.`);
  }

  const pencacah = { ...isianBawaan(p.items, "PENDATAAN", p.tglMulai, p.tglSelesai), ...ubahPencacah };
  const pengawas = { ...isianBawaan(p.items, "PENGAWASAN", p.tglMulai, p.tglSelesai), ...ubahPengawas };
  const adaPmlBaru = dipilih.some((u) => !tugas.has(rencana[u]));
  const lengkap = isianLengkap(pencacah) && (!adaPmlBaru || isianLengkap(pengawas));

  const simpan = () =>
    p.onSimpan({
      mode: "alokasi",
      ...pencacah,
      pengawas,
      alokasi: pmls.map((pml) => ({ pengawas_id: pml, user_ids: dipilih.filter((u) => rencana[u] === pml) })),
    });

  const terkunci = tampil.filter((u) => kunci(u.user_id));
  const bisa = tampil.filter((u) => !kunci(u.user_id));
  const baris = (u: User, n: number, daftar: User[]) => {
    const alasan = kunci(u.user_id);
    const pml = rencana[u.user_id];
    return (
      <Fragment key={u.user_id}>
        {(n === 0 || namaKelompok(daftar[n - 1].status_pegawai) !== namaKelompok(u.status_pegawai)) && <p className="bg-gray-100 px-3 py-1 text-xs font-semibold text-gray-700">{namaKelompok(u.status_pegawai)}</p>}
        <label className={`flex min-h-11 items-center gap-2 px-3 py-1 text-sm ${alasan ? "text-gray-500" : "cursor-pointer hover:bg-blue-50"}`}>
          <input type="checkbox" disabled={!!alasan} checked={pml === aktif} onChange={() => toggle(u.user_id)} />
          <span className="min-w-0 flex-1">
            <span className="block truncate">
              {u.nama_lengkap}
              {kembar.has(u.user_id) && <span className="ml-1.5 rounded bg-amber-100 px-1 py-0.5 text-[10px] font-medium text-amber-800">nama sama</span>}
            </span>
            {u.domisili && <span className="block truncate text-xs text-gray-500">{u.domisili}</span>}
          </span>
          <span className="max-w-[40%] truncate text-xs text-gray-500">{alasan ?? (pml && pml !== aktif ? `di ${nama.get(pml)}` : tugas.has(u.user_id) ? "sudah Pencacah: hanya pasang PML" : "")}</span>
        </label>
      </Fragment>
    );
  };

  async function batal() {
    if (pmls.length && !(await konfirmasi({ judul: "Buang alokasi yang belum disimpan?", labelYa: "Buang", bahaya: true }))) return;
    p.onBatal();
  }

  return (
    <div className="mt-3 rounded-lg border border-blue-200 bg-blue-50/40 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-gray-900">Alokasi PML–PPL</h3>
        <select value="" onChange={(e) => void salin(e.target.value)} aria-label="Salin dari kegiatan lain" className={`${INPUT} min-h-11 w-full bg-white sm:min-h-8 sm:w-60`}>
          <option value="">Salin dari kegiatan lain…</option>
          {sumber.map((k) => (
            <option key={k.kegiatan_id} value={k.kegiatan_id}>
              {k.nama_kegiatan} ({k.tahun_anggaran})
            </option>
          ))}
        </select>
      </div>
      <div className="mt-2">
        <PilihOrang daftar={p.users.filter((u) => !pmls.includes(u.user_id) && bolehPml(u.user_id))} kembar={kembar} onPilih={tambahPml} placeholder="+ Ketik nama PML…" />
      </div>

      {pmls.length === 0 ? (
        <p className="mt-2 text-xs text-gray-600">Pilih PML dulu, lalu centang PPL yang diawasinya.</p>
      ) : (
        <div className="mt-3 grid items-start gap-3 lg:grid-cols-2">
          <div className="space-y-2">
            {pmls.map((pml) => {
              const anggota = dipilih.filter((u) => rencana[u] === pml);
              const lama = binaan(pml);
              return (
                <div key={pml} className={`rounded-lg border bg-white p-2 ${aktif === pml ? "border-blue-600 ring-1 ring-blue-600" : "border-gray-200"}`}>
                  <div className="flex items-center gap-2 text-sm">
                    <button type="button" aria-pressed={aktif === pml} onClick={() => setAktif(pml)} className="min-h-11 min-w-0 flex-1 text-left sm:min-h-8">
                      <span className="font-semibold text-gray-900">{nama.get(pml)}</span>
                      <span className="ml-2 text-xs text-gray-600">{lama.length} lama + {anggota.length} ditambah</span>
                      {domisili.get(pml) && <span className="block text-xs text-gray-500">{domisili.get(pml)}</span>}
                    </button>
                    <button type="button" onClick={() => hapusPml(pml)} className="min-h-11 px-2 text-xs font-medium text-red-700 hover:underline sm:min-h-8">
                      Hapus
                    </button>
                  </div>
                  {anggota.length > 0 && (
                    <div className="mt-1 flex flex-wrap gap-1">
                      {anggota.map((u) => (
                        <button key={u} type="button" aria-label={`Batalkan ${nama.get(u)}`} onClick={() => setRencana((r) => Object.fromEntries(Object.entries(r).filter(([k]) => k !== u)))} className="min-h-11 rounded-full border border-blue-200 bg-blue-50 px-3 text-xs text-blue-800 sm:min-h-7">
                          {nama.get(u)} ×
                        </button>
                      ))}
                    </div>
                  )}
                  {lama.length > 0 && (
                    <details className="mt-1 text-xs text-gray-500">
                      <summary className="cursor-pointer py-1">PPL lama ({lama.length})</summary>
                      {lama.map((u) => nama.get(u) ?? "(nonaktif)").join("; ")}
                    </details>
                  )}
                </div>
              );
            })}
            {pmls.length > 1 && (
              <button type="button" disabled={dipilih.length === 0} onClick={bagiRata} className={BTN_GARIS}>
                Bagi rata
              </button>
            )}
          </div>

          <div>
            <div className="flex flex-wrap gap-2">
              <input value={cari} onChange={(e) => setCari(e.target.value)} aria-label="Cari calon PPL" placeholder="Cari nama, jabatan, desa, kecamatan…" className={`${INPUT} min-w-0 flex-1 basis-48 bg-white`} />
              <button type="button" onClick={() => pilihSemua("MITRA")} className={BTN_GARIS}>
                Semua Mitra
              </button>
              <button type="button" onClick={() => pilihSemua("ASN")} className={BTN_GARIS}>
                Semua ASN
              </button>
            </div>
            <div className="mt-2 max-h-80 overflow-y-auto rounded-lg border border-gray-200 bg-white">
              {bisa.map((u, n) => baris(u, n, bisa))}
              {bisa.length === 0 && <p className="px-3 py-2 text-xs text-gray-500">Tidak ada petugas yang bisa dipilih.</p>}
              {terkunci.length > 0 && (
                <details className="border-t border-gray-200" open={kata ? true : undefined}>
                  <summary className="cursor-pointer px-3 py-2 text-xs text-gray-600">Tidak bisa dipilih ({terkunci.length})</summary>
                  {terkunci.map((u, n) => baris(u, n, terkunci))}
                </details>
              )}
            </div>
          </div>
        </div>
      )}
      {pesan && <p role="status" className="mt-2 text-xs text-gray-700">{pesan}</p>}

      <div className="mt-3 space-y-2">
        {pasangSaja > 0 && <p className="text-xs text-amber-800">{pasangSaja} Pencacah sudah bertugas: hanya PML-nya yang dipasang. Tanggal, uraian, dan maks. perjadin mereka tidak diubah.</p>}
        <LipatIsian judul="Isian Pencacah" nilai={pencacah} maks={p.maksPerjadin} onUbah={(u) => setUbahPencacah((l) => ({ ...l, ...u }))} />
        {adaPmlBaru && <LipatIsian judul="Isian PML baru" nilai={pengawas} maks={p.maksPerjadin} onUbah={(u) => setUbahPengawas((l) => ({ ...l, ...u }))} />}
      </div>

      <div className="sticky bottom-0 z-10 -mx-3 -mb-3 mt-3 flex flex-wrap items-center justify-end gap-2 rounded-b-lg border-t border-blue-200 bg-white px-3 py-2">
        <span className="mr-auto text-xs text-gray-600">{dipilih.length - pasangSaja} PPL baru{pasangSaja > 0 ? ` · ${pasangSaja} hanya pasang PML` : ""}</span>
        <button type="button" disabled={p.proses} onClick={() => void batal()} className={BTN_GARIS}>
          Batal
        </button>
        <button type="button" disabled={p.proses || dipilih.length === 0 || !lengkap} onClick={simpan} className="ui-btn ui-btn-utama">
          {p.proses ? <Sibuk>Menyimpan…</Sibuk> : "Simpan alokasi"}
        </button>
      </div>
    </div>
  );
}
