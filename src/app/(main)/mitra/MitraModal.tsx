"use client";

import { useEffect, useRef, useState } from "react";
import Bintang from "../Bintang";
import ProfilForm from "@/app/(mobile)/profil/ProfilForm";
import { KeadaanGagal, Status } from "@/components/ui";
import { JENIS_KELAMIN, PENDIDIKAN, STATUS_KAWIN, type NilaiMitra, type ProfilMitra, type RiwayatTahun } from "@/lib/mitra";

interface Kegiatan {
  kegiatan_id: string;
  nama_kegiatan: string;
  tahun_anggaran: number;
  status_tugas: string[];
  nilai: NilaiMitra;
  berjalan?: boolean;
  tgl_selesai?: string | null;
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

const inisial = (nama: string) => nama.trim().split(/\s+/).slice(0, 2).map((k) => k[0]).join("").toUpperCase();

function Angka({ label, nilai, ket }: { label: string; nilai: React.ReactNode; ket?: string }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2">
      <p className="text-xs text-slate-500">{label}</p>
      <p className="text-lg font-semibold tabular-nums text-slate-900">{nilai}</p>
      {ket && <p className="text-xs text-slate-500">{ket}</p>}
    </div>
  );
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

  const berjalan = d?.riwayat.flatMap((t) => t.kegiatan).filter((k) => k.berjalan) ?? [];
  const domisili = p ? [p.desa_nama, p.kec_nama, p.kab_nama].filter(Boolean).join(", ") : "";
  const ringkas = (
    p
      ? [
          ["Umur", d?.umur != null ? `${d.umur} tahun` : null],
          ["Jenis kelamin", p.jenis_kelamin && JENIS_KELAMIN[p.jenis_kelamin]],
          ["Pendidikan", p.pendidikan && PENDIDIKAN[p.pendidikan]],
          ["Pekerjaan", p.pekerjaan],
        ]
      : []
  ).filter((x): x is [string, string] => !!x[1]);
  const bekal = p
    ? ([["Punya motor", p.punya_motor], ["Bisa naik motor", p.bisa_motor], ["HP Android", p.punya_hp_android], ["Laptop", p.punya_laptop], ["Pengalaman CAPI", p.pengalaman_capi]] as const).filter(([, v]) => v != null)
    : [];

  return (
    <dialog ref={ref} onClose={onClose} aria-label="Detail mitra" style={{ width: "min(42rem, 96vw)", maxWidth: "96vw", maxHeight: "88vh", marginTop: "6vh", marginBottom: "auto" }} className="ui-dialog mx-auto flex-col overflow-hidden rounded-2xl p-0 text-slate-900 backdrop:bg-black/40 open:flex">
      <div className="flex items-start gap-3 border-b border-slate-200 p-4 sm:p-5">
        <span aria-hidden="true" className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-blue-100 text-base font-semibold text-blue-800">
          {d ? inisial(d.mitra.nama) : ""}
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="break-words text-lg font-semibold leading-snug">{d?.mitra.nama ?? "Detail mitra"}</h2>
          {d?.mitra.id_pegawai && <p className="text-xs tabular-nums text-slate-500">{d.mitra.id_pegawai}</p>}
          {domisili && <p className="text-sm text-slate-600">{domisili}</p>}
          {d && !d.mitra.is_aktif && (
            <p className="mt-1">
              <Status jenis="netral">Nonaktif</Status>
            </p>
          )}
        </div>
        <button type="button" aria-label="Tutup" className="h-11 w-11 shrink-0 rounded-lg text-xl text-slate-500 hover:bg-slate-100" onClick={() => ref.current?.close()}>×</button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-5" style={{ scrollbarGutter: "stable" }}>
        {galat && (
          <KeadaanGagal
            pesan={galat}
            onCobaLagi={() => {
              setGalat("");
              setVersi((n) => n + 1);
            }}
          />
        )}
        {!d && !galat && <p className="text-sm text-slate-500">Memuat...</p>}

        {d && ubah && (
          <div className="space-y-3">
            <button type="button" className="min-h-11 text-sm text-blue-700 hover:underline" onClick={() => setUbah(false)}>Batal ubah</button>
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
          <div className="flex flex-col gap-5 text-sm">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <Angka label="Nilai rata-rata" nilai={<Bintang nilai={d.nilai.gabungan?.rata ?? null} />} ket={d.nilai.gabungan ? `dari ${d.nilai.gabungan.jumlah_kegiatan} kegiatan` : "belum dinilai"} />
              <Angka label="Sebagai pencacah" nilai={<Bintang nilai={d.nilai.pencacah?.rata ?? null} />} ket={d.nilai.pencacah ? `dari ${d.nilai.pencacah.jumlah_kegiatan} kegiatan` : "belum dinilai"} />
              <Angka label="Sebagai pengawas" nilai={<Bintang nilai={d.nilai.pengawas?.rata ?? null} />} ket={d.nilai.pengawas ? `dari ${d.nilai.pengawas.jumlah_kegiatan} kegiatan` : "belum dinilai"} />
              <Angka label="Tugas berjalan" nilai={berjalan.length} />
            </div>

            {berjalan.length > 0 && (
              <section className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-2">
                <h3 className="text-xs font-medium text-blue-800">Sedang dikerjakan</h3>
                <ul className="divide-y divide-blue-100">
                  {berjalan.map((k) => (
                    <li key={k.kegiatan_id} className="py-1.5">
                      <span className="block break-words font-medium">{k.nama_kegiatan}</span>
                      <span className="block text-xs text-slate-600">
                        {k.status_tugas.map((x) => LABEL_TUGAS[x] ?? x).join(", ")}
                        {k.tgl_selesai ? `, sampai ${k.tgl_selesai.split("-").reverse().join("-")}` : ""}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {(wa || admin) && (
              <div className="flex flex-wrap gap-2">
                {wa && (
                  <a href={wa} target="_blank" rel="noopener noreferrer" className="flex min-h-11 flex-1 items-center justify-center rounded-lg bg-green-700 px-4 font-semibold text-white hover:bg-green-800">
                    Chat WhatsApp
                  </a>
                )}
                {admin && (
                  <button type="button" className="ui-btn ui-btn-sekunder min-h-11" onClick={() => setUbah(true)}>Ubah profil</button>
                )}
              </div>
            )}

            {(ringkas.length > 0 || bekal.length > 0) && (
              <div className="flex flex-col gap-3">
                {ringkas.length > 0 && (
                  <dl className="grid grid-cols-2 gap-3">
                    {ringkas.map(([label, v]) => (
                      <div key={label}>
                        <dt className="text-xs text-slate-500">{label}</dt>
                        <dd className="break-words font-semibold text-slate-900">{v}</dd>
                      </div>
                    ))}
                  </dl>
                )}
                <ul className="flex flex-wrap gap-2">
                  {bekal.map(([nama, v]) => (
                    <li key={nama} className={`rounded-full px-2.5 py-1 text-xs ${v ? "bg-blue-50 font-medium text-blue-800" : "bg-slate-100 text-slate-500 line-through"}`}>
                      {nama}
                      <span className="sr-only">: {v ? "ya" : "tidak"}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <section>
              <h3 className="font-semibold">Riwayat kegiatan</h3>
              {!d.riwayat.length && <p className="mt-1 text-slate-500">Belum ada riwayat.</p>}
              {d.riwayat.map((t) => (
                <div key={t.tahun} className="mt-3">
                  <h4 className="text-xs font-medium text-slate-500">{t.tahun}{t.terdaftar ? ", terdaftar sebagai mitra" : ""}</h4>
                  <ul className="mt-1 divide-y divide-slate-100 border-l-2 border-blue-200 pl-3">
                    {t.kegiatan.map((k) => (
                      <li key={k.kegiatan_id} className="flex items-start justify-between gap-3 py-2">
                        <span className="min-w-0">
                          <span className="block break-words font-medium">{k.nama_kegiatan}</span>
                          {k.berjalan && <span className="mr-1.5 inline-block rounded-full bg-blue-100 px-2 text-xs font-medium text-blue-800">Berjalan</span>}
                          <span className="text-xs text-slate-500">{k.status_tugas.map((x) => LABEL_TUGAS[x] ?? x).join(", ")}</span>
                        </span>
                        <span className="shrink-0 text-right tabular-nums">
                          {k.nilai.gabungan ? <Bintang nilai={k.nilai.gabungan.rata} /> : <span className="text-xs text-slate-400">Belum dinilai</span>}
                        </span>
                      </li>
                    ))}
                    {!t.kegiatan.length && <li className="py-2 text-slate-500">Tidak ada kegiatan</li>}
                  </ul>
                </div>
              ))}
            </section>

            {biodata.length ? (
              <details className="ui-lipat rounded-lg border border-slate-200">
                <summary className="min-h-11 cursor-pointer px-3 py-3 font-semibold">Biodata lengkap</summary>
                <dl className="grid grid-cols-1 gap-x-4 gap-y-3 border-t border-slate-200 p-3 sm:grid-cols-2">
                  {biodata.map(([k, v]) => (
                    <div key={k}>
                      <dt className="text-xs text-slate-500">{k}</dt>
                      <dd className="break-words">{v == null || v === "" ? "-" : String(v)}</dd>
                    </div>
                  ))}
                </dl>
              </details>
            ) : (
              <p className="text-slate-500">Biodata belum diisi.</p>
            )}
          </div>
        )}
      </div>
    </dialog>
  );
}
