"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Dialog, KeadaanGagal } from "@/components/ui";
import { TombolProses, toast } from "@/components/umpan-balik";
import { MemuatPanel } from "./Memuat";
import { ambil, angka, idBaru, INPUT, json, type GalatApi } from "@/lib/persediaan/klien";

interface Ketua {
  user_id: string;
  nama: string;
  nip: string;
  tim: string;
}

const LAINNYA = "LAINNYA";
/** Ketua Tim terakhir di perangkat ini. Penyimpanan browser boleh gagal (mode privat): abaikan. */
const INGAT = "persediaan:ketua-terakhir";
type Manual = { nama: string; nip: string; tim: string };
function bacaIngatan(): { pilihan: string; manual: Manual } | null {
  try {
    const x = JSON.parse(localStorage.getItem(INGAT) ?? "null");
    const m = x?.manual;
    return typeof x?.pilihan === "string" && [m?.nama, m?.nip, m?.tim].every((v) => typeof v === "string") ? x : null;
  } catch {
    return null;
  }
}

/**
 * Kunci kiriman: isi yang sama memakai kunci yang sama sampai server menjawab berhasil,
 * sehingga mengirim ulang sesudah koneksi putus tidak membuat pengajuan kedua.
 */
const KUNCI = "persediaan:kunci-ajuan";
let kunciTerakhir: { isi: string; kunci: string } | null = null; // cadangan bila penyimpanan gagal
function kunciUntuk(isi: string) {
  try {
    kunciTerakhir = JSON.parse(sessionStorage.getItem(KUNCI) ?? "null") ?? kunciTerakhir;
  } catch {}
  if (kunciTerakhir?.isi !== isi) kunciTerakhir = { isi, kunci: idBaru() };
  try {
    sessionStorage.setItem(KUNCI, JSON.stringify(kunciTerakhir));
  } catch {}
  return kunciTerakhir.kunci;
}
/** Isi kiriman tanpa memperhatikan urutan barang dipilih. */
const sidik = (d: { items: { barang_id: string }[] }) =>
  JSON.stringify({ ...d, items: [...d.items].sort((a, b) => a.barang_id.localeCompare(b.barang_id)) });
function lupakanKunci() {
  kunciTerakhir = null;
  try {
    sessionStorage.removeItem(KUNCI);
  } catch {}
}

export interface Ubah {
  id: string;
  ketua_id: string | null;
  ketua_nama: string;
  ketua_nip: string;
  tim_nama: string;
}

export default function DialogAjukan({
  items,
  ubah,
  onTutup,
  onSukses,
  onBerubah,
}: {
  items: { barang_id: string; nama: string; satuan: string; jumlah: number }[];
  /** Diisi saat mengubah pengajuan lama. */
  ubah?: Ubah;
  onTutup: () => void;
  onSukses: () => void;
  /** Stok atau Ketua Tim berubah di server: muat ulang daftar barang. */
  onBerubah: () => void;
}) {
  const router = useRouter();
  const [ketua, setKetua] = useState<Ketua[] | null>(null);
  const [galatMuat, setGalatMuat] = useState("");
  const [versi, setVersi] = useState(0);
  const [pilihan, setPilihan] = useState(ubah ? (ubah.ketua_id ?? LAINNYA) : "");
  const [manual, setManual] = useState(
    ubah && !ubah.ketua_id ? { nama: ubah.ketua_nama, nip: ubah.ketua_nip, tim: ubah.tim_nama } : { nama: "", nip: "", tim: "" },
  );
  const [sibuk, setSibuk] = useState(false);
  const [galat, setGalat] = useState("");

  useEffect(() => {
    let lepas = false;
    ambil<{ ketua: Ketua[] }>("/api/persediaan/permintaan?opsi=1")
      .then((j) => {
        if (!lepas) {
          setGalatMuat("");
          setKetua(j.ketua);
          const x = ubah ? null : bacaIngatan();
          if (!x) return;
          if (x.pilihan === LAINNYA || !j.ketua.length) {
            setManual((m) => (m.nama || m.nip || m.tim ? m : x.manual));
            if (j.ketua.length) setPilihan((p) => p || LAINNYA);
          } else if (j.ketua.some((k) => k.user_id === x.pilihan)) {
            setPilihan((p) => p || x.pilihan);
          }
        }
      })
      .catch((e: Error) => {
        if (!lepas) setGalatMuat(e.message);
      });
    return () => {
      lepas = true;
    };
  }, [versi, ubah]);

  const terpilih = ketua?.find((k) => k.user_id === pilihan);
  // Belum ada Ketua Tim terdaftar: langsung isian manual.
  const lainnya = pilihan === LAINNYA || ketua?.length === 0;
  const lengkap = lainnya ? !!manual.nama.trim() && !!manual.tim.trim() : !!terpilih;

  async function kirim() {
    setSibuk(true);
    setGalat("");
    const data = {
      ketua_id: lainnya ? null : pilihan,
      tim: lainnya ? manual.tim : "",
      ketua_nama: lainnya ? manual.nama : "",
      ketua_nip: lainnya ? manual.nip : "",
      items: items.map(({ barang_id, jumlah }) => ({ barang_id, jumlah })),
    };
    try {
      const j = await ambil<{ id: string }>(
        ubah ? `/api/persediaan/permintaan/${ubah.id}` : "/api/persediaan/permintaan",
        json(ubah ? "PUT" : "POST", ubah ? data : { ...data, kunci: kunciUntuk(sidik(data)) }),
      );
      lupakanKunci();
      try {
        localStorage.setItem(INGAT, JSON.stringify({ pilihan: lainnya ? LAINNYA : pilihan, manual }));
      } catch {}
      toast(ubah ? "Perubahan disimpan. Cetak ulang formulirnya." : "Pengajuan terkirim. Cetak formulirnya.");
      onSukses();
      router.push(`/persediaan/cetak/${j.id}`);
    } catch (e) {
      const g = e as GalatApi;
      if (g.status === 409) {
        onBerubah();
        setVersi((v) => v + 1);
      }
      // Koneksi putus: mungkin sudah tersimpan. Kirim ulang aman karena memakai kunci yang sama.
      setGalat(!g.putus ? g.message : ubah ? "Koneksi bermasalah. Tekan Simpan sekali lagi." : "Koneksi bermasalah. Tekan Ajukan lagi tanpa mengubah isinya; tidak akan tercatat dua kali.");
      setSibuk(false);
    }
  }

  return (
    <Dialog
      judul={ubah ? "Simpan perubahan" : "Ajukan permintaan"}
      onTutup={() => { if (!sibuk) onTutup(); }}
      aksi={
        <>
          <button type="button" disabled={sibuk} onClick={onTutup} className="ui-btn ui-btn-sekunder min-h-11">Batal</button>
          <TombolProses sibuk={sibuk} teksSibuk={ubah ? "Menyimpan…" : "Mengajukan…"} disabled={!ketua || !lengkap || !items.length} onClick={() => void kirim()} className="ui-btn ui-btn-utama min-h-11">{ubah ? "Simpan" : "Ajukan"}</TombolProses>
        </>
      }
    >
      <div className="space-y-4">
        <ul className="max-h-40 divide-y divide-slate-200 overflow-y-auto rounded-lg border border-slate-200 px-3 text-sm">
          {items.map((b) => (
            <li key={b.barang_id} className="flex justify-between gap-3 py-2">
              <span className="min-w-0 break-words">{b.nama}</span>
              <span className="shrink-0">{angka(b.jumlah)} {b.satuan}</span>
            </li>
          ))}
        </ul>

        {galatMuat ? (
          <KeadaanGagal pesan={galatMuat} onCobaLagi={() => setVersi((v) => v + 1)} />
        ) : !ketua ? (
          <MemuatPanel nama="daftar Ketua Tim" baris={1} />
        ) : (
          <>
            {ketua.length > 0 && (
              <label className="block text-sm font-medium text-slate-900">
                Ketua Tim
                <select value={pilihan} disabled={sibuk} onChange={(e) => setPilihan(e.target.value)} className={`mt-1 ${INPUT}`}>
                  <option value="">Pilih Ketua Tim</option>
                  {ketua.map((k) => (
                    <option key={k.user_id} value={k.user_id}>{k.nama} ({k.tim})</option>
                  ))}
                  <option value={LAINNYA}>Lainnya (ketik sendiri)</option>
                </select>
              </label>
            )}
            {!!pilihan && pilihan !== LAINNYA && !terpilih && ketua.length > 0 && (
              <p role="alert" className="text-sm text-amber-800">Ketua Tim sebelumnya sudah tidak berlaku. Pilih lagi.</p>
            )}
            {terpilih && (
              <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
                <dt className="text-slate-500">Tim</dt>
                <dd>{terpilih.tim}</dd>
                <dt className="text-slate-500">NIP</dt>
                <dd>{terpilih.nip || "-"}</dd>
              </dl>
            )}
            {lainnya &&
              ([["nama", "Nama Ketua Tim"], ["nip", "NIP (boleh kosong)"], ["tim", "Nama tim"]] as const).map(([k, label]) => (
                <label key={k} className="block text-sm font-medium text-slate-900">
                  {label}
                  <input value={manual[k]} disabled={sibuk} maxLength={150} onChange={(e) => setManual({ ...manual, [k]: e.target.value })} className={`mt-1 ${INPUT}`} />
                </label>
              ))}
          </>
        )}
        {galat && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{galat}</p>}
      </div>
    </Dialog>
  );
}
