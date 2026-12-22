"use client";

import { useEffect, useState } from "react";
import { BlokIsian, isianBawaan, isianLengkap, type Isian, type TugasIsian } from "./isian-tugas";

/** AL.1 — Form alokasi PML–PPL. Rencana disusun di browser; server memeriksa ulang semuanya saat disimpan. */

interface User {
  user_id: string;
  nama_lengkap: string;
  jabatan: string;
  status_pegawai: string;
}
interface Props {
  kegiatanId: string;
  users: User[];
  items: (TugasIsian & { user_id: string; pengawas_id: string | null; nama_pengawas: string | null })[];
  kecamatan: { kec_id: string; nama_kec: string }[];
  desa: { desa_id: string; kec_id: string; nama_desa: string }[];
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
const BTN_GARIS = `${BTN} border border-gray-300 bg-white text-gray-700 hover:bg-gray-50`;

export default function AlokasiForm(p: Props) {
  const [pmls, setPmls] = useState<string[]>([]);
  const [aktif, setAktif] = useState("");
  const [rencana, setRencana] = useState<Record<string, string>>({}); // PPL -> PML
  const [cari, setCari] = useState("");
  const [sumber, setSumber] = useState<{ kegiatan_id: string; nama_kegiatan: string; tahun_anggaran: number }[]>([]);
  const [pesan, setPesan] = useState("");
  const [ubahPencacah, setUbahPencacah] = useState<Partial<Isian>>({});
  const [ubahPengawas, setUbahPengawas] = useState<Partial<Isian>>({});
  const [wilayah, setWilayah] = useState({ kec_id: "", desa_id: "" });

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
  const bolehPml = (id: string) => (tugas.get(id)?.status_tugas ?? "PENGAWASAN") === "PENGAWASAN";
  const binaan = (pml: string) => p.items.filter((i) => i.pengawas_id === pml).map((i) => i.user_id);
  const kata = cari.trim().toLowerCase();
  const tampil = p.users.filter((u) => !pmls.includes(u.user_id) && (!kata || u.nama_lengkap.toLowerCase().includes(kata) || u.jabatan.toLowerCase().includes(kata)));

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
      ...wilayah,
      pengawas,
      alokasi: pmls.map((pml) => ({ pengawas_id: pml, user_ids: dipilih.filter((u) => rencana[u] === pml) })),
    });

  return (
    <div className="mt-3 rounded-lg border border-blue-200 bg-blue-50/40 p-3">
      <h3 className="text-sm font-semibold text-gray-900">Alokasi PML–PPL</h3>

      <div className="mt-2 flex flex-wrap items-center gap-2">
        <select value="" onChange={(e) => tambahPml(e.target.value)} aria-label="Tambah PML" className={`${INPUT} w-full max-w-xs bg-white`}>
          <option value="">+ Pilih PML…</option>
          {p.users
            .filter((u) => !pmls.includes(u.user_id) && bolehPml(u.user_id))
            .map((u) => (
              <option key={u.user_id} value={u.user_id}>
                {u.nama_lengkap}
              </option>
            ))}
        </select>
        <select value="" onChange={(e) => void salin(e.target.value)} aria-label="Salin dari kegiatan lain" className={`${INPUT} w-full max-w-xs bg-white`}>
          <option value="">Salin dari kegiatan lain…</option>
          {sumber.map((k) => (
            <option key={k.kegiatan_id} value={k.kegiatan_id}>
              {k.nama_kegiatan} ({k.tahun_anggaran})
            </option>
          ))}
        </select>
      </div>

      {pmls.length === 0 ? (
        <p className="mt-2 text-xs text-gray-600">Pilih PML dulu, lalu centang PPL yang dibinanya.</p>
      ) : (
        <>
          <p className="mt-3 text-xs text-gray-600">Klik nama PML, lalu centang PPL di bawahnya.</p>
          <div className="mt-1 grid gap-2 sm:grid-cols-2">
            {pmls.map((pml) => {
              const anggota = dipilih.filter((u) => rencana[u] === pml);
              const lama = binaan(pml);
              return (
                <div key={pml} className={`rounded-lg border bg-white p-2 ${aktif === pml ? "border-blue-600 ring-1 ring-blue-600" : "border-gray-200"}`}>
                  <div className="flex items-center justify-between gap-2 text-sm">
                    <button type="button" aria-pressed={aktif === pml} onClick={() => setAktif(pml)} className="min-w-0 flex-1 truncate text-left font-medium text-gray-900">
                      {nama.get(pml)} <span className="text-xs font-normal text-gray-500">
                        {lama.length} sudah + {anggota.length} baru
                      </span>
                    </button>
                    <button type="button" onClick={() => hapusPml(pml)} className="text-xs text-red-700 hover:underline">
                      Hapus
                    </button>
                  </div>
                  {lama.length + anggota.length > 0 && (
                    <div className="mt-1 max-h-24 overflow-y-auto text-xs">
                      {lama.length > 0 && <p className="text-gray-500">Sudah: {lama.map((u) => nama.get(u) ?? "(nonaktif)").join("; ")}</p>}
                      {anggota.length > 0 && <p className="text-blue-700">Baru: {anggota.map((u) => nama.get(u)).join("; ")}</p>}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <input value={cari} onChange={(e) => setCari(e.target.value)} placeholder="Cari nama atau jabatan…" className={`${INPUT} w-full max-w-xs bg-white`} />
            <button type="button" onClick={() => pilihSemua("MITRA")} className={BTN_GARIS}>
              Pilih semua Mitra
            </button>
            <button type="button" onClick={() => pilihSemua("ASN")} className={BTN_GARIS}>
              Pilih semua ASN
            </button>
            <button type="button" disabled={pmls.length < 2 || dipilih.length === 0} onClick={bagiRata} className={BTN_GARIS}>
              Bagi rata
            </button>
          </div>

          <div className="mt-2 max-h-64 overflow-y-auto rounded-lg border border-gray-200 bg-white">
            {tampil.map((u) => {
              const alasan = kunci(u.user_id);
              const pml = rencana[u.user_id];
              return (
                <label key={u.user_id} className={`flex items-center gap-2 px-3 py-1.5 text-sm ${alasan ? "opacity-50" : "cursor-pointer hover:bg-gray-50"}`}>
                  <input type="checkbox" disabled={!!alasan} checked={pml === aktif} onChange={() => toggle(u.user_id)} />
                  <span className="min-w-0 flex-1 truncate">{u.nama_lengkap}</span>
                  <span className="truncate text-xs text-gray-500">{alasan ?? (pml && pml !== aktif ? `di ${nama.get(pml)}` : u.status_pegawai)}</span>
                </label>
              );
            })}
            {tampil.length === 0 && <p className="px-3 py-2 text-xs text-gray-500">Tidak ada petugas yang cocok.</p>}
          </div>
        </>
      )}
      {pesan && <p className="mt-2 text-xs text-gray-700">{pesan}</p>}

      <p className="mt-3 text-xs text-gray-600">Isian terisi otomatis dari penugasan berstatus sama dan bisa diubah. Hanya dipakai untuk penugasan baru.</p>
      <div className="mt-2 space-y-4">
        <BlokIsian judul="Untuk Pencacah" nilai={pencacah} maks={p.maksPerjadin} onUbah={(u) => setUbahPencacah((l) => ({ ...l, ...u }))} />
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-xs font-medium text-gray-700">
            Kecamatan PPL (opsional)
            <select value={wilayah.kec_id} onChange={(e) => setWilayah({ kec_id: e.target.value, desa_id: "" })} className={`${INPUT} mt-1 block w-full bg-white`}>
              <option value="">— tidak ditentukan —</option>
              {p.kecamatan.map((k) => (
                <option key={k.kec_id} value={k.kec_id}>
                  {k.nama_kec}
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs font-medium text-gray-700">
            Desa PPL (opsional)
            <select value={wilayah.desa_id} onChange={(e) => setWilayah({ ...wilayah, desa_id: e.target.value })} disabled={!wilayah.kec_id} className={`${INPUT} mt-1 block w-full bg-white disabled:bg-gray-100`}>
              <option value="">— tidak ditentukan —</option>
              {p.desa
                .filter((d) => d.kec_id === wilayah.kec_id)
                .map((d) => (
                  <option key={d.desa_id} value={d.desa_id}>
                    {d.nama_desa}
                  </option>
                ))}
            </select>
          </label>
        </div>
        {adaPmlBaru && <BlokIsian judul="Untuk Pengawas (PML yang belum bertugas)" nilai={pengawas} maks={p.maksPerjadin} onUbah={(u) => setUbahPengawas((l) => ({ ...l, ...u }))} />}
      </div>

      <div className="mt-3 flex gap-2">
        <button type="button" disabled={p.proses || dipilih.length === 0 || !lengkap} onClick={simpan} className={`${BTN} bg-blue-600 text-white hover:bg-blue-700`}>
          {p.proses ? "Menyimpan…" : `Simpan alokasi (${dipilih.length} PPL)`}
        </button>
        <button type="button" disabled={p.proses} onClick={p.onBatal} className={BTN_GARIS}>
          Batal
        </button>
      </div>
    </div>
  );
}
