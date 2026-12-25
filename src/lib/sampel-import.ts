/**
 * P4.4 — Pemetaan baris Excel sampel lapangan ke baris tabel `sampel_lapangan` (MURNI, tanpa dependensi).
 * Dipakai route import; tidak menyentuh database (konteks rujukan disiapkan pemanggil).
 */

export type BarisSampelExcel = Record<string, string | null>;

export interface KonteksSampel {
  /** id_sub_sls -> wilayah master (hanya yang aktif). */
  subSls: Map<string, { kec_id: string; desa_id: string }>;
  /** nama kecamatan (huruf kecil, spasi dirapikan) -> kec_id (hanya yang aktif). */
  kecByNama: Map<string, string>;
  /** `${kec_id}|${nama desa huruf kecil}` -> desa_id. */
  desaByKecNama: Map<string, string>;
  /** id_pegawai (huruf kecil) -> tugas_id pada kegiatan ini (hanya petugas yang punya penugasan & aktif). */
  tugasByIdPegawai: Map<string, string>;
  /**
   * 12.4 — hanya untuk kegiatan ber-updating: id_sub_sls -> status & pemilik SLS.
   * `tugasId` null = SLS tanpa petugas; `aktif` = akun pemiliknya masih aktif.
   */
  updating?: Map<string, { status: string; tugasId: string | null; aktif: boolean }>;
}

export interface SampelBaru {
  jenis_sampel: "UTAMA" | "CADANGAN";
  tugas_id: string | null;
  id_sub_sls: string | null;
  kec_id: string;
  desa_id: string;
  nks: string | null;
  no_urut_ruta: string | null;
  nama_responden: string;
  alamat: string | null;
  keterangan: string | null;
}

export type HasilPetaBaris =
  | { ok: true; data: SampelBaru; petugasDiabaikan?: boolean }
  | { ok: false; kolom: string | null; pesan: string };

export function normNama(s: string | null | undefined): string {
  return String(s ?? "").trim().replace(/\s+/g, " ").toLowerCase();
}

/** Kunci pembanding duplikat (di DB & di file). Memakai id wilayah hasil pemetaan, bukan teks. */
export function kunciSampel(d: {
  jenis_sampel: string;
  nama_responden: string;
  id_sub_sls: string | null;
  kec_id: string;
  desa_id: string;
  nks: string | null;
  no_urut_ruta: string | null;
}): string {
  return [d.jenis_sampel, normNama(d.nama_responden), d.id_sub_sls ?? "", d.kec_id, d.desa_id, d.nks ?? "", d.no_urut_ruta ?? ""].join("|");
}

/** 10.4 — Kolom sumber yang dibawa saat duplikasi kegiatan (kolom hasil kerja sengaja tidak dibaca). */
export const KOLOM_SALIN_SAMPEL =
  "jenis_sampel, tugas_id, id_sub_sls, kec_id, desa_id, nks, no_urut_ruta, nama_responden, alamat, keterangan";

/**
 * 10.4 — Baris sampel untuk kegiatan hasil duplikasi: status direset, tanpa kaitan pengganti/pengalihan.
 * `petaTugas` = tugas_id lama -> tugas_id baru; pemilik yang tidak ada di peta menjadi kosong.
 */
export function salinSampel(sumber: SampelBaru[], petaTugas: Map<string, string>, kegiatanId: string) {
  let kehilanganPetugas = 0;
  const baris = sumber.map((s) => {
    const tugasId = s.tugas_id ? (petaTugas.get(s.tugas_id) ?? null) : null;
    if (s.tugas_id && !tugasId) kehilanganPetugas++;
    return {
      kegiatan_id: kegiatanId,
      jenis_sampel: s.jenis_sampel,
      tugas_id: tugasId,
      id_sub_sls: s.id_sub_sls,
      kec_id: s.kec_id,
      desa_id: s.desa_id,
      nks: s.nks,
      no_urut_ruta: s.no_urut_ruta,
      nama_responden: s.nama_responden,
      alamat: s.alamat,
      keterangan: s.keterangan,
      status_sampel: "BELUM",
      menggantikan_sampel_id: null,
      dialihkan_dari_tugas_id: null,
      alasan_non_respon: null,
      catatan_petugas: null,
    };
  });
  return { baris, kehilanganPetugas };
}

export function petakanBarisSampel(row: BarisSampelExcel, k: KonteksSampel): HasilPetaBaris {
  const gal = (kolom: string | null, pesan: string): HasilPetaBaris => ({ ok: false, kolom, pesan });
  const jenis = row.jenis_sampel === "CADANGAN" ? "CADANGAN" : row.jenis_sampel === "UTAMA" ? "UTAMA" : null;
  if (!jenis) return gal("jenis_sampel", "jenis_sampel harus UTAMA atau CADANGAN.");
  const nama = (row.nama_responden ?? "").trim();
  if (!nama) return gal("nama_responden", "nama_responden wajib diisi.");

  let kecId: string;
  let desaId: string;
  const idSub = row.id_sub_sls ? row.id_sub_sls.trim() : null;
  if (k.updating && !idSub) return gal("id_sub_sls", "id_sub_sls wajib diisi karena kegiatan ini memakai updating SLS.");
  if (idSub) {
    const w = k.subSls.get(idSub);
    if (!w) return gal("id_sub_sls", `id_sub_sls ${idSub} tidak ada di master Sub SLS (atau nonaktif).`);
    kecId = w.kec_id;
    desaId = w.desa_id;
  } else {
    const kec = k.kecByNama.get(normNama(row.nama_kec));
    if (!kec) return gal("nama_kec", `Kecamatan "${row.nama_kec ?? ""}" tidak ditemukan di master (atau nonaktif).`);
    const desa = k.desaByKecNama.get(`${kec}|${normNama(row.nama_desa)}`);
    if (!desa) return gal("nama_desa", `Desa "${row.nama_desa ?? ""}" tidak ditemukan di kecamatan "${row.nama_kec ?? ""}".`);
    kecId = kec;
    desaId = desa;
  }

  let tugasId: string | null = null;
  let petugasDiabaikan = false;
  const idPeg = row.id_pegawai_petugas ? row.id_pegawai_petugas.trim() : "";
  if (k.updating && idSub) {
    // Sampel baru boleh masuk setelah SLS selesai didata; pemiliknya selalu petugas SLS, apa pun isi file.
    const u = k.updating.get(idSub);
    if (!u) return gal("id_sub_sls", `SLS ${idSub} belum dibagi untuk updating.`);
    if (u.status !== "SELESAI") return gal("id_sub_sls", `SLS ${idSub} belum Selesai updating.`);
    if (!u.tugasId) return gal("id_sub_sls", `SLS ${idSub} tidak punya petugas. Bagikan dulu di tab Alokasi.`);
    if (!u.aktif) return gal("id_sub_sls", `Petugas SLS ${idSub} nonaktif. Pindahkan SLS dulu di tab Alokasi.`);
    tugasId = u.tugasId;
    petugasDiabaikan = idPeg !== "" && k.tugasByIdPegawai.get(idPeg.toLowerCase()) !== u.tugasId;
  } else if (idPeg) {
    const t = k.tugasByIdPegawai.get(idPeg.toLowerCase());
    if (!t) return gal("id_pegawai_petugas", `Petugas ${idPeg} tidak ditemukan / nonaktif / belum ada di Penugasan kegiatan ini.`);
    tugasId = t;
  }

  const kosongNull = (v: string | null | undefined) => {
    const t = (v ?? "").trim();
    return t === "" ? null : t;
  };
  return {
    ok: true,
    petugasDiabaikan,
    data: {
      jenis_sampel: jenis,
      tugas_id: tugasId,
      id_sub_sls: idSub,
      kec_id: kecId,
      desa_id: desaId,
      nks: kosongNull(row.nks),
      no_urut_ruta: kosongNull(row.no_urut_ruta),
      nama_responden: nama,
      alamat: kosongNull(row.alamat),
      keterangan: kosongNull(row.keterangan),
    },
  };
}
