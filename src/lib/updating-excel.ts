// 12.2b — Template Excel pembagian SLS: satu baris per Pencacah (server-only karena dipakai route).
import * as XLSX from "xlsx";
import type { EntriBagi } from "@/lib/updating";

const SHEET = "Bagi SLS";

export interface PetugasTemplate {
  tugas_id: string;
  nama: string;
  domisili: string;
  daftar_sls: string;
}

const teks = (v: string): XLSX.CellObject => ({ t: "s", v, z: "@" });

export function buatTemplateUpdating(petugas: PetugasTemplate[]): Buffer {
  const ws: XLSX.WorkSheet = {};
  const baris = [["kode", "nama", "domisili", "daftar_sls"], ...petugas.map((p) => [p.tugas_id, p.nama, p.domisili, p.daftar_sls])];
  baris.forEach((isi, r) => isi.forEach((v, c) => (ws[XLSX.utils.encode_cell({ r, c })] = teks(v))));
  ws["!ref"] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: baris.length - 1, c: 3 } });
  ws["!cols"] = [{ wch: 10, hidden: true }, { wch: 28 }, { wch: 30 }, { wch: 90 }];
  const petunjuk = XLSX.utils.aoa_to_sheet([
    ["Petunjuk"],
    ["Isi kolom daftar_sls dengan ID SLS lengkap (16 digit), dipisah koma atau spasi."],
    ["Jangan ubah kolom kode dan nama. Kolom daftar_sls sudah berformat teks."],
    ["SLS yang dihapus dari daftar TIDAK dibatalkan; batalkan lewat layar Alokasi."],
  ]);
  petunjuk["!cols"] = [{ wch: 90 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, SHEET);
  XLSX.utils.book_append_sheet(wb, petunjuk, "Petunjuk");
  return XLSX.write(wb, { bookType: "xlsx", type: "buffer" }) as Buffer;
}

const kunciNama = (n: string) => n.trim().replace(/\s+/g, " ").toLowerCase();

/** Baca kembali template. Baris dikenali lewat `kode`; tanpa kode, lewat nama bila nama itu hanya satu. */
export function bacaTemplateUpdating(buf: Buffer, petugas: { tugas_id: string; nama: string }[]): { entri: EntriBagi[]; galat: string[] } {
  const galatSaja = (p: string) => ({ entri: [], galat: [p] });
  let wb: XLSX.WorkBook;
  try {
    wb = XLSX.read(buf, { type: "buffer" });
  } catch {
    return galatSaja("File tidak bisa dibaca sebagai Excel.");
  }
  const ws = wb.Sheets[SHEET] ?? wb.Sheets[wb.SheetNames[0]];
  if (!ws) return galatSaja("File Excel kosong.");
  const aoa = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, raw: true, defval: "", blankrows: true });
  const kepala = (aoa[0] ?? []).map((x) => String(x).trim().toLowerCase());
  const iKode = kepala.indexOf("kode");
  const iNama = kepala.indexOf("nama");
  const iSls = kepala.indexOf("daftar_sls");
  if (iNama < 0 || iSls < 0) return galatSaja("Kolom nama / daftar_sls tidak ditemukan. Unduh ulang templatenya.");

  const perKode = new Set(petugas.map((p) => p.tugas_id));
  const perNama = new Map<string, string[]>();
  for (const p of petugas) perNama.set(kunciNama(p.nama), [...(perNama.get(kunciNama(p.nama)) ?? []), p.tugas_id]);

  const entri: EntriBagi[] = [];
  const galat: string[] = [];
  aoa.slice(1).forEach((r, i) => {
    // Sel di kanan daftar_sls ikut dibaca agar ID yang meluber ke kolom sebelah tidak hilang diam-diam.
    const sel = r.slice(iSls).filter((x) => x !== "");
    if (!sel.length) return;
    const nomor = i + 2;
    if (sel.some((x) => typeof x === "number" && x > 999999999)) {
      galat.push(`Baris ${nomor}: ID SLS tersimpan sebagai angka (digit bisa berubah). Ubah sel menjadi Teks lalu ketik ulang.`);
      return;
    }
    const kode = iKode >= 0 ? String(r[iKode] ?? "").trim() : "";
    const sama = perNama.get(kunciNama(String(r[iNama] ?? ""))) ?? [];
    const tugasId = perKode.has(kode) ? kode : !kode && sama.length === 1 ? sama[0] : "";
    if (!tugasId) {
      galat.push(`Baris ${nomor}: "${String(r[iNama] ?? "")}" tidak dikenali sebagai Pencacah kegiatan ini. Unduh ulang templatenya.`);
      return;
    }
    entri.push({ tugas_id: tugasId, teks: sel.map(String).join(" ") });
  });
  return { entri, galat };
}
