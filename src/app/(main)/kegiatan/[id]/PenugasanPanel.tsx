"use client";

import { KeadaanKosong } from "@/components/ui";
import { useCallback, useEffect, useRef, useState } from "react";
import AlokasiForm from "./AlokasiForm";
import { Fragment } from "react";
import PilihOrang, { namaKelompok, urutPegawai } from "./PilihOrang";
import { namaKembar } from "@/lib/domisili";
import MenuAksi, { klikBaris, type Aksi } from "@/components/MenuAksi";
import { IkonTambah, IkonUbah } from "@/components/ikon";
import { konfirmasi, Sibuk, Skeleton, TombolProses, toast } from "@/components/umpan-balik";
import { TranslokAktif, BlokIsian, LipatIsian, tglSingkat, bedaDari, isianBawaan, isianLengkap, type Isian } from "./isian-tugas";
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
  domisili?: string | null;
}
interface UserOpsi {
  user_id: string;
  nama_lengkap: string;
  jabatan: string;
  status_pegawai: string;
  domisili?: string | null;
}
interface Data {
  kegiatan: { tgl_mulai: string; tgl_selesai: string };
  hak: { bisaUbah: boolean; lihat_semua: boolean };
  maks_perjadin: number;
  maks_sekali: number;
  items: Item[];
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

const INPUT = "rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500";

/** `bisaUbah` (opsional, dari server lewat halaman detail) dikunci DAN dengan `data.hak.bisaUbah` (P5.3g: Viewer hanya-lihat). */
export default function PenugasanPanel({ kegiatanId, onUbah, bisaUbah: bisaUbahInduk = true, versi = 0, adaTranslok = true }: { adaTranslok?: boolean; kegiatanId: string; onUbah: () => void; bisaUbah?: boolean; versi?: number }) {
  const url = `/api/kegiatan/${kegiatanId}/penugasan`;
  const [data, setData] = useState<Data | null>(null);
  const [galatMuat, setGalatMuat] = useState<string | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [editId, setEditId] = useState<string | null>(null); // null = tambah
  const [pilihPetugas, setPilihPetugas] = useState<string[]>([]);
  const [cariPetugas, setCariPetugas] = useState("");
  const [centang, setCentang] = useState<string[]>([]);
  const [pengawasMassal, setPengawasMassal] = useState("");
  const [proses, setProses] = useState(false);
  const setGalat = (teks: string | null) => {
    if (teks) toast(teks, { gagal: true });
  };
  const [alokasi, setAlokasi] = useState(false);
  const [disentuh, setDisentuh] = useState<string[]>([]); // kolom yang diketik manual
  const [ubahPml, setUbahPml] = useState<Partial<Isian>>({});
  const [terapkan, setTerapkan] = useState(false);

  const [cariTim, setCariTim] = useState("");
  const [tutup, setTutup] = useState<string[]>([]);
  const akar = useRef<HTMLDivElement>(null);
  const terbuka = alokasi || !!form;
  // Daftar petugas diambil saat form/bilah pindah PML dibuka, dan dibuang saat ditutup (selalu segar).
  const [opsi, setOpsi] = useState<{ users: UserOpsi[] } | null>(null);
  const [galatOpsi, setGalatOpsi] = useState<string | null>(null);
  const [ulangOpsi, setUlangOpsi] = useState(0);
  const perluOpsi = terbuka || centang.length > 0;
  useEffect(() => {
    if (!perluOpsi) return;
    let batal = false;
    void (async () => {
      try {
        const res = await fetch(`${url}?opsi=1`, { cache: "no-store" });
        const json = (await res.json().catch(() => null)) as { opsi?: { users: UserOpsi[] }; error?: string } | null;
        if (batal) return;
        if (res.ok && json?.opsi) setOpsi(json.opsi);
        else setGalatOpsi(json?.error ?? "Gagal memuat daftar petugas.");
      } catch {
        if (!batal) setGalatOpsi("Gagal terhubung ke server.");
      }
    })();
    return () => {
      batal = true;
      setOpsi(null);
      setGalatOpsi(null);
    };
  }, [perluOpsi, url, ulangOpsi]);
  // Form menggantikan daftar; pastikan terlihat.
  useEffect(() => {
    if (terbuka) akar.current?.scrollIntoView({ block: "start" });
  }, [terbuka]);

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
  if (!data) return <Skeleton />;

  const bisaUbah = bisaUbahInduk && data.hak.bisaUbah;
  const sudahDitugaskan = new Set(data.items.map((i) => i.user_id));

  function bukaTambah() {
    setEditId(null);
    setPilihPetugas([]);
    setCariPetugas("");
    setGalat(null);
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
    setGalat(null);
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
    const namaDari = (id: string) => opsi?.users.find((u) => u.user_id === id)?.nama_lengkap ?? "-";
    const dipilihNama = pilihPetugas.map(namaDari);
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
      if (editId) {
        toast(`Penugasan ${lamaEdit?.nama_petugas ?? ""} diperbarui`, {
          daftar: [...(Number(r.json?.diterapkan) ? [`Juga diterapkan ke ${r.json?.diterapkan} lainnya`] : []), ...w],
        });
      } else toast(`${dipilihNama.length} penugasan dibuat`, { daftar: dipilihNama });
      setForm(null);
      setEditId(null);
    }
  }

  async function hapus(i: Item) {
    if (!(await konfirmasi({ judul: "Hapus penugasan?", pesan: i.nama_petugas, labelYa: "Hapus", bahaya: true }))) return;
    const r = await kirim("DELETE", undefined, `${url}?tugas_id=${i.tugas_id}`);
    if (r.ok) toast(`Penugasan ${i.nama_petugas} dihapus`);
  }

  async function terapkanPengawas() {
    const orang = data!.items.filter((i) => centang.includes(i.tugas_id)).map((i) => i.nama_petugas);
    const pml = opsi?.users.find((u) => u.user_id === pengawasMassal)?.nama_lengkap ?? "-";
    const r = await kirim("PATCH", { tugas_ids: centang, pengawas_id: pengawasMassal || null, pengawas: pmlIsian });
    if (r.ok) {
      const w = Array.isArray(r.json?.peringatan) ? (r.json.peringatan as string[]) : [];
      toast(`Pengawas dipindah ke ${pml}`, { daftar: [...orang, ...w] });
      setCentang([]);
    }
  }

  const kata = cariPetugas.trim().toLowerCase();
  const petugasCocok = urutPegawai(opsi?.users ?? [])
    .filter((u) => !kata || u.nama_lengkap.toLowerCase().includes(kata) || u.jabatan.toLowerCase().includes(kata) || (u.domisili ?? "").toLowerCase().includes(kata));
  const petugasTersaring = petugasCocok.slice(0, 150);
  const kembar = namaKembar(opsi?.users ?? data.items.map((i) => ({ user_id: i.user_id, nama_lengkap: i.nama_petugas })));
  const itemEdit = editId ? data.items.find((i) => i.tugas_id === editId) : null;

  // AL.3/AL.6 — satu orang satu peran; server memeriksa ulang.
  const statusDari = new Map(data.items.map((i) => [i.user_id, i.status_tugas]));
  const sudahPml = new Set(data.items.flatMap((i) => (i.pengawas_id && i.pengawas_id !== i.user_id ? [i.pengawas_id] : [])));
  const bolehPml = (u: string) => (statusDari.get(u) ?? "PENGAWASAN") === "PENGAWASAN";
  async function batalForm() {
    if (!editId && (pilihPetugas.length || disentuh.length) && !(await konfirmasi({ judul: "Buang isian yang belum disimpan?", labelYa: "Buang", bahaya: true }))) return;
    setForm(null);
    setEditId(null);
  }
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
  const urutan = (kunci: string) => (kunci === "~1" ? 0 : kunci === "~2" ? 2 : 1);
  const grup = Array.from(kelompok, ([kunci, g]) => ({ kunci, ...g })).sort((a, b) => urutan(a.kunci) - urutan(b.kunci) || a.nama.localeCompare(b.nama, "id"));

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
    <PilihOrang
      nilai={nilai}
      onPilih={setNilai}
      kembar={kembar}
      placeholder="Ketik nama pengawas…"
      daftar={daftar
        .filter((u) => u.user_id === nilai || (bolehPml(u.user_id) && !kecuali.includes(u.user_id)))
        // Yang sudah berstatus Pengawas di urutan atas.
        .sort((a, b) => Number(statusDari.has(b.user_id)) - Number(statusDari.has(a.user_id)))
        .map((u) => ({ ...u, ket: statusDari.has(u.user_id) ? "" : "belum bertugas" }))}
    />
  );

  const q = cariTim.trim().toLowerCase();
  const cocok = (i: Item) => `${i.nama_petugas} ${i.domisili ?? ""}`.toLowerCase().includes(q);
  const grupTampil = grup.flatMap((g) => {
    const items = !q || g.nama.toLowerCase().includes(q) ? g.items : g.items.filter((i) => i.user_id === g.kunci || cocok(i));
    return !q || g.nama.toLowerCase().includes(q) || items.some(cocok) ? [{ ...g, items }] : [];
  });
  // "Semua" hanya Pencacah yang sedang tampil (hanya mereka yang bisa dipasangi PML).
  const bisaDicentang = grupTampil.flatMap((g) => g.items).filter((i) => i.status_tugas === "PENDATAAN").map((i) => i.tugas_id);
  const centangi = (id: string) => setCentang((c) => (c.includes(id) ? c.filter((x) => x !== id) : [...c, id]));

  /** Hanya yang berbeda dari kebanyakan; tanpa hak lihat semua, tanggal selalu ditampilkan. */
  const catatan = (i: Item) => {
    if (!data.hak.lihat_semua) return [tglSingkat(i.tgl_mulai_tugas, i.tgl_selesai_tugas)];
    return bedaDari(data.items, i).map((k) =>
      k === "tanggal" ? `tanggal: ${tglSingkat(i.tgl_mulai_tugas, i.tgl_selesai_tugas)}` : k === "perjadin" ? `perjadin: ${i.max_perjadin}` : `uraian: ${i.uraian_kegiatan}`,
    ).filter((x) => adaTranslok || !x.startsWith("perjadin"));
  };

  const aksiBaris = (i: Item) => {
    const aksi: Aksi[] = [];
    if (i.status_tugas === "PENDATAAN") aksi.push({ teks: i.pengawas_id ? "Pindahkan ke PML lain" : "Pasang PML", jalan: () => setCentang([i.tugas_id]) });
    aksi.push({ teks: "Hapus penugasan", nada: "bahaya", jalan: () => void hapus(i) });
    return (
      <div className="flex shrink-0 items-center gap-1">
        {i.status_tugas === "PENDATAAN" && !i.pengawas_id && (
          <button type="button" disabled={proses} onClick={() => setCentang([i.tugas_id])} className="ui-btn ui-btn-sekunder">
            Pasang PML
          </button>
        )}
        <button type="button" disabled={proses} onClick={() => bukaUbah(i)} aria-label={`Ubah penugasan ${i.nama_petugas}`} title="Ubah" className="inline-flex min-h-11 min-w-11 items-center justify-center rounded border border-slate-300 bg-white text-blue-700 hover:bg-blue-50 disabled:opacity-50 sm:min-h-8 sm:min-w-8">
          <IkonUbah />
        </button>
        <MenuAksi label={`Aksi lain untuk ${i.nama_petugas}`} sibuk={proses} aksi={aksi} />
      </div>
    );
  };

  const isiBaris = (i: Item) => (
    <>
      {bisaUbah && (
        <label className="flex min-h-11 min-w-8 cursor-pointer items-center justify-center">
          <input type="checkbox" aria-label={`Pilih ${i.nama_petugas}`} checked={centang.includes(i.tugas_id)} onChange={() => centangi(i.tugas_id)} />
        </label>
      )}
      <div className="min-w-0 flex-1 py-1">
        <span className="text-sm font-medium text-slate-900">{i.nama_petugas}</span>
        {kembar.has(i.user_id) && <span className="ml-1.5 rounded bg-amber-100 px-1 py-0.5 text-xs font-medium text-amber-800">nama sama</span>}
        {i.domisili && <span className="ml-2 text-xs text-slate-500">{i.domisili}</span>}
        {catatan(i).map((w) => <span key={w} className="block break-words text-xs text-slate-700">{w}</span>)}
        {bisaUbah && peringatan(i).filter((w) => w !== "Belum ada pengawas").map((w) => <span key={w} className="block text-xs text-amber-700">{w}</span>)}
        {i.sudah_st && <span className="block text-xs text-green-700">Sudah ada ST</span>}
      </div>
      {bisaUbah && aksiBaris(i)}
    </>
  );

  const barisOrang = (i: Item) => (
    <li key={i.tugas_id} {...(bisaUbah ? klikBaris(() => bukaUbah(i)) : {})} className={`flex items-center gap-2 px-2 ${bisaUbah ? "cursor-pointer hover:bg-blue-50 hover:shadow-[inset_4px_0_0_var(--color-blue-600)]" : ""}`}>
      {isiBaris(i)}
    </li>
  );

  const ringkasStatus = (["PENDATAAN", "PENGAWASAN"] as const)
    .filter((s) => data.items.some((i) => i.status_tugas === s))
    .map((s) => ({ s, v: bawaan(s) }));

  return (
    <TranslokAktif.Provider value={adaTranslok}>
    <div ref={akar} className="mt-3 scroll-mt-16 rounded-lg border border-slate-200 bg-white p-3 shadow-sm sm:p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-slate-900">
          Penugasan <span className="text-sm font-normal text-slate-500">{data.items.length} orang{!data.hak.lihat_semua ? " (terkait Anda)" : ""}</span>
        </h2>
        {bisaUbah && !terbuka && (
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => { setGalat(null); setCentang([]); setAlokasi(true); }} className="ui-btn ui-btn-utama">
              Alokasi PML–PPL
            </button>
            <button type="button" onClick={bukaTambah} className="ui-btn ui-btn-sekunder">
              <IkonTambah /> Tambah
            </button>
          </div>
        )}
      </div>


      {bisaUbah && perluOpsi && !opsi && (
        <div role="status" className="sticky bottom-0 z-10 mt-3 flex flex-wrap items-center gap-2 rounded-lg border border-slate-300 bg-white p-2 text-xs text-slate-600">
          <span>{galatOpsi ?? "Memuat daftar petugas…"}</span>
          {galatOpsi && (
            <button type="button" onClick={() => { setGalatOpsi(null); setUlangOpsi((n) => n + 1); }} className="ui-btn ui-btn-sekunder">
              Coba lagi
            </button>
          )}
          <button type="button" onClick={() => { setAlokasi(false); setForm(null); setEditId(null); setCentang([]); }} className="ui-btn ui-btn-sekunder">
            Batal
          </button>
        </div>
      )}

      {bisaUbah && alokasi && opsi && (
        <AlokasiForm
          kegiatanId={kegiatanId}
          users={opsi.users}
          items={data.items}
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
            const nama = new Map(opsi.users.map((u) => [u.user_id, u.nama_lengkap]));
            const grupBaru = (body.alokasi as { pengawas_id: string; user_ids: string[] }[]).filter((x) => x.user_ids.length);
            toast(`Alokasi disimpan: ${grupBaru.reduce((n, x) => n + x.user_ids.length, 0)} PPL`, {
              daftar: [...grupBaru.map((x) => `PML ${nama.get(x.pengawas_id)}: ${x.user_ids.map((u) => nama.get(u)).join(", ")}`), ...(w ? [w] : [])],
            });
            setAlokasi(false);
          }}
        />
      )}

      {bisaUbah && form && opsi && (
        <div className="mt-3 rounded-lg border border-blue-200 bg-blue-50/40 p-3">
          <h3 className="text-sm font-semibold text-slate-900">{editId ? `Ubah penugasan: ${itemEdit?.nama_petugas ?? ""}` : "Tambah penugasan"}</h3>

          {!editId && (
            <div className="mt-2">
              <div className="mb-1 flex flex-wrap items-center gap-2 text-xs">
                <span className="font-medium text-slate-700">
                  {pilihPetugas.length} petugas dipilih (maks {data.maks_sekali})
                </span>
                <button type="button" onClick={() => setPilihPetugas([])} className="text-slate-600 hover:underline inline-flex min-h-11 items-center sm:min-h-8">
                  Kosongkan
                </button>
              </div>
              <input value={cariPetugas} onChange={(e) => setCariPetugas(e.target.value)} placeholder="Cari nama, jabatan, desa, kecamatan…" className={`${INPUT} mb-2 w-full max-w-xs`} />
              <div className="max-h-48 overflow-y-auto rounded-lg border border-slate-200 bg-white">
                {petugasTersaring.map((u, n) => {
                  const kunciPml = form.status_tugas !== "PENGAWASAN" && sudahPml.has(u.user_id);
                  const ditugaskan = sudahDitugaskan.has(u.user_id) || kunciPml;
                  return (
                    <Fragment key={u.user_id}>{(n === 0 || namaKelompok(petugasTersaring[n - 1].status_pegawai) !== namaKelompok(u.status_pegawai)) && <p className="bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">{namaKelompok(u.status_pegawai)}</p>}<label className={`flex items-center gap-2 px-3 py-1.5 text-sm ${ditugaskan ? "opacity-50" : "cursor-pointer hover:bg-slate-50"}`}>
                      <input
                        type="checkbox"
                        disabled={ditugaskan}
                        checked={pilihPetugas.includes(u.user_id)}
                        onChange={() => setPilihPetugas((p) => (p.includes(u.user_id) ? p.filter((x) => x !== u.user_id) : [...p, u.user_id]))}
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate">
                          {u.nama_lengkap}
                          {kembar.has(u.user_id) && <span className="ml-1.5 rounded bg-amber-100 px-1 py-0.5 text-xs font-medium text-amber-800">nama sama</span>}
                        </span>
                        {u.domisili && <span className="block truncate text-xs text-slate-500">{u.domisili}</span>}
                      </span>
                      <span className="truncate text-xs text-slate-400">{ditugaskan ? (kunciPml ? "sudah PML" : "sudah ditugaskan") : [u.jabatan, u.status_pegawai].filter((x) => x && x !== "-").join(" · ")}</span>
                    </label></Fragment>
                  );
                })}
                {petugasCocok.length > petugasTersaring.length && <p className="px-3 py-2 text-xs text-slate-600">{petugasCocok.length - petugasTersaring.length} lainnya: ketik untuk mempersempit.</p>}
                {petugasTersaring.length === 0 && <p className="px-3 py-2 text-xs text-slate-500">Tidak ada petugas yang cocok.</p>}
              </div>
            </div>
          )}

          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <label className="text-xs font-medium text-slate-700">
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
              {editId ? <BlokIsian nilai={form} maks={data.maks_perjadin} onUbah={ubahIsian} /> : <LipatIsian judul="Isian" nilai={form} maks={data.maks_perjadin} onUbah={ubahIsian} />}
            </div>
            {form.status_tugas === "PENDATAAN" && (
              <div className="text-xs font-medium text-slate-700 sm:col-span-2">
                Pengawas (wajib)
                {selectPengawas(form.pengawas_id, (v) => setForm({ ...form, pengawas_id: v }), opsi.users, editId ? [itemEdit?.user_id ?? ""] : pilihPetugas)}
                {pmlBaruForm && (
                  <div className="mt-2">
                    <LipatIsian judul="Isian PML baru" nilai={pmlIsian} maks={data.maks_perjadin} onUbah={(u) => setUbahPml((l) => ({ ...l, ...u }))} />
                  </div>
                )}
              </div>
            )}
          </div>

          {editId && itemEdit?.status_tugas === form.status_tugas && (
            <label className="mt-3 flex items-start gap-2 text-xs text-slate-700">
              <input type="checkbox" checked={terapkan} onChange={(e) => setTerapkan(e.target.checked)} />
              <span>Terapkan juga ke semua {NAMA_STATUS_TUGAS[form.status_tugas]}. Hanya uraian, tanggal{adaTranslok ? ", dan maks. perjadin" : ""} yang Anda ubah.</span>
            </label>
          )}

          <div className="sticky bottom-0 z-10 -mx-3 -mb-3 mt-3 flex flex-wrap justify-end gap-2 rounded-b-lg border-t border-blue-200 bg-white px-3 py-2">
            <button type="button" disabled={proses || (!editId && pilihPetugas.length === 0) || (form.status_tugas === "PENDATAAN" && !form.pengawas_id) || !isianLengkap(form) || (pmlBaruForm && !isianLengkap(pmlIsian))} onClick={() => void simpan()} className="ui-btn ui-btn-utama">
              {proses ? <Sibuk>Menyimpan…</Sibuk> : editId ? "Simpan perubahan" : `Simpan${pilihPetugas.length ? ` (${pilihPetugas.length})` : ""}`}
            </button>
            <button type="button" disabled={proses} onClick={() => void batalForm()} className="ui-btn ui-btn-sekunder">
              Batal
            </button>
          </div>
        </div>
      )}

      {!terbuka && (data.items.length === 0 ? (
        <div className="mt-3"><KeadaanKosong>Belum ada penugasan.</KeadaanKosong></div>
      ) : (
        <>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {bisaUbah && (
              <label className="flex min-h-11 items-center gap-1.5 px-2 text-xs text-slate-600">
                <input type="checkbox" checked={bisaDicentang.length > 0 && centang.length === bisaDicentang.length && bisaDicentang.every((id) => centang.includes(id))} disabled={bisaDicentang.length === 0} onChange={(e) => setCentang(e.target.checked ? bisaDicentang : [])} />
                Semua Pencacah
              </label>
            )}
            <input value={cariTim} onChange={(e) => setCariTim(e.target.value)} aria-label="Cari petugas" placeholder="Cari nama atau desa…" className={`${INPUT} min-w-0 flex-1 sm:max-w-xs`} />
            <button type="button" onClick={() => setTutup(tutup.length ? [] : grup.map((g) => g.kunci))} className="min-h-11 text-xs font-medium text-blue-700 hover:underline sm:min-h-8">
              {tutup.length ? "Buka semua" : "Tutup semua"}
            </button>
          </div>
          {data.hak.lihat_semua && ringkasStatus.map(({ s, v }) => (
            <details key={s} className="mt-1 text-xs text-slate-600">
              <summary className="cursor-pointer py-1">
                {NAMA_STATUS_TUGAS[s]}: {tglSingkat(v.tgl_mulai_tugas, v.tgl_selesai_tugas)}
                {adaTranslok ? ` · ${v.max_perjadin} perjadin` : ""} · uraian
              </summary>
              <p className="pl-4">{v.uraian_kegiatan}</p>
            </details>
          ))}

          <div className="mt-2 space-y-2">
            {grupTampil.map((g) => {
              const kepala = g.items[0]?.user_id === g.kunci && g.items[0].status_tugas === "PENGAWASAN" ? g.items[0] : null;
              const anggota = kepala ? g.items.slice(1) : g.items;
              const bukaGrup = !!q || !tutup.includes(g.kunci);
              const tanpa = g.kunci === "~1";
              const jumlah = g.kunci.startsWith("~") ? `${anggota.length} orang` : `PML · ${anggota.filter((i) => i.status_tugas === "PENDATAAN").length} PPL`;
              return (
                <div key={g.kunci} className={`rounded-lg border ${tanpa ? "border-amber-300" : "border-slate-200"}`}>
                  <div {...(kepala && bisaUbah ? klikBaris(() => bukaUbah(kepala)) : {})} className={`flex items-center gap-2 px-2 ${tanpa ? "bg-amber-50" : "bg-blue-50"} rounded-t-lg ${kepala && bisaUbah ? "cursor-pointer hover:shadow-[inset_4px_0_0_var(--color-blue-600)]" : ""}`}>
                    <button type="button" aria-expanded={bukaGrup} aria-label={`${bukaGrup ? "Tutup" : "Buka"} ${g.nama}`} onClick={() => setTutup((l) => (l.includes(g.kunci) ? l.filter((x) => x !== g.kunci) : [...l, g.kunci]))} className="min-h-11 min-w-8 shrink-0 text-slate-600">
                      {bukaGrup ? "▾" : "▸"}
                    </button>
                    {kepala ? isiBaris(kepala) : <span className="min-h-11 flex-1 content-center text-sm font-semibold text-slate-900">{tanpa ? "Tanpa PML" : g.nama}</span>}
                    <span className={`shrink-0 text-xs font-medium ${tanpa ? "text-amber-800" : "text-blue-800"}`}>{jumlah}</span>
                  </div>
                  {bukaGrup && anggota.length > 0 && <ul className="divide-y divide-slate-100">{anggota.map(barisOrang)}</ul>}
                </div>
              );
            })}
            {grupTampil.length === 0 && <p className="text-sm text-slate-500">Tidak ada yang cocok.</p>}
          </div>
        </>
      ))}

      {bisaUbah && opsi && !terbuka && centang.length > 0 && (
        <div className="sticky bottom-0 z-10 mt-3 flex flex-wrap items-center gap-2 rounded-lg border border-blue-300 bg-white p-2 text-xs shadow-lg">
          <span className="font-medium text-slate-700">
            {centang.length === 1 ? data.items.find((i) => i.tugas_id === centang[0])?.nama_petugas : `${centang.length} dipilih`}
          </span>
          <div className="min-w-0 flex-1 basis-56">
            <PilihOrang
              keAtas
              nilai={pengawasMassal}
              onPilih={setPengawasMassal}
              kembar={kembar}
              placeholder="Ketik nama PML tujuan…"
              daftar={opsi.users
                .filter((u) => bolehPml(u.user_id) && !data.items.some((i) => i.user_id === u.user_id && centang.includes(i.tugas_id)))
                .sort((a, b) => Number(statusDari.has(b.user_id)) - Number(statusDari.has(a.user_id)))
                .map((u) => ({ ...u, ket: statusDari.has(u.user_id) ? "" : "belum bertugas" }))}
            />
          </div>
          {centangBukanPencacah && <span className="text-red-700">Pilih Pencacah saja.</span>}
          <TombolProses sibuk={proses} disabled={!pengawasMassal || centangBukanPencacah || (pmlBaruMassal && !isianLengkap(pmlIsian))} onClick={() => void terapkanPengawas()}>
            Terapkan
          </TombolProses>
          <button type="button" onClick={() => setCentang([])} className="ui-btn ui-btn-sekunder">
            Batal
          </button>
          {pmlBaruMassal && (
            <div className="max-h-60 w-full overflow-y-auto">
              <LipatIsian judul="Isian PML baru" nilai={pmlIsian} maks={data.maks_perjadin} onUbah={(u) => setUbahPml((l) => ({ ...l, ...u }))} />
            </div>
          )}
        </div>
      )}
    </div>
    </TranslokAktif.Provider>
  );
}
