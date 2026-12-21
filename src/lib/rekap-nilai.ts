/**
 * P7.2 — Rekap nilai lintas kegiatan (murni; aman di client & server).
 *
 * Langkah 1: nilai satu orang di satu kegiatan = rata-rata skor_rata_rata semua penilainya.
 * Langkah 2: nilai orang = rata-rata nilai per kegiatan (tiap kegiatan berbobot sama).
 * Langkah 3: rata-rata keseluruhan = rata-rata nilai orang (tiap orang berbobot sama).
 * Pembulatan 2 desimal hanya pada keluaran.
 */

export interface HeaderNilai {
  kegiatan_id: string;
  dinilai_id: string;
  kategori: string;
  skor_rata_rata: number | string;
}

export interface OrangRekap {
  user_id: string;
  nama: string;
  rata: number;
  jumlah_kegiatan: number;
  jumlah_penilaian: number;
}

export interface KegiatanRekap {
  kegiatan_id: string;
  nama_kegiatan: string;
  rata_petugas: number | null;
  petugas_dinilai: number;
  rata_pengawas: number | null;
  pengawas_disupervisi: number;
}

export interface RekapNilai {
  rata_petugas: number | null;
  rata_pengawas: number | null;
  petugas: OrangRekap[];
  pengawas: OrangRekap[];
  kegiatan: KegiatanRekap[];
}

const bulat = (n: number) => Math.round(n * 100) / 100;
const rata = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
const rataBulat = (a: number[]) => {
  const r = rata(a);
  return r === null ? null : bulat(r);
};

/** `kegiatan` = daftar yang boleh dilihat pemanggil; header di luar daftar ini diabaikan. */
export function susunRekapNilai(
  kegiatan: { kegiatan_id: string; nama_kegiatan: string }[],
  header: HeaderNilai[],
  nama: Map<string, string>,
): RekapNilai {
  const boleh = new Set(kegiatan.map((k) => k.kegiatan_id));

  const susunKategori = (kategori: "PENILAIAN" | "SUPERVISI") => {
    // orang -> kegiatan -> skor tiap penilai
    const orang = new Map<string, Map<string, number[]>>();
    for (const h of header) {
      const skor = Number(h.skor_rata_rata);
      if (h.kategori !== kategori || !boleh.has(h.kegiatan_id) || !(skor > 0)) continue;
      const perKeg = orang.get(h.dinilai_id) ?? new Map<string, number[]>();
      perKeg.set(h.kegiatan_id, [...(perKeg.get(h.kegiatan_id) ?? []), skor]);
      orang.set(h.dinilai_id, perKeg);
    }

    const perKegiatan = new Map<string, number[]>();
    const nilaiOrang: number[] = [];
    const daftar: OrangRekap[] = [];
    for (const [userId, perKeg] of orang) {
      const nilai: number[] = [];
      let jumlah = 0;
      for (const [kegId, skor] of perKeg) {
        const r = rata(skor) as number;
        nilai.push(r);
        jumlah += skor.length;
        perKegiatan.set(kegId, [...(perKegiatan.get(kegId) ?? []), r]);
      }
      const r = rata(nilai) as number;
      nilaiOrang.push(r);
      daftar.push({
        user_id: userId,
        nama: nama.get(userId) ?? "(tanpa nama)",
        rata: bulat(r),
        jumlah_kegiatan: perKeg.size,
        jumlah_penilaian: jumlah,
      });
    }
    daftar.sort((a, b) => b.rata - a.rata || a.nama.localeCompare(b.nama, "id"));
    return { daftar, total: rataBulat(nilaiOrang), perKegiatan };
  };

  const p = susunKategori("PENILAIAN");
  const s = susunKategori("SUPERVISI");

  return {
    rata_petugas: p.total,
    rata_pengawas: s.total,
    petugas: p.daftar,
    pengawas: s.daftar,
    kegiatan: kegiatan
      .filter((k) => p.perKegiatan.has(k.kegiatan_id) || s.perKegiatan.has(k.kegiatan_id))
      .map((k) => ({
        kegiatan_id: k.kegiatan_id,
        nama_kegiatan: k.nama_kegiatan,
        rata_petugas: rataBulat(p.perKegiatan.get(k.kegiatan_id) ?? []),
        petugas_dinilai: p.perKegiatan.get(k.kegiatan_id)?.length ?? 0,
        rata_pengawas: rataBulat(s.perKegiatan.get(k.kegiatan_id) ?? []),
        pengawas_disupervisi: s.perKegiatan.get(k.kegiatan_id)?.length ?? 0,
      })),
  };
}
