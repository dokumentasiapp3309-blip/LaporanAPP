"use client";

import { useEffect, useRef, useState } from "react";
import ProfilForm from "@/app/(mobile)/profil/ProfilForm";
import { JENIS_KELAMIN, PENDIDIKAN, STATUS_KAWIN, type NilaiMitra, type ProfilMitra, type RiwayatTahun } from "@/lib/mitra";

interface Kegiatan {
  kegiatan_id: string;
  nama_kegiatan: string;
  tahun_anggaran: number;
  status_tugas: string[];
  nilai: NilaiMitra;
}
interface Detail {
  mitra: { nama: string; id_pegawai?: string; is_aktif: boolean };
  profil: Partial<ProfilMitra> | null;
  umur: number | null;
  nilai: NilaiMitra;
  riwayat: RiwayatTahun<Kegiatan>[];
}

const LABEL_TUGAS: Record<string, string> = { PENDATAAN: "Pencacah", PENGAWASAN: "Pengawas", SUPERVISI: "Supervisor" };
const ya = (v: boolean | null | undefined) => (v == null ? null : v ? "Ya" : "Tidak");

/** 08xx / 8xx / +62xx menjadi tautan wa.me; null bila nomor tidak wajar. */
function tautanWa(telp: string | null | undefined) {
  const n = (telp ?? "").replace(/\D/g, "").replace(/^0/, "62").replace(/^8/, "628");
  return n.length >= 10 && n.length <= 15 ? `https://wa.me/${n}` : null;
}

export default function MitraModal({ id, admin, onClose, onUbah }: { id: string; admin: boolean; onClose: () => void; onUbah: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [d, setD] = useState<Detail | null>(null);
  const [galat, setGalat] = useState("");
  const [ubah, setUbah] = useState(false);
  const [versi, setVersi] = useState(0);

  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal();
  }, []);

  useEffect(() => {
    let batal = false;
    fetch(`/api/mitra/${id}`, { cache: "no-store" })
      .then(async (r) => {
        const j = await r.json();
        if (!r.ok) throw new Error(j.error);
        if (!batal) setD(j);
      })
      .catch((e) => !batal && setGalat(e.message || "Gagal memuat data mitra."));
    return () => {
      batal = true;
    };
  }, [id, versi]);

  const p = d?.profil;
  const wa = tautanWa(p?.no_telp); // Viewer tidak menerima no_telp
  // Kolom yang tidak dikirim server (Viewer) tidak ditampilkan sama sekali.
  const biodata: [string, unknown][] = p
    ? (
        [
          ["Domisili", [p.desa_nama, p.kec_nama, p.kab_nama, p.prov_nama].filter(Boolean).join(", ")],
          ["alamat_detail", "Alamat detail"],
          ["Umur", d?.umur],
          ["tempat_lahir", "Tempat lahir"],
          ["tgl_lahir", "Tanggal lahir"],
          ["Jenis kelamin", p.jenis_kelamin && JENIS_KELAMIN[p.jenis_kelamin]],
          ["Status kawin", p.status_kawin && STATUS_KAWIN[p.status_kawin]],
          ["Pendidikan", p.pendidikan && PENDIDIKAN[p.pendidikan]],
          ["Pekerjaan", p.pekerjaan],
          ["no_telp", "No. telepon"],
          ["email", "Email"],
          ["Posisi", p.posisi],
          ["Punya motor", ya(p.punya_motor)],
          ["Bisa naik motor", ya(p.bisa_motor)],
          ["HP Android", ya(p.punya_hp_android)],
          ["Laptop", ya(p.punya_laptop)],
          ["Pengalaman CAPI", ya(p.pengalaman_capi)],
        ] as [string, unknown][]
      ).flatMap(([a, b]): [string, unknown][] => {
        if (!/^[a-z_]+$/.test(a)) return [[a, b]];
        if (!(a in p)) return [];
        const v = p[a as keyof ProfilMitra];
        return [[b as string, a === "tgl_lahir" && v ? String(v).split("-").reverse().join("-") : v]];
      })
    : [];

  return (
    <dialog ref={ref} onClose={onClose} aria-label="Detail mitra" className="m-auto max-h-[90vh] w-[min(42rem,95vw)] overflow-y-auto rounded-xl p-5 text-slate-900 backdrop:bg-black/40">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">{d?.mitra.nama ?? "Detail mitra"}</h2>
          {d?.mitra.id_pegawai && <p className="text-sm text-gray-500">{d.mitra.id_pegawai}</p>}
          {d && !d.mitra.is_aktif && <p className="text-sm text-red-700">Nonaktif</p>}
        </div>
        <button type="button" className="rounded-lg border border-gray-300 px-3 py-1.5 text-sm" onClick={() => ref.current?.close()}>Tutup</button>
      </div>

      {galat && <p role="alert" className="mt-4 text-sm text-red-700">{galat}</p>}
      {!d && !galat && <p className="mt-4 text-sm text-gray-500">Memuat...</p>}

      {d && ubah && (
        <div className="mt-4 space-y-3">
          <button type="button" className="text-sm text-blue-700 hover:underline" onClick={() => setUbah(false)}>Batal ubah</button>
          <ProfilForm
            awal={d.profil as ProfilMitra | null}
            url={`/api/mitra/${id}`}
            onTersimpan={() => {
              setUbah(false);
              setVersi((n) => n + 1);
              onUbah();
            }}
          />
        </div>
      )}

      {d && !ubah && (
        <div className="mt-4 space-y-4 text-sm">
          {admin && (
            <button type="button" className="rounded-lg bg-blue-600 px-3 py-1.5 font-medium text-white" onClick={() => setUbah(true)}>Ubah profil</button>
          )}
          {biodata.length ? (
            <dl className="grid grid-cols-[9rem_1fr] gap-x-3 gap-y-1">
              {biodata.map(([k, v]) => (
                <div key={k} className="contents">
                  <dt className="text-gray-500">{k}</dt>
                  <dd className="break-words">
                    {v == null || v === "" ? "-" : String(v)}
                    {k === "No. telepon" && wa && (
                      <a href={wa} target="_blank" rel="noopener noreferrer" className="ml-2 inline-block rounded-lg bg-green-700 px-2.5 py-1 text-xs font-medium text-white">
                        Chat WhatsApp
                      </a>
                    )}
                  </dd>
                </div>
              ))}
            </dl>
          ) : (
            <p className="text-gray-500">Biodata belum diisi.</p>
          )}
          <p>Nilai rata-rata: <b>{d.nilai.gabungan?.rata ?? "belum dinilai"}</b></p>
          <h3 className="font-semibold">Riwayat kegiatan</h3>
          {!d.riwayat.length && <p className="text-gray-500">Belum ada riwayat.</p>}
          {d.riwayat.map((t) => (
            <section key={t.tahun}>
              <h4 className="font-medium">{t.tahun}{t.terdaftar ? " (terdaftar sebagai mitra)" : ""}</h4>
              <ul className="list-disc pl-5">
                {t.kegiatan.map((k) => (
                  <li key={k.kegiatan_id}>
                    {k.nama_kegiatan}: {k.status_tugas.map((s) => LABEL_TUGAS[s] ?? s).join(", ")}
                    {k.nilai.gabungan ? `, nilai ${k.nilai.gabungan.rata}` : ""}
                  </li>
                ))}
                {!t.kegiatan.length && <li className="text-gray-500">Tidak ada kegiatan</li>}
              </ul>
            </section>
          ))}
        </div>
      )}
    </dialog>
  );
}
