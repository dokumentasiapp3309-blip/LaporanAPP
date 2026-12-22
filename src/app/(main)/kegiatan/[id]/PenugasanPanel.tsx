"use client";

import { useCallback, useEffect, useState } from "react";
import AlokasiForm from "./AlokasiForm";
import { BlokIsian, bedaDari, isianBawaan, isianLengkap, type Isian } from "./isian-tugas";
import { NAMA_STATUS_TUGAS, STATUS_TUGAS, type StatusTugas } from "@/lib/validators";

/**
 * P4.1 — Panel Penugasan Petugas (Tahap 2, hanya kegiatan Lapangan).
 * Semua data lewat /api/kegiatan/[id]/penugasan; server memeriksa hak di setiap permintaan.
 * Tidak mengimpor modul server-only.
 */

interface Item {
  tugas_id: string;
  user_id: string;
  nama_petugas: string;
  jabatan: string;
  pengawas_id: string | null;
  nama_pengawas: string | null;
  status_tugas: string;
  uraian_kegiatan: string;
  tgl_mulai_tugas: string;
  tgl_selesai_tugas: string;
  kec_id: string | null;
  nama_kec: string | null;
  desa_id: string | null;
  nama_desa: string | null;
  max_perjadin: number;
  sudah_st: boolean;
}
interface UserOpsi {
  user_id: string;
  nama_lengkap: string;
  jabatan: string;
  status_pegawai: string;
}
interface Data {
  kegiatan: { tgl_mulai: string; tgl_selesai: string };
  hak: { bisaUbah: boolean; lihat_semua: boolean };
  maks_perjadin: number;
  maks_sekali: number;
  items: Item[];
  opsi: { users: UserOpsi[]; kecamatan: { kec_id: string; nama_kec: string }[]; desa: { desa_id: string; kec_id: string; nama_desa: string }[] } | null;
}
interface Form {
  status_tugas: StatusTugas;
  uraian_kegiatan: string;
  tgl_mulai_tugas: string;
  tgl_selesai_tugas: string;
  kec_id: string;
  desa_id: string;
  pengawas_id: string;
  max_perjadin: string;
}

const INPUT = "rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500";
const BTN = "rounded-md px-3 py-1.5 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-50";

function formatTgl(a: string, b: string): string {
  const f = (s: string) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
    return m ? `${Number(m[3])}/${Number(m[2])}/${m[1]}` : "-";
  };
  return a === b ? f(a) : `${f(a)} – ${f(b)}`;
}

/** `bisaUbah` (opsional, dari server lewat halaman detail) dikunci DAN dengan `data.hak.bisaUbah` (P5.3g: Viewer hanya-lihat). */
export default function PenugasanPanel({ kegiatanId, onUbah, bisaUbah: bisaUbahInduk = true, versi = 0 }: { kegiatanId: string; onUbah: () => void; bisaUbah?: boolean; versi?: number }) {
  const url = `/api/kegiatan/${kegiatanId}/penugasan`;
  const [data, setData] = useState<Data | null>(null);
  const [galatMuat, setGalatMuat] = useState<string | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [editId, setEditId] = useState<string | null>(null); // null = tambah
  const [pilihPetugas, setPilihPetugas] = useState<string[]>([]);
  const [cariPetugas, setCariPetugas] = useState("");
  const [cariPengawas, setCariPengawas] = useState("");
  const [centang, setCentang] = useState<string[]>([]);
  const [pengawasMassal, setPengawasMassal] = useState("");
  const [proses, setProses] = useState(false);
  const [galat, setGalat] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [alokasi, setAlokasi] = useState(false);
  const [disentuh, setDisentuh] = useState<string[]>([]); // kolom yang diketik manual
  const [ubahPml, setUbahPml] = useState<Partial<Isian>>({});
  const [terapkan, setTerapkan] = useState(false);

  const muat = useCallback(async () => {
    try {
      const res = await fetch(url, { cache: "no-store" });
      const json = (await res.json().catch(() => null)) as (Data & { error?: string }) | null;
      if (!res.ok || !json) {
        setGalatMuat(json?.error ?? "Gagal memuat penugasan.");
        return;
      }
      setGalatMuat(null);
      setData(json);
      setCentang((c) => c.filter((id) => json.items.some((i) => i.tugas_id === id)));
    } catch {
      setGalatMuat("Gagal terhubung ke server.");
    }
  }, [url]);

  useEffect(() => {
    void muat();
  }, [muat, versi]);

  async function kirim(method: string, body: unknown, target = url): Promise<{ ok: boolean; json: Record<string, unknown> | null }> {
    setProses(true);
    setGalat(null);
    setInfo(null);
    try {
      const res = await fetch(target, {
        method,
        headers: { "Content-Type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const json = (await res.json().catch(() => null)) as Record<string, unknown> | null;
      if (!res.ok || !json?.ok) {
        setGalat(String(json?.error ?? "Permintaan gagal."));
        return { ok: false, json };
      }
      await muat();
      onUbah();
      return { ok: true, json };
    } catch {
      setGalat("Gagal terhubung ke server.");
      return { ok: false, json: null };
    } finally {
      setProses(false);
    }
  }

  if (galatMuat) return <p className="mt-3 rounded border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{galatMuat}</p>;
  if (!data) return <div className="mt-3 h-24 animate-pulse rounded-lg border border-gray-200 bg-white shadow-sm" />;

  const { opsi } = data;
  const bisaUbah = bisaUbahInduk && data.hak.bisaUbah;
  const sudahDitugaskan = new Set(data.items.map((i) => i.user_id));

  function bukaTambah() {
    setEditId(null);
    setPilihPetugas([]);
    setCariPetugas("");
    setCariPengawas("");
    setGalat(null);
    setInfo(null);
    setDisentuh([]);
    setUbahPml({});
    setForm({
      status_tugas: "PENDATAAN",
      ...isianBawaan(data!.items, "PENDATAAN", data!.kegiatan.tgl_mulai, data!.kegiatan.tgl_selesai),
      kec_id: "",
      desa_id: "",
      pengawas_id: "",
    });
  }

  function bukaUbah(i: Item) {
    setEditId(i.tugas_id);
    setUbahPml({});
    setTerapkan(false);
    setCariPengawas("");
    setGalat(null);
    setInfo(null);
    setForm({
      status_tugas: (STATUS_TUGAS as readonly string[]).includes(i.status_tugas) ? (i.status_tugas as StatusTugas) : "PENDATAAN",
      uraian_kegiatan: i.uraian_kegiatan,
      tgl_mulai_tugas: i.tgl_mulai_tugas,
      tgl_selesai_tugas: i.tgl_selesai_tugas,
      kec_id: i.kec_id ?? "",
      desa_id: i.desa_id ?? "",
      pengawas_id: i.pengawas_id ?? "",
      max_perjadin: String(i.max_perjadin),
    });
  }

  async function simpan() {
    if (!form) return;
    const bidang = { ...form, pengawas: pmlIsian };
    const lamaEdit = data!.items.find((i) => i.tugas_id === editId);
    const berubah =
      terapkan && lamaEdit && lamaEdit.status_tugas === form.status_tugas
        ? (["uraian_kegiatan", "tgl_mulai_tugas", "tgl_selesai_tugas", "max_perjadin"] as const).filter((k) => String(lamaEdit[k]) !== form[k])
        : [];
    const r = editId
      ? await kirim("PUT", { tugas_id: editId, ...bidang, terapkan_semua: berubah })
      : await kirim("POST", { user_ids: pilihPetugas, ...bidang });
    if (r.ok) {
      const w = Array.isArray(r.json?.peringatan) ? (r.json?.peringatan as string[]) : [];
      setInfo(editId ? `Penugasan diperbarui${Number(r.json?.diterapkan) ? `, juga diterapkan ke ${r.json?.diterapkan} lainnya` : ""}. ${w.join(" ")}`.trim() : `${String(r.json?.dibuat ?? "")} penugasan dibuat.`);
      setForm(null);
      setEditId(null);
    }
  }

  async function hapus(i: Item) {
    if (!window.confirm(`Hapus penugasan ${i.nama_petugas}?`)) return;
    const r = await kirim("DELETE", undefined, `${url}?tugas_id=${i.tugas_id}`);
    if (r.ok) setInfo("Penugasan dihapus.");
  }

  async function terapkanPengawas() {
    const r = await kirim("PATCH", { tugas_ids: centang, pengawas_id: pengawasMassal || null, pengawas: pmlIsian });
    if (r.ok) {
      setInfo(`Pengawas diatur untuk ${String(r.json?.diubah ?? "")} penugasan.`);
      setCentang([]);
    }
  }

  const kata = cariPetugas.trim().toLowerCase();
  const petugasTersaring = (opsi?.users ?? [])
    .filter((u) => !kata || u.nama_lengkap.toLowerCase().includes(kata) || u.jabatan.toLowerCase().includes(kata))
    .slice(0, 100);
  const kataP = cariPengawas.trim().toLowerCase();
  const pengawasPilihan = (opsi?.users ?? []).filter((u) => u.user_id === form?.pengawas_id || !kataP || u.nama_lengkap.toLowerCase().includes(kataP));
  const desaPilihan = (opsi?.desa ?? []).filter((d) => d.kec_id === form?.kec_id);
  const itemEdit = editId ? data.items.find((i) => i.tugas_id === editId) : null;

  // AL.3/AL.6 — satu orang satu peran; server memeriksa ulang.
  const statusDari = new Map(data.items.map((i) => [i.user_id, i.status_tugas]));
  const sudahPml = new Set(data.items.flatMap((i) => (i.pengawas_id && i.pengawas_id !== i.user_id ? [i.pengawas_id] : [])));
  const bolehPml = (u: string) => (statusDari.get(u) ?? "PENGAWASAN") === "PENGAWASAN";
  // AL.8 — tiap penugasan masuk tepat satu kelompok. Kunci "~" = bukan kelompok PML.
  const kelompok = new Map<string, { nama: string; items: Item[] }>();
  for (const i of data.items) {
    const [kunci, nama] =
      i.status_tugas === "PENGAWASAN"
        ? [i.user_id, i.nama_petugas]
        : i.status_tugas === "SUPERVISI"
          ? ["~2", "Supervisor"]
          : i.pengawas_id
            ? [i.pengawas_id, i.nama_pengawas ?? "-"]
            : ["~1", "Pencacah tanpa PML"];
    const g = kelompok.get(kunci) ?? { nama, items: [] };
    // Baris PML sendiri di urutan pertama kelompoknya.
    if (i.user_id === kunci) g.items.unshift(i);
    else g.items.push(i);
    kelompok.set(kunci, g);
  }
  const grup = Array.from(kelompok, ([kunci, g]) => ({ kunci, ...g })).sort((a, b) => {
    const urutA = a.kunci.startsWith("~") ? a.kunci : "";
    const urutB = b.kunci.startsWith("~") ? b.kunci : "";
    return urutA.localeCompare(urutB) || a.nama.localeCompare(b.nama, "id");
  });

  const bawaan = (status: string) => isianBawaan(data.items, status, data.kegiatan.tgl_mulai, data.kegiatan.tgl_selesai);
  const pmlIsian: Isian = { ...bawaan("PENGAWASAN"), ...ubahPml };
  const pmlBaruForm = !!form && form.status_tugas === "PENDATAAN" && !!form.pengawas_id && !statusDari.has(form.pengawas_id);
  const pmlBaruMassal = !!pengawasMassal && !statusDari.has(pengawasMassal);

  function gantiStatus(status: StatusTugas) {
    if (!form) return;
    // Tambah: isian mengikuti status baru, kecuali yang sudah diketik manual.
    const otomatis = editId ? [] : Object.entries(bawaan(status)).filter(([k]) => !disentuh.includes(k));
    setForm({ ...form, ...Object.fromEntries(otomatis), status_tugas: status });
  }
  function ubahIsian(u: Partial<Isian>) {
    setForm((f) => (f ? { ...f, ...u } : f));
    setDisentuh((d) => [...d, ...Object.keys(u)]);
  }
  const centangBukanPencacah = data.items.some((i) => centang.includes(i.tugas_id) && i.status_tugas !== "PENDATAAN");
  const peringatan = (i: Item): string[] => {
    const w: string[] = [];
    if (i.status_tugas === "PENDATAAN") {
      if (!i.pengawas_id) w.push("Belum ada pengawas");
      else if (!bolehPml(i.pengawas_id)) w.push("Pengawasnya bukan berstatus Pengawas");
    } else if (i.pengawas_id) w.push("Seharusnya tanpa pengawas");
    if (i.status_tugas !== "PENGAWASAN" && sudahPml.has(i.user_id)) w.push("Juga menjadi PML");
    return w;
  };

  const selectPengawas = (nilai: string, setNilai: (v: string) => void, daftar: UserOpsi[], kecuali: string[]) => (
    <select value={nilai} onChange={(e) => setNilai(e.target.value)} className={`${INPUT} w-full max-w-xs`}>
      <option value="">— pilih pengawas —</option>
      {daftar
        .filter((u) => u.user_id === nilai || (bolehPml(u.user_id) && !kecuali.includes(u.user_id)))
        // Yang sudah berstatus Pengawas di urutan atas.
        .sort((a, b) => Number(statusDari.has(b.user_id)) - Number(statusDari.has(a.user_id)))
        .slice(0, 100)
        .map((u) => (
          <option key={u.user_id} value={u.user_id}>
            {u.nama_lengkap}
            {statusDari.has(u.user_id) ? "" : " (belum bertugas)"}
          </option>
        ))}
    </select>
  );

  /** `ppl` terisi = baris PML sebagai judul kelompok. */
  const barisTugas = (i: Item, ppl: number | null) => (
                <tr key={i.tugas_id} className={`align-top ${ppl === null ? "border-b border-gray-100" : "border-b border-t-2 border-b-blue-200 border-t-blue-600 bg-blue-100"}`}>
                  {bisaUbah && (
                    <td className="py-2 pl-2">
                      <input
                        type="checkbox"
                        aria-label={`Pilih ${i.nama_petugas}`}
                        checked={centang.includes(i.tugas_id)}
                        onChange={() => setCentang((c) => (c.includes(i.tugas_id) ? c.filter((x) => x !== i.tugas_id) : [...c, i.tugas_id]))}
                      />
                    </td>
                  )}
                  <td className="py-2 pr-2">
                    <div className={ppl === null ? "font-medium text-gray-900" : "font-semibold text-blue-900"}>
                      {ppl === null ? i.nama_petugas : `PML: ${i.nama_petugas}`}
                      {ppl !== null && <span className="ml-2 rounded bg-blue-600 px-1.5 py-0.5 text-xs font-medium text-white">{ppl} PPL</span>}
                    </div>
                    {i.jabatan && i.jabatan !== "-" && <div className="text-xs text-gray-500">{i.jabatan}</div>}
                  </td>
                  <td className="py-2 pr-2">
                    <span className={`rounded ${ppl === null ? "bg-blue-50" : "bg-white"} px-1.5 py-0.5 text-xs font-medium text-blue-700`}>{NAMA_STATUS_TUGAS[i.status_tugas as StatusTugas] ?? i.status_tugas}</span>
                    <div className="mt-1 max-w-xs text-xs text-gray-600">{i.uraian_kegiatan}</div>
                    {bisaUbah && peringatan(i).map((w) => <div key={w} className="mt-0.5 text-xs text-amber-700">{w}</div>)}
                    {data.hak.lihat_semua && bedaDari(data.items, i).length > 0 && (
                      <span className="mt-0.5 inline-block rounded bg-amber-50 px-1.5 py-0.5 text-xs text-amber-800">beda: {bedaDari(data.items, i).join(", ")}</span>
                    )}
                    {i.sudah_st && <div className="mt-0.5 text-xs text-green-700">Sudah ada ST</div>}
                  </td>
                  <td className="whitespace-nowrap py-2 pr-2 text-xs text-gray-700">{formatTgl(i.tgl_mulai_tugas, i.tgl_selesai_tugas)}</td>
                  <td className="py-2 pr-2 text-xs text-gray-700">{[i.nama_desa, i.nama_kec].filter(Boolean).join(", ") || "-"}</td>
                  <td className="py-2 pr-2 text-right text-xs text-gray-700">{i.max_perjadin}</td>
                  {bisaUbah && (
                    <td className="whitespace-nowrap py-2 pr-2 text-right text-xs">
                      <button type="button" disabled={proses} onClick={() => bukaUbah(i)} className="text-blue-700 hover:underline disabled:opacity-50">
                        Ubah
                      </button>
                      {" · "}
                      <button type="button" disabled={proses} onClick={() => void hapus(i)} className="text-red-700 hover:underline disabled:opacity-50">
                        Hapus
                      </button>
                    </td>
                  )}
                </tr>
  );

  return (
    <div className="mt-3 rounded-lg border border-gray-200 bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-gray-900">Penugasan Petugas</h2>
          <p className="mt-0.5 text-xs text-gray-500">
            {data.items.length} penugasan{!data.hak.lihat_semua ? " (hanya yang terkait Anda)" : ""}. Satu petugas satu penugasan per kegiatan.
          </p>
        </div>
        {bisaUbah && !form && !alokasi && (
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => { setGalat(null); setInfo(null); setAlokasi(true); }} className={`${BTN} bg-blue-600 text-white hover:bg-blue-700`}>
              Alokasi PML–PPL
            </button>
            <button type="button" onClick={bukaTambah} className={`${BTN} border border-gray-300 text-gray-700 hover:bg-gray-50`}>
              + Tambah penugasan
            </button>
          </div>
        )}
      </div>

      {galat && <p className="mt-3 rounded border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{galat}</p>}
      {info && <p className="mt-3 rounded border border-green-200 bg-green-50 px-3 py-2 text-xs text-green-800">{info}</p>}

      {bisaUbah && alokasi && opsi && (
        <AlokasiForm
          kegiatanId={kegiatanId}
          users={opsi.users}
          items={data.items}
          kecamatan={opsi.kecamatan}
          desa={opsi.desa}
          tglMulai={data.kegiatan.tgl_mulai}
          tglSelesai={data.kegiatan.tgl_selesai}
          maksPerjadin={data.maks_perjadin}
          maksSekali={data.maks_sekali}
          proses={proses}
          onBatal={() => setAlokasi(false)}
          onSimpan={async (body) => {
            const r = await kirim("POST", body);
            if (!r.ok) return;
            const w = Array.isArray(r.json?.peringatan) ? (r.json.peringatan as string[]).join(" ") : "";
            setInfo(`Alokasi disimpan: ${r.json?.dibuat} PPL baru, ${r.json?.dipasangkan} PPL lama diberi PML, ${r.json?.pml_dibuat} penugasan PML baru. ${w}`.trim());
            setAlokasi(false);
          }}
        />
      )}

      {bisaUbah && form && opsi && (
        <div className="mt-3 rounded-lg border border-blue-200 bg-blue-50/40 p-3">
          <h3 className="text-sm font-semibold text-gray-900">{editId ? `Ubah penugasan: ${itemEdit?.nama_petugas ?? ""}` : "Tambah penugasan"}</h3>

          {!editId && (
            <div className="mt-2">
              <div className="mb-1 flex flex-wrap items-center gap-2 text-xs">
                <span className="font-medium text-gray-700">
                  {pilihPetugas.length} petugas dipilih (maks {data.maks_sekali})
                </span>
                <button type="button" onClick={() => setPilihPetugas([])} className="text-gray-600 hover:underline">
                  Kosongkan
                </button>
              </div>
              <input value={cariPetugas} onChange={(e) => setCariPetugas(e.target.value)} placeholder="Cari nama atau jabatan…" className={`${INPUT} mb-2 w-full max-w-xs`} />
              <div className="max-h-48 overflow-y-auto rounded-lg border border-gray-200 bg-white">
                {petugasTersaring.map((u) => {
                  const kunciPml = form.status_tugas !== "PENGAWASAN" && sudahPml.has(u.user_id);
                  const ditugaskan = sudahDitugaskan.has(u.user_id) || kunciPml;
                  return (
                    <label key={u.user_id} className={`flex items-center gap-2 px-3 py-1.5 text-sm ${ditugaskan ? "opacity-50" : "cursor-pointer hover:bg-gray-50"}`}>
                      <input
                        type="checkbox"
                        disabled={ditugaskan}
                        checked={pilihPetugas.includes(u.user_id)}
                        onChange={() => setPilihPetugas((p) => (p.includes(u.user_id) ? p.filter((x) => x !== u.user_id) : [...p, u.user_id]))}
                      />
                      <span className="min-w-0 flex-1 truncate">{u.nama_lengkap}</span>
                      <span className="truncate text-xs text-gray-400">{ditugaskan ? (kunciPml ? "sudah PML" : "sudah ditugaskan") : [u.jabatan, u.status_pegawai].filter((x) => x && x !== "-").join(" · ")}</span>
                    </label>
                  );
                })}
                {petugasTersaring.length === 0 && <p className="px-3 py-2 text-xs text-gray-500">Tidak ada petugas yang cocok.</p>}
              </div>
            </div>
          )}

          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <label className="text-xs font-medium text-gray-700">
              Status tugas
              <select value={form.status_tugas} onChange={(e) => gantiStatus(e.target.value as StatusTugas)} className={`${INPUT} mt-1 block w-full`}>
                {STATUS_TUGAS.map((s) => (
                  <option key={s} value={s}>
                    {NAMA_STATUS_TUGAS[s]}
                  </option>
                ))}
              </select>
            </label>
            <div className="sm:col-span-2">
              <BlokIsian nilai={form} maks={data.maks_perjadin} onUbah={ubahIsian} />
            </div>
            <label className="text-xs font-medium text-gray-700">
              Kecamatan (opsional)
              <select value={form.kec_id} onChange={(e) => setForm({ ...form, kec_id: e.target.value, desa_id: "" })} className={`${INPUT} mt-1 block w-full`}>
                <option value="">— tidak ditentukan —</option>
                {opsi.kecamatan.map((k) => (
                  <option key={k.kec_id} value={k.kec_id}>
                    {k.nama_kec}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-xs font-medium text-gray-700">
              Desa (opsional)
              <select value={form.desa_id} onChange={(e) => setForm({ ...form, desa_id: e.target.value })} disabled={!form.kec_id} className={`${INPUT} mt-1 block w-full disabled:bg-gray-100`}>
                <option value="">— tidak ditentukan —</option>
                {desaPilihan.map((d) => (
                  <option key={d.desa_id} value={d.desa_id}>
                    {d.nama_desa}
                  </option>
                ))}
              </select>
            </label>
            {form.status_tugas === "PENDATAAN" && (
              <div className="text-xs font-medium text-gray-700 sm:col-span-2">
                Pengawas (wajib)
                <input value={cariPengawas} onChange={(e) => setCariPengawas(e.target.value)} placeholder="Cari nama pengawas…" className={`${INPUT} mb-1 mt-1 block w-full max-w-xs`} />
                {selectPengawas(form.pengawas_id, (v) => setForm({ ...form, pengawas_id: v }), pengawasPilihan, editId ? [itemEdit?.user_id ?? ""] : pilihPetugas)}
                {pmlBaruForm && (
                  <div className="mt-3 rounded-lg border border-gray-200 bg-white p-3">
                    <BlokIsian judul="Penugasan Pengawas untuk orang ini (dibuat otomatis)" nilai={pmlIsian} maks={data.maks_perjadin} onUbah={(u) => setUbahPml((l) => ({ ...l, ...u }))} />
                  </div>
                )}
              </div>
            )}
          </div>

          {editId && itemEdit?.status_tugas === form.status_tugas && (
            <label className="mt-3 flex items-start gap-2 text-xs text-gray-700">
              <input type="checkbox" checked={terapkan} onChange={(e) => setTerapkan(e.target.checked)} />
              <span>Terapkan juga ke semua {NAMA_STATUS_TUGAS[form.status_tugas]}. Hanya uraian, tanggal, dan maks. perjadin yang Anda ubah.</span>
            </label>
          )}

          <div className="mt-3 flex gap-2">
            <button type="button" disabled={proses || (!editId && pilihPetugas.length === 0) || (form.status_tugas === "PENDATAAN" && !form.pengawas_id) || !isianLengkap(form) || (pmlBaruForm && !isianLengkap(pmlIsian))} onClick={() => void simpan()} className={`${BTN} bg-blue-600 text-white hover:bg-blue-700`}>
              {proses ? "Menyimpan…" : editId ? "Simpan perubahan" : `Simpan${pilihPetugas.length ? ` (${pilihPetugas.length})` : ""}`}
            </button>
            <button type="button" disabled={proses} onClick={() => { setForm(null); setEditId(null); }} className={`${BTN} border border-gray-300 text-gray-700 hover:bg-gray-50`}>
              Batal
            </button>
          </div>
        </div>
      )}

      {bisaUbah && opsi && centang.length > 0 && (
        <div className="mt-3 flex flex-wrap items-end gap-2 rounded-lg border border-gray-200 bg-gray-50 p-3 text-xs">
          <span className="font-medium text-gray-700">{centang.length} dipilih — atur pengawas:</span>
          <input value={cariPengawas} onChange={(e) => setCariPengawas(e.target.value)} placeholder="Cari pengawas…" className={`${INPUT} w-40`} />
          {selectPengawas(
            pengawasMassal,
            setPengawasMassal,
            opsi.users.filter((u) => u.user_id === pengawasMassal || !cariPengawas.trim() || u.nama_lengkap.toLowerCase().includes(cariPengawas.trim().toLowerCase())),
            data.items.filter((i) => centang.includes(i.tugas_id)).map((i) => i.user_id),
          )}
          {centangBukanPencacah && <span className="text-red-700">Pilih Pencacah saja.</span>}
          <button type="button" disabled={proses || !pengawasMassal || centangBukanPencacah || (pmlBaruMassal && !isianLengkap(pmlIsian))} onClick={() => void terapkanPengawas()} className={`${BTN} bg-blue-600 text-white hover:bg-blue-700`}>
            Terapkan
          </button>
          <button type="button" onClick={() => setCentang([])} className="text-gray-600 hover:underline">
            Batal pilih
          </button>
          {pmlBaruMassal && (
            <div className="w-full rounded-lg border border-gray-200 bg-white p-3">
              <BlokIsian judul="Penugasan Pengawas untuk orang ini (dibuat otomatis)" nilai={pmlIsian} maks={data.maks_perjadin} onUbah={(u) => setUbahPml((l) => ({ ...l, ...u }))} />
            </div>
          )}
        </div>
      )}

      {data.items.length === 0 ? (
        <p className="mt-3 text-sm text-gray-500">Belum ada penugasan.</p>
      ) : (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead>
              <tr className="border-b border-gray-200 text-xs text-gray-500">
                {bisaUbah && (
                  <th className="w-8 py-2">
                    <input
                      type="checkbox"
                      aria-label="Pilih semua"
                      checked={centang.length === data.items.length}
                      onChange={(e) => setCentang(e.target.checked ? data.items.map((i) => i.tugas_id) : [])}
                    />
                  </th>
                )}
                <th className="py-2 pr-2">Petugas</th>
                <th className="py-2 pr-2">Tugas</th>
                <th className="py-2 pr-2">Tanggal</th>
                <th className="py-2 pr-2">Wilayah</th>
                <th className="py-2 pr-2 text-right">Perjadin</th>
                {bisaUbah && <th className="py-2" />}
              </tr>
            </thead>
            {grup.map((g) => {
              // Baris penugasan PML menjadi judul kelompoknya, jadi tidak diulang di daftar PPL.
              const kepala = g.items[0]?.user_id === g.kunci && g.items[0].status_tugas === "PENGAWASAN" ? g.items[0] : null;
              const anggota = kepala ? g.items.slice(1) : g.items;
              const bukanPml = g.kunci.startsWith("~");
              const jumlahPpl = g.items.filter((i) => i.status_tugas === "PENDATAAN").length;
              return (
                <tbody key={g.kunci}>
                  {kepala ? (
                    barisTugas(kepala, jumlahPpl)
                  ) : (
                    <tr className="border-b border-t-2 border-b-blue-200 border-t-blue-600 bg-blue-100">
                      <th colSpan={bisaUbah ? 7 : 5} scope="rowgroup" className="px-2 py-2 text-left text-sm font-semibold text-blue-900">
                        {bukanPml ? g.nama : `PML: ${g.nama}`}
                        <span className="ml-2 text-xs font-normal text-blue-800">{bukanPml ? `${g.items.length} orang` : `${jumlahPpl} PPL`}</span>
                      </th>
                    </tr>
                  )}
                  {anggota.map((i) => barisTugas(i, null))}
                </tbody>
              );
            })}
          </table>
        </div>
      )}
    </div>
  );
}
