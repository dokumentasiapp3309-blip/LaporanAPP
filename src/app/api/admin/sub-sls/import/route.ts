import { NextResponse } from "next/server";
import { requireAdmin, verifySession } from "@/lib/auth";
import { getSupabaseAdmin } from "@/lib/supabase";
import { EXCEL_MAX_FILE_BYTES, parseExcelFile, type ExcelRowError } from "@/lib/excel";
import { catatAudit } from "@/lib/audit";

const MAX_ERRORS_DIKIRIM = 200;
const CHUNK = 500;
const CHUNK_IN = 200;

interface KecDb {
  kec_id: string;
  kode_kec: string;
  nama_kec: string;
  is_aktif: boolean;
}
interface DesaDb {
  desa_id: string;
  kec_id: string;
  kode_desa: string;
  nama_desa: string;
}
interface SlsDb {
  id_sub_sls: string;
  nama_sls: string | null;
  is_aktif: boolean;
}

function potong<T>(arr: T[], n: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n));
  return out;
}

function gagal(status: number, error: string, extra: Record<string, unknown> = {}) {
  return NextResponse.json({ ok: false, error, ...extra }, { status });
}

/**
 * POST /api/admin/sub-sls/import  (multipart: file, perbarui=true|false)
 * Semua validasi (file + konsistensi dengan master yang sudah ada) selesai SEBELUM menulis (all-or-nothing untuk validasi).
 * Urutan tulis: kecamatan -> desa -> sub SLS.
 */
export async function POST(req: Request) {
  try {
    await requireAdmin();
  } catch (e) {
    const kode = e instanceof Error ? e.message : "ERROR";
    if (kode === "UNAUTHORIZED") return gagal(401, "Belum login.");
    if (kode === "MUST_CHANGE_PASSWORD") return gagal(403, "Wajib ganti password.");
    if (kode === "FORBIDDEN") return gagal(403, "Khusus Admin.");
    return gagal(500, "Terjadi kesalahan saat memeriksa akses.");
  }

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return gagal(400, "Permintaan harus berupa multipart/form-data.");
  }
  const file = form.get("file");
  const perbarui = form.get("perbarui") === "true";
  if (!(file instanceof File)) return gagal(400, "File Excel belum dipilih.");
  if (file.size > EXCEL_MAX_FILE_BYTES) {
    return gagal(400, `Ukuran file melebihi batas ${Math.round(EXCEL_MAX_FILE_BYTES / 1024 / 1024)} MB.`);
  }

  const db = getSupabaseAdmin();

  // 1. Kode Prov/Kab dari pengaturan instansi.
  const { data: inst, error: instErr } = await db
    .from("pengaturan_instansi")
    .select("kode_prov, kode_kab")
    .eq("id", 1)
    .maybeSingle();
  if (instErr) return gagal(500, "Gagal membaca pengaturan instansi.");
  if (!inst) return gagal(400, "Pengaturan instansi belum diisi. Isi dulu di menu Instansi.");

  // 2. Parse & validasi file.
  const buf = Buffer.from(await file.arrayBuffer());
  const parsed = parseExcelFile(buf, "SUB_SLS", {
    kodeProv: String(inst.kode_prov).trim(),
    kodeKab: String(inst.kode_kab).trim(),
  });
  if (parsed.errors.length > 0) {
    return gagal(422, "File tidak valid. Tidak ada data yang disimpan.", {
      jumlahError: parsed.errors.length,
      errors: parsed.errors.slice(0, MAX_ERRORS_DIKIRIM),
    });
  }
  const rows = parsed.rows;

  // 3. Kumpulkan kecamatan & desa unik dari file.
  const kecFile = new Map<string, string>(); // kode_kec -> nama
  const desaFile = new Map<string, { kode_kec: string; kode_desa: string; nama: string }>(); // "kec.desa"
  for (const r of rows) {
    const kk = r.kode_kec as string;
    const kd = r.kode_desa as string;
    if (!kecFile.has(kk)) kecFile.set(kk, (r.nama_kec as string).trim());
    const key = `${kk}.${kd}`;
    if (!desaFile.has(key)) desaFile.set(key, { kode_kec: kk, kode_desa: kd, nama: (r.nama_desa as string).trim() });
  }

  // 4. Baca master yang sudah ada.
  const { data: kecAda, error: kecErr } = await db
    .from("master_kecamatan")
    .select("kec_id, kode_kec, nama_kec, is_aktif")
    .in("kode_kec", [...kecFile.keys()]);
  if (kecErr) return gagal(500, "Gagal membaca master kecamatan.");
  const kecDb = new Map<string, KecDb>((kecAda as KecDb[]).map((k) => [k.kode_kec.trim(), k]));

  const desaDb = new Map<string, DesaDb>(); // "kode_kec.kode_desa"
  const kecIdAda = [...kecDb.values()].map((k) => k.kec_id);
  const kodeKecDariId = new Map<string, string>([...kecDb.values()].map((k) => [k.kec_id, k.kode_kec.trim()]));
  for (const ids of potong(kecIdAda, CHUNK_IN)) {
    for (let from = 0; ; from += 1000) {
      const { data, error } = await db
        .from("master_desa")
        .select("desa_id, kec_id, kode_desa, nama_desa")
        .in("kec_id", ids)
        .order("desa_id")
        .range(from, from + 999);
      if (error) return gagal(500, "Gagal membaca master desa.");
      for (const d of data as DesaDb[]) {
        desaDb.set(`${kodeKecDariId.get(d.kec_id)}.${d.kode_desa.trim()}`, d);
      }
      if (!data || data.length < 1000) break;
    }
  }

  const slsDb = new Map<string, SlsDb>();
  for (const ids of potong(rows.map((r) => r.id_sub_sls as string), CHUNK_IN)) {
    const { data, error } = await db.from("master_sub_sls").select("id_sub_sls, nama_sls, is_aktif").in("id_sub_sls", ids);
    if (error) return gagal(500, "Gagal membaca master Sub SLS.");
    for (const s of data as SlsDb[]) slsDb.set(s.id_sub_sls.trim(), s);
  }

  // 5. Cek konflik nama dengan master (kecuali mode perbarui).
  if (!perbarui) {
    const konflik: ExcelRowError[] = [];
    for (const [kode, nama] of kecFile) {
      const ada = kecDb.get(kode);
      if (ada && ada.nama_kec.trim().toLowerCase() !== nama.toLowerCase()) {
        konflik.push({
          baris: 0,
          kolom: "nama_kec",
          pesan: `Kode kecamatan ${kode} di master bernama "${ada.nama_kec}", di file "${nama}". Samakan nama, atau centang "Perbarui" untuk menimpa.`,
        });
      }
    }
    for (const [key, d] of desaFile) {
      const ada = desaDb.get(key);
      if (ada && ada.nama_desa.trim().toLowerCase() !== d.nama.toLowerCase()) {
        konflik.push({
          baris: 0,
          kolom: "nama_desa",
          pesan: `Kode desa ${key} di master bernama "${ada.nama_desa}", di file "${d.nama}". Samakan nama, atau centang "Perbarui" untuk menimpa.`,
        });
      }
    }
    if (konflik.length > 0) {
      return gagal(422, "Nama wilayah di file berbeda dengan master. Tidak ada data yang disimpan.", {
        jumlahError: konflik.length,
        errors: konflik.slice(0, MAX_ERRORS_DIKIRIM),
      });
    }
  }

  // 6. Tentukan baris Sub SLS yang ditulis.
  const barisBaru = rows.filter((r) => !slsDb.has(r.id_sub_sls as string));
  const barisAda = rows.filter((r) => slsDb.has(r.id_sub_sls as string));
  const dilewati = perbarui ? 0 : barisAda.length;
  const barisTulis = perbarui ? rows : barisBaru;

  // Kecamatan/desa yang dipakai baris yang ditulis.
  const kecDipakai = new Set(barisTulis.map((r) => r.kode_kec as string));
  const desaDipakai = new Set(barisTulis.map((r) => `${r.kode_kec}.${r.kode_desa}`));

  // Catatan log: dibuat juga bila gagal di tengah, berisi yang sudah tersimpan.
  const userId = (await verifySession())?.userId;
  const tersimpan = { kecamatanBaru: 0, desaBaru: 0, dibuat: 0, diperbarui: 0 };
  const namaLama: [string, string, string][] = []; // [kode/ID, nama lama, nama baru]
  const diaktifkan: string[] = [];
  const catat = (selesai: boolean) =>
    catatAudit(req, { userId, aksi: "SUB_SLS_IMPOR", entitas: "master_sub_sls", entitasId: null, ringkasan: `Impor Sub SLS${selesai ? "" : " (gagal sebagian)"}: ${tersimpan.dibuat} baru, ${tersimpan.diperbarui} diperbarui`, metadata: { ...tersimpan, kecamatanDiaktifkan: diaktifkan, jumlahNamaDiganti: namaLama.length, namaDiganti: namaLama.slice(0, 1000) }, maksMetadata: 100000 });
  const gagalTulis = (pesan: string) => {
    if (Object.values(tersimpan).some(Boolean) || namaLama.length || diaktifkan.length) catat(false);
    return gagal(500, pesan);
  };

  // 7. Tulis kecamatan.
  let kecamatanBaru = 0;
  const kecBaru = [...kecDipakai]
    .filter((k) => !kecDb.has(k))
    .map((k) => ({ kode_kec: k, nama_kec: kecFile.get(k) as string, is_aktif: true }));
  if (kecBaru.length > 0) {
    const { data, error } = await db.from("master_kecamatan").insert(kecBaru).select("kec_id, kode_kec, nama_kec, is_aktif");
    if (error) return gagal(500, "Gagal menyimpan kecamatan baru. Tidak ada Sub SLS yang disimpan.");
    for (const k of data as KecDb[]) {
      kecDb.set(k.kode_kec.trim(), k);
      kodeKecDariId.set(k.kec_id, k.kode_kec.trim());
    }
    kecamatanBaru = kecBaru.length;
    tersimpan.kecamatanBaru = kecBaru.length;
  }
  const kecUbah = [...kecDipakai]
    .map((k) => kecDb.get(k) as KecDb)
    .filter((k) => k && (!k.is_aktif || (perbarui && k.nama_kec.trim() !== (kecFile.get(k.kode_kec.trim()) as string))))
    .filter((k) => !kecBaru.some((b) => b.kode_kec === k.kode_kec.trim()))
    .map((k) => ({
      kec_id: k.kec_id,
      kode_kec: k.kode_kec,
      nama_kec: perbarui ? (kecFile.get(k.kode_kec.trim()) as string) : k.nama_kec,
      is_aktif: true,
    }));
  if (kecUbah.length > 0) {
    const { error } = await db.from("master_kecamatan").upsert(kecUbah);
    if (error) return gagalTulis("Gagal memperbarui kecamatan. Unggah ulang file yang sama.");
    for (const u of kecUbah) {
      const lama = kecDb.get(u.kode_kec.trim()) as KecDb;
      if (!lama.is_aktif) diaktifkan.push(u.nama_kec);
      if (lama.nama_kec.trim() !== u.nama_kec.trim()) namaLama.push([u.kode_kec.trim(), lama.nama_kec, u.nama_kec]);
    }
  }

  // 8. Tulis desa.
  let desaBaru = 0;
  const desaInsert = [...desaDipakai]
    .filter((k) => !desaDb.has(k))
    .map((k) => {
      const d = desaFile.get(k)!;
      return {
        kec_id: (kecDb.get(d.kode_kec) as KecDb).kec_id,
        kode_desa: d.kode_desa,
        nama_desa: d.nama,
      };
    });
  for (const bagian of potong(desaInsert, CHUNK)) {
    const { data, error } = await db.from("master_desa").insert(bagian).select("desa_id, kec_id, kode_desa, nama_desa");
    if (error) return gagalTulis("Gagal menyimpan desa baru. Unggah ulang file yang sama untuk melanjutkan.");
    for (const d of data as DesaDb[]) desaDb.set(`${kodeKecDariId.get(d.kec_id)}.${d.kode_desa.trim()}`, d);
    desaBaru += bagian.length;
    tersimpan.desaBaru = desaBaru;
  }
  if (perbarui) {
    const desaUbah = [...desaDipakai]
      .map((k) => ({ k, ada: desaDb.get(k) as DesaDb, nama: desaFile.get(k)!.nama }))
      .filter((x) => x.ada && x.ada.nama_desa.trim() !== x.nama)
      .map((x) => ({ desa_id: x.ada.desa_id, kec_id: x.ada.kec_id, kode_desa: x.ada.kode_desa, nama_desa: x.nama }));
    for (const bagian of potong(desaUbah, CHUNK)) {
      const { error } = await db.from("master_desa").upsert(bagian);
      if (error) return gagalTulis("Gagal memperbarui desa. Unggah ulang file yang sama.");
      for (const u of bagian) {
        const k = `${kodeKecDariId.get(u.kec_id)}.${u.kode_desa.trim()}`;
        namaLama.push([k, desaDb.get(k)?.nama_desa ?? "", u.nama_desa]);
      }
    }
  }

  // 9. Tulis Sub SLS.
  const kecIdDari = (kode: string) => (kecDb.get(kode) as KecDb).kec_id;
  const buatBaris = (r: (typeof rows)[number]) => {
    const lama = slsDb.get(r.id_sub_sls as string);
    const desa = desaDb.get(`${r.kode_kec}.${r.kode_desa}`) as DesaDb | undefined;
    return {
      id_sub_sls: r.id_sub_sls as string,
      kode_prov: r.kode_prov as string,
      kode_kab: r.kode_kab as string,
      kode_kec: r.kode_kec as string,
      kode_desa: r.kode_desa as string,
      kode_sls: r.kode_sls as string,
      kode_sub_sls: r.kode_sub_sls as string,
      kec_id: kecIdDari(r.kode_kec as string),
      desa_id: desa?.desa_id as string,
      nama_sls: (r.nama_sls as string | null) ?? lama?.nama_sls ?? null,
      is_aktif: true,
    };
  };

  const tulisBaru = barisTulis.filter((r) => !slsDb.has(r.id_sub_sls as string)).map(buatBaris);
  const tulisUbah = barisTulis.filter((r) => slsDb.has(r.id_sub_sls as string)).map(buatBaris);

  if ([...tulisBaru, ...tulisUbah].some((b) => !b.desa_id)) {
    return gagalTulis("Desa tidak ditemukan setelah disimpan. Unggah ulang file yang sama.");
  }

  for (const bagian of potong(tulisBaru, CHUNK)) {
    const { error } = await db.from("master_sub_sls").insert(bagian);
    if (error) return gagalTulis("Gagal menyimpan Sub SLS. Unggah ulang file yang sama: baris yang sudah masuk akan dilewati.");
    tersimpan.dibuat += bagian.length;
  }
  for (const bagian of potong(tulisUbah, CHUNK)) {
    const { error } = await db.from("master_sub_sls").upsert(bagian);
    if (error) return gagalTulis("Gagal memperbarui Sub SLS. Unggah ulang file yang sama.");
    tersimpan.diperbarui += bagian.length;
    for (const b of bagian) {
      const lama = slsDb.get(b.id_sub_sls)?.nama_sls ?? "";
      if (lama !== (b.nama_sls ?? "")) namaLama.push([b.id_sub_sls, lama, b.nama_sls ?? ""]);
    }
  }

  catat(true);
  return NextResponse.json({
    ok: true,
    totalBaris: parsed.totalBaris,
    kecamatanBaru,
    desaBaru,
    subSlsBaru: tulisBaru.length,
    diperbarui: tulisUbah.length,
    dilewati,
    kecamatanDiaktifkan: diaktifkan,
  });
}
