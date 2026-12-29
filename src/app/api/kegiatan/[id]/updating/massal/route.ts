// 12.2b — Pembagian SLS massal. Hanya pengelola.
//  GET  -> template Excel (satu baris per Pencacah, terisi SLS yang sudah dipegang)
//  POST multipart { file }                        -> pratinjau { entri, baris, galat_berkas }
//  POST json { entri[] }                          -> pratinjau
//  POST json { entri[], simpan: true, pindahkan, dilihat{id:tugas_id} } -> { ok, disimpan, dilewati, terkunci }
import { NextRequest, NextResponse } from "next/server";
import { teksDomisili, type ProfilDomisili } from "@/lib/domisili";
import { EXCEL_MAX_FILE_BYTES, EXCEL_MIME_TYPE } from "@/lib/excel";
import { galat } from "@/lib/perjadin-akses";
import { getSupabaseAdmin } from "@/lib/supabase";
import { ambilSemua, potong } from "@/lib/supabase-util";
import { ketGalat, MAKS_MASSAL, nilaiBagi, pecahSls, type EntriBagi } from "@/lib/updating";
import { ambilTugas, periksaUpdating, petaBaris, slsBersampel, tolakKelola, type CtxUpdating } from "@/lib/updating-akses";
import { bacaTemplateUpdating, buatTemplateUpdating } from "@/lib/updating-excel";
import { catatAudit } from "@/lib/audit";

export const maxDuration = 60;

async function pencacah(kegiatanId: string) {
  const tugas = (await ambilTugas(kegiatanId)).filter((t) => t.status_tugas === "PENDATAAN");
  const user = await petaBaris("users", "user_id", "nama_lengkap", tugas.map((t) => t.user_id));
  return tugas
    .map((t) => ({ tugas_id: t.tugas_id, user_id: t.user_id, nama: user.get(t.user_id)?.nama_lengkap ?? "" }))
    .sort((a, b) => a.nama.localeCompare(b.nama, "id"));
}

async function pemilikSls(kegiatanId: string) {
  const sb = getSupabaseAdmin();
  const rows = await ambilSemua<{ id_sub_sls: string; tugas_id: string | null }>((a, b) =>
    sb.from("updating_sls").select("id_sub_sls, tugas_id").eq("kegiatan_id", kegiatanId).order("id_sub_sls").range(a, b),
  );
  return new Map(rows.map((r) => [r.id_sub_sls, r.tugas_id]));
}

export async function GET(_req: NextRequest, ctx: CtxUpdating) {
  try {
    const p = await periksaUpdating(ctx);
    if ("res" in p) return p.res;
    const tolak = tolakKelola(p.c);
    if (tolak) return tolak;

    const [petugas, pemilik] = await Promise.all([pencacah(p.c.id), pemilikSls(p.c.id)]);
    if (!petugas.length) return galat(409, "Belum ada Pencacah pada kegiatan ini.");
    const profil = await petaBaris("mitra_profil", "user_id", "domisili_dalam, kab_nama, kec_nama, desa_nama", petugas.map((t) => t.user_id));
    const buf = buatTemplateUpdating(
      petugas.map((t) => ({
        tugas_id: t.tugas_id,
        nama: t.nama,
        domisili: profil.has(t.user_id) ? teksDomisili(profil.get(t.user_id) as unknown as ProfilDomisili) : "",
        daftar_sls: Array.from(pemilik).filter(([, milik]) => milik === t.tugas_id).map(([id]) => id).join(", "),
      })),
    );
    return new NextResponse(new Uint8Array(buf), {
      headers: {
        "Content-Type": EXCEL_MIME_TYPE,
        "Content-Disposition": 'attachment; filename="template_bagi_sls.xlsx"',
        "Cache-Control": "no-store",
      },
    });
  } catch (e) {
    console.error("[updating massal GET]", e);
    return galat(500, "Gagal membuat template.");
  }
}

export async function POST(req: NextRequest, ctx: CtxUpdating) {
  try {
    const p = await periksaUpdating(ctx);
    if ("res" in p) return p.res;
    const { c } = p;
    const tolak = tolakKelola(c);
    if (tolak) return tolak;

    const petugas = await pencacah(c.id);
    const nama = new Map(petugas.map((t) => [t.tugas_id, t.nama]));
    let entri: EntriBagi[];
    let galatBerkas: string[] = [];
    let simpan = false;
    let pindahkan = false;
    let dilihat: Record<string, unknown> = {};

    if (req.headers.get("content-type")?.startsWith("multipart/form-data")) {
      const berkas = (await req.formData()).get("file");
      if (!(berkas instanceof File)) return galat(400, "File Excel belum dipilih.");
      if (berkas.size > EXCEL_MAX_FILE_BYTES) return galat(413, "Ukuran file terlalu besar.");
      const h = bacaTemplateUpdating(Buffer.from(await berkas.arrayBuffer()), petugas);
      entri = h.entri;
      galatBerkas = h.galat.slice(0, 50);
    } else {
      const b = (await req.json().catch(() => null)) as { entri?: unknown; simpan?: unknown; pindahkan?: unknown; dilihat?: unknown } | null;
      const daftar = Array.isArray(b?.entri) ? (b.entri as Partial<EntriBagi>[]) : [];
      if (!daftar.length || !daftar.every((e) => typeof e?.tugas_id === "string" && typeof e.teks === "string")) return galat(400, "Daftar SLS tidak valid.");
      entri = daftar as EntriBagi[];
      simpan = b?.simpan === true;
      pindahkan = b?.pindahkan === true;
      if (b?.dilihat && typeof b.dilihat === "object") dilihat = b.dilihat as Record<string, unknown>;
      if (!entri.every((e) => nama.has(e.tugas_id))) return galat(400, "SLS hanya dapat dibagi ke Pencacah kegiatan ini.");
    }

    const ids = Array.from(new Set(entri.flatMap((e) => pecahSls(e.teks))));
    // Batas kasar saja; batas MAKS_MASSAL dikenakan pada yang benar-benar baru/pindah.
    if (ids.length > 20000) return galat(400, "Daftar SLS terlalu panjang.");
    const master = await petaBaris("master_sub_sls", "id_sub_sls", "nama_sls, kec_id, desa_id, is_aktif", ids.filter((x) => /^\d{16}$/.test(x)));
    // is_aktif boolean dari DB; petaBaris bertipe teks, jadi bandingkan sebagai unknown.
    const sah = new Set(Array.from(master).filter(([, w]) => (w.is_aktif as unknown) !== false).map(([id]) => id));
    const pemilik = await pemilikSls(c.id);
    const bersampel = await slsBersampel(c.id, ids.filter((x) => pemilik.get(x)));
    const nilai = nilaiBagi(entri, sah, pemilik, bersampel);
    if (nilai.filter((x) => x.ket === "BARU" || x.ket === "PINDAH").length > MAKS_MASSAL) {
      return galat(400, `Maksimal ${MAKS_MASSAL} SLS baru atau pindah sekali proses.`);
    }

    if (simpan) {
      if (nilai.some((x) => ketGalat(x.ket))) return galat(422, "Masih ada ID bermasalah. Periksa ulang daftar.");
      const masuk = nilai.filter((x) => x.ket === "BARU" || (pindahkan && x.ket === "PINDAH"));
      if (masuk.some((x) => pemilik.get(x.id_sub_sls) && pemilik.get(x.id_sub_sls) !== dilihat[x.id_sub_sls])) {
        return galat(409, "Pembagian SLS berubah sejak pratinjau. Periksa ulang daftar.");
      }
      const sb = getSupabaseAdmin();
      for (const bagian of potong(masuk, 500)) {
        // Status tidak dikirim: baris baru memakai default BELUM, pindah petugas mempertahankan status.
        const { error } = await sb.from("updating_sls").upsert(
          bagian.map((x) => ({ kegiatan_id: c.id, id_sub_sls: x.id_sub_sls, tugas_id: x.tugas_id })),
          { onConflict: "kegiatan_id,id_sub_sls" },
        );
        if (error) throw new Error(error.message);
      }
      catatAudit(req, { userId: c.uid, aksi: "UPDATING_MASSAL", entitas: "updating_sls", entitasId: null, kegiatanId: c.id, ringkasan: `Pembagian massal ${masuk.length} SLS`, metadata: { bagi: masuk.map((x) => [x.id_sub_sls, x.tugas_id]) }, maksMetadata: 200000 });
      return NextResponse.json({ ok: true, disimpan: masuk.length, dilewati: pindahkan ? 0 : nilai.filter((x) => x.ket === "PINDAH").length, terkunci: nilai.filter((x) => x.ket === "TERKUNCI").length });
    }

    const [kec, desa] = await Promise.all([
      petaBaris("master_kecamatan", "kec_id", "nama_kec", Array.from(master.values(), (w) => w.kec_id)),
      petaBaris("master_desa", "desa_id", "nama_desa", Array.from(master.values(), (w) => w.desa_id)),
    ]);
    const baris = nilai.map((x) => {
      const w = master.get(x.id_sub_sls);
      const lama = pemilik.get(x.id_sub_sls);
      return {
        ...x,
        nama_sls: w?.nama_sls ?? "",
        nama_desa: desa.get(w?.desa_id ?? "")?.nama_desa ?? "",
        nama_kec: kec.get(w?.kec_id ?? "")?.nama_kec ?? "",
        pemilik_id: lama ?? null,
        pemilik_lama: lama ? (nama.get(lama) ?? "") : "",
      };
    });
    return NextResponse.json({ entri, baris, galat_berkas: galatBerkas });
  } catch (e) {
    console.error("[updating massal POST]", e);
    return galat(500, "Gagal memproses daftar SLS.");
  }
}
