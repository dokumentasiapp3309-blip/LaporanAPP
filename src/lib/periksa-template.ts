/** FD.3 — Aturan periksa isi template (murni). */
import { KATALOG_FIELD, KODE_DOKUMEN, type KodeDokumen } from "@/lib/field-katalog";
import { KUNCI_FIELD } from "@/lib/field-dokumen";
import type { ParagrafTemplate } from "@/lib/docgen";

export interface Temuan {
  tingkat: "galat" | "peringatan";
  teks: string;
  pesan: string;
}

export interface HasilPeriksa {
  jumlah: number;
  /** Field yang terbaca dan akan diganti (huruf kecil, unik, urutan dokumen). */
  daftar: string[];
  temuan: Temuan[];
}

/** Penanda baris tabel dinamis per template (sama dengan `marker` di route cetak). */
const PENANDA: Partial<Record<KodeDokumen, { kunci: string; wajib: boolean }>> = {
  ST_INDIVIDU: { kunci: "nama", wajib: false },
  ST_LAMPIRAN: { kunci: "nama", wajib: true },
  DAFTAR_HADIR: { kunci: "nama", wajib: true },
  REKAP_TRANSLOK: { kunci: "nama", wajib: true },
  LAP_PERJADIN: { kunci: "jam", wajib: true },
};

const katalog = new Map(KATALOG_FIELD.map((f) => [f.kunci, f]));

/** Jarak Levenshtein, untuk saran salah ketik. */
function jarak(a: string, b: string): number {
  let lalu = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const kini = [i];
    for (let j = 1; j <= b.length; j++) kini[j] = Math.min(lalu[j] + 1, kini[j - 1] + 1, lalu[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    lalu = kini;
  }
  return lalu[b.length];
}

function saran(kunci: string, kode: KodeDokumen): string {
  let terbaik = "";
  let nilai = 4;
  for (const f of KATALOG_FIELD) {
    if (!f.berlaku[kode]) continue;
    const d = jarak(kunci, f.kunci);
    if (d < nilai) [terbaik, nilai] = [f.kunci, d];
  }
  return terbaik ? ` Mungkin maksud Anda {{${terbaik}}}.` : "";
}

export function periksaTemplate(kodeTemplate: string, paragraf: ParagrafTemplate[]): HasilPeriksa {
  const temuan = new Map<string, Temuan>();
  const catat = (tingkat: Temuan["tingkat"], teks: string, pesan: string) => temuan.set(`${teks}|${pesan}`, { tingkat, teks, pesan });

  if (!(KODE_DOKUMEN as readonly string[]).includes(kodeTemplate)) {
    catat("peringatan", kodeTemplate, "Kode template ini tidak dipakai oleh sistem, jadi isinya tidak bisa diperiksa.");
    return { jumlah: 0, daftar: [], temuan: Array.from(temuan.values()) };
  }
  const kode = kodeTemplate as KodeDokumen;

  const penanda = PENANDA[kode];
  const polaPenanda = penanda ? new RegExp(`\\{\\{(${penanda.kunci}|${penanda.kunci.toUpperCase()})\\}\\}`) : null;
  const barisPenanda = polaPenanda ? paragraf.find((p) => p.badan && p.baris !== null && polaPenanda.test(p.teks))?.baris ?? null : null;
  if (penanda?.wajib && barisPenanda === null) {
    catat("galat", `{{${penanda.kunci}}}`, "Baris tabel dinamis tidak ditemukan: buat satu baris tabel yang memuat placeholder ini.");
  }

  const dipakai = new Set<string>();
  for (const p of paragraf) {
    const sisa = p.teks.replace(/\{\{([^{}]*)\}\}/g, (utuh, nama: string) => {
      if (!/^[A-Za-z0-9_]+$/.test(nama)) {
        catat("galat", utuh, "Tidak akan diganti: nama hanya boleh huruf, angka, dan garis bawah, tanpa spasi.");
        return "";
      }
      const kunci = nama.toLowerCase();
      if (nama !== kunci && nama !== nama.toUpperCase()) {
        catat("galat", utuh, `Tidak akan diganti: tulis {{${kunci}}} atau {{${kunci.toUpperCase()}}}.`);
        return "";
      }
      dipakai.add(nama);
      const f = katalog.get(kunci);
      if (!f) {
        catat("galat", utuh, `Field tidak dikenal.${saran(kunci, kode)}`);
        return "";
      }
      const posisi = f.berlaku[kode];
      const diBarisPenanda = p.baris !== null && p.baris === barisPenanda;
      if (!posisi) {
        catat("peringatan", utuh, KUNCI_FIELD.includes(kunci) || diBarisPenanda ? "Tidak tersedia untuk template ini: hasilnya kosong." : "Tidak tersedia untuk template ini: tetap tercetak apa adanya.");
      } else if (posisi === "tabel" && !diBarisPenanda) {
        catat("peringatan", utuh, `Hanya terisi di baris tabel yang memuat {{${penanda?.kunci ?? "nama"}}}.`);
      }
      if (kunci.startsWith("foto_") && !p.badan) catat("peringatan", utuh, "Foto hanya disisipkan di badan dokumen, bukan header/footer.");
      return "";
    });
    // Tampilkan potongan di sekitar kurung yang rusak saja.
    const rusak = /\{\{[^{}\s]{0,40}\}?|[^{}\s]{0,40}\}\}/.exec(sisa);
    if (rusak) catat("galat", rusak[0], "Kurung kurawal tidak lengkap.");
  }

  const urut = Array.from(temuan.values()).sort((a, b) => a.tingkat.localeCompare(b.tingkat));
  const daftar = Array.from(new Set(Array.from(dipakai, (x) => x.toLowerCase())));
  return { jumlah: daftar.length, daftar, temuan: urut };
}
