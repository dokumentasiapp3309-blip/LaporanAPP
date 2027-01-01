"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Dialog, JudulHalaman, KeadaanGagal, KeadaanKosong, Status } from "@/components/ui";
import { toast, TombolProses } from "@/components/umpan-balik";
import { MemuatPanel } from "../Memuat";
import { STATUS, type StatusOpname } from "./umum";
import { ambil, hariIni, INPUT, json, tanggal } from "@/lib/persediaan/klien";

interface Opname {
  opname_id: string;
  tanggal: string;
  status: StatusOpname;
  nomor_ba: string | null;
}

export default function OpnameClient() {
  const router = useRouter();
  const [daftar, setDaftar] = useState<Opname[] | null>(null);
  const [galat, setGalat] = useState("");
  const [versi, setVersi] = useState(0);
  const [baru, setBaru] = useState(false);
  const [tgl, setTgl] = useState(hariIni);
  const [sibuk, setSibuk] = useState(false);

  useEffect(() => {
    let lepas = false;
    ambil<{ items: Opname[] }>("/api/persediaan/opname")
      .then((j) => {
        if (lepas) return;
        setGalat("");
        setDaftar(j.items);
      })
      .catch((e: Error) => {
        if (!lepas) setGalat(e.message);
      });
    return () => {
      lepas = true;
    };
  }, [versi]);

  const draf = daftar?.find((o) => o.status === "DRAF");
  const terakhir = daftar?.find((o) => o.status === "SELESAI")?.tanggal; // daftar urut terbaru dulu
  const tglSalah = !tgl || tgl > hariIni() || (!!terakhir && tgl <= terakhir);

  async function buat() {
    setSibuk(true);
    try {
      const j = await ambil<{ id: string }>("/api/persediaan/opname", json("POST", { tanggal: tgl }));
      router.push(`/persediaan/opname/${j.id}`);
    } catch (e) {
      toast((e as Error).message, { gagal: true });
      setSibuk(false);
      setBaru(false);
      setVersi((v) => v + 1);
    }
  }

  return (
    <main className="mx-auto max-w-[90rem] space-y-4 p-4">
      <JudulHalaman
        judul="Stock opname"
        keterangan="Hitung fisik, cocokkan dengan stok, lalu selesaikan."
        aksi={daftar && !draf && <button type="button" onClick={() => setBaru(true)} className="ui-btn ui-btn-utama min-h-11">Opname baru</button>}
      />
      {galat ? (
        <KeadaanGagal pesan={galat} onCobaLagi={() => setVersi((v) => v + 1)} />
      ) : !daftar ? (
        <MemuatPanel nama="daftar opname" baris={3} />
      ) : !daftar.length ? (
        <KeadaanKosong>Belum ada opname.</KeadaanKosong>
      ) : (
        <ul className="grid gap-3 lg:grid-cols-2 2xl:grid-cols-3">
          {/* Draf selalu paling atas, apa pun tanggalnya. */}
          {[...daftar].sort((a, b) => Number(b.status === "DRAF") - Number(a.status === "DRAF")).map((o) => (
            <li key={o.opname_id}>
              <Link href={`/persediaan/opname/${o.opname_id}`} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white p-4 hover:border-slate-400 focus-visible:ring-2 focus-visible:ring-blue-600">
                <span className="min-w-0">
                  <span className="block text-sm font-semibold text-slate-900">Opname {tanggal(o.tanggal)}</span>
                  <span className="block break-all text-xs text-slate-500">{o.nomor_ba ?? (o.status === "DRAF" ? "Belum selesai" : "Tanpa nomor BA")}</span>
                </span>
                <span className="flex items-center gap-3">
                  <Status jenis={STATUS[o.status][0]}>{STATUS[o.status][1]}</Status>
                  {o.status === "DRAF" && <span className="ui-btn ui-btn-utama min-h-11">Lanjutkan</span>}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {baru && (
        <Dialog
          judul="Opname baru"
          onTutup={() => { if (!sibuk) setBaru(false); }}
          aksi={
            <>
              <button type="button" disabled={sibuk} onClick={() => setBaru(false)} className="ui-btn ui-btn-sekunder min-h-11">Tutup</button>
              <TombolProses className="ui-btn ui-btn-utama min-h-11" sibuk={sibuk} teksSibuk="Membuat…" disabled={tglSalah} onClick={() => void buat()}>Buat draf</TombolProses>
            </>
          }
        >
          <label className="block text-sm">
            <span className="font-medium">Tanggal opname</span>
            <input type="date" value={tgl} max={hariIni()} disabled={sibuk} onChange={(e) => setTgl(e.target.value)} className={`mt-1 ${INPUT}`} />
          </label>
          <p className="mt-2 text-xs text-slate-500">Stok dihitung sampai akhir tanggal ini.</p>
          {tglSalah && <p className="mt-1 text-xs text-red-700">Pilih tanggal paling lambat hari ini{terakhir && ` dan sesudah ${tanggal(terakhir)}`}.</p>}
        </Dialog>
      )}
    </main>
  );
}
