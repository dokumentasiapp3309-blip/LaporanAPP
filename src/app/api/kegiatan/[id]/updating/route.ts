// 12.1 — Updating SLS.
//  GET    -> { arsip, pengelola, items[], petugas[] }  (petugas[] hanya untuk pengelola)
//  GET    ?master=kec | ?master=desa&kec_id= | ?master=sls&desa_id= -> { pilihan[{id,nama,kode?}] } (kode: kecamatan & desa)  pengelola (12.2)
//  POST   { tugas_id, id_sub_sls[], dilihat{id:tugas_id} } -> { ok, dibagi, terkunci }  pengelola; status dipertahankan; SLS bersampel tidak dipindah
//  DELETE { id_sub_sls[] }           -> { ok, dihapus, dipertahankan, bersampel } pengelola; hanya yang BELUM dan tanpa sampel
//  PATCH  { id_sub_sls, status }     -> { ok, status }              pengelola atau petugas pemilik SLS
// id_pegawai tidak pernah diambil/dikirim.
import { NextRequest, NextResponse } from "next/server";
import { galat } from "@/lib/perjadin-akses";
import { getSupabaseAdmin } from "@/lib/supabase";
import { ambilSemua, potong } from "@/lib/supabase-util";
import { teksDomisili, type ProfilDomisili } from "@/lib/domisili";
import { ambilTugas, periksaUpdating as periksa, petaBaris, slsBersampel, tolakKelola, type CtxUpdating as Ctx } from "@/lib/updating-akses";
import { RE_UUID } from "@/lib/validators";
import { bacaDaftarSls, MAKS_SLS_SEKALI, statusUpdatingSah } from "@/lib/updating";
import { catatAudit } from "@/lib/audit";

interface BarisUpdating {
  id_sub_sls: string;
  tugas_id: string | null;
  status: string;
  status_at: string | null;
}

async function bacaBody(req: NextRequest): Promise<Record<string, unknown>> {
  const b: unknown = await req.json().catch(() => null);
  return b && typeof b === "object" ? (b as Record<string, unknown>) : {};
}

/** 12.2 — Pilihan wilayah dari master untuk membagi SLS: kecamatan -> desa -> SLS aktif. */
async function pilihanMaster(tingkat: string, sp: URLSearchParams): Promise<NextResponse> {
  const sb = getSupabaseAdmin();
  const urut = (a: { nama: string }, b: { nama: string }) => a.nama.localeCompare(b.nama, "id", { numeric: true });
  if (tingkat === "kec") {
    const rows = await ambilSemua<{ kec_id: string; kode_kec: string; nama_kec: string; is_aktif: boolean }>((a, b) =>
      sb.from("master_kecamatan").select("kec_id, kode_kec, nama_kec, is_aktif").order("kec_id").range(a, b),
    );
    return NextResponse.json({ pilihan: rows.filter((x) => x.is_aktif !== false).map((x) => ({ id: x.kec_id, kode: x.kode_kec, nama: x.nama_kec })).sort(urut) });
  }
  if (tingkat === "desa") {
    const kecId = sp.get("kec_id") ?? "";
    if (!kecId || kecId.length > 50) return galat(400, "Kecamatan tidak valid.");
    const rows = await ambilSemua<{ desa_id: string; kode_desa: string; nama_desa: string }>((a, b) =>
      sb.from("master_desa").select("desa_id, kode_desa, nama_desa").eq("kec_id", kecId).order("desa_id").range(a, b),
    );
    return NextResponse.json({ pilihan: rows.map((x) => ({ id: x.desa_id, kode: x.kode_desa, nama: x.nama_desa })).sort(urut) });
  }
  if (tingkat === "sls") {
    const desaId = sp.get("desa_id") ?? "";
    if (!desaId || desaId.length > 50) return galat(400, "Desa tidak valid.");
    const rows = await ambilSemua<{ id_sub_sls: string; nama_sls: string | null; is_aktif: boolean }>((a, b) =>
      sb.from("master_sub_sls").select("id_sub_sls, nama_sls, is_aktif").eq("desa_id", desaId).order("id_sub_sls").range(a, b),
    );
    return NextResponse.json({ pilihan: rows.filter((x) => x.is_aktif !== false).map((x) => ({ id: x.id_sub_sls, nama: x.nama_sls ?? "" })) });
  }
  return galat(400, "Permintaan tidak dikenal.");
}

export async function GET(req: NextRequest, ctx: Ctx) {
  try {
    const p = await periksa(ctx);
    if ("res" in p) return p.res;
    const { c } = p;
    const master = req.nextUrl.searchParams.get("master");
    if (master !== null) {
      if (!c.pengelola) return galat(403, "Hanya pengelola kegiatan yang dapat membagi SLS.");
      return await pilihanMaster(master, req.nextUrl.searchParams);
    }
    const sb = getSupabaseAdmin();
    const tugas = await ambilTugas(c.id);
    // Selain pengelola/Viewer: hanya SLS milik sendiri atau milik binaan.
    const tampak = new Set(tugas.filter((t) => t.user_id === c.uid || t.pengawas_id === c.uid).map((t) => t.tugas_id));
    if (!c.lihatSemua && tampak.size === 0) return galat(403, "Anda tidak memiliki SLS pada kegiatan ini.");

    // Selain pengelola/Viewer, saringan petugas dikerjakan database.
    const baca = (milik?: string[]) =>
      ambilSemua<BarisUpdating>((a, b) => {
        let q = sb.from("updating_sls").select("id_sub_sls, tugas_id, status, status_at").eq("kegiatan_id", c.id);
        if (milik) q = q.in("tugas_id", milik);
        return q.order("id_sub_sls").range(a, b);
      });
    const rows = c.lihatSemua ? await baca() : (await Promise.all(potong(Array.from(tampak), 100).map((bagian) => baca(bagian)))).flat();

    const [sls, user] = await Promise.all([
      petaBaris("master_sub_sls", "id_sub_sls", "nama_sls, kec_id, desa_id", rows.map((r) => r.id_sub_sls)),
      petaBaris("users", "user_id", "nama_lengkap, status_pegawai", tugas.filter((t) => c.lihatSemua || tampak.has(t.tugas_id)).flatMap((t) => [t.user_id, t.pengawas_id])),
    ]);
    const [kec, desa] = await Promise.all([
      petaBaris("master_kecamatan", "kec_id", "nama_kec", Array.from(sls.values(), (w) => w.kec_id)),
      petaBaris("master_desa", "desa_id", "nama_desa", Array.from(sls.values(), (w) => w.desa_id)),
    ]);
    const namaTugas = new Map(tugas.map((t) => [t.tugas_id, user.get(t.user_id)?.nama_lengkap ?? ""]));
    const pengawasDari = new Map(tugas.map((t) => [t.tugas_id, t.pengawas_id]));
    const milikSaya = new Set(tugas.filter((t) => t.user_id === c.uid).map((t) => t.tugas_id));

    const items = rows.map((r) => {
      const w = sls.get(r.id_sub_sls);
      const milik = r.tugas_id !== null && milikSaya.has(r.tugas_id);
      const pengawasId = r.tugas_id ? (pengawasDari.get(r.tugas_id) ?? null) : null;
      return {
        id_sub_sls: r.id_sub_sls,
        nama_sls: w?.nama_sls ?? "",
        nama_desa: desa.get(w?.desa_id ?? "")?.nama_desa ?? "",
        nama_kec: kec.get(w?.kec_id ?? "")?.nama_kec ?? "",
        tugas_id: r.tugas_id,
        nama_petugas: r.tugas_id ? (namaTugas.get(r.tugas_id) ?? "") : "",
        pengawas_id: pengawasId,
        nama_pengawas: pengawasId ? (user.get(pengawasId)?.nama_lengkap ?? "") : "",
        status: r.status,
        status_at: r.status_at,
        milik,
        bisa_ubah: !c.arsip && (c.pengelola || milik),
      };
    });
    const pencacah = c.pengelola ? tugas.filter((t) => t.status_tugas === "PENDATAAN") : [];
    // Domisili singkat (hanya wilayah) untuk membedakan nama yang sama.
    const profil = await petaBaris("mitra_profil", "user_id", "domisili_dalam, kab_nama, kec_nama, desa_nama", pencacah.map((t) => t.user_id));
    const petugas = pencacah
      .map((t) => ({
        tugas_id: t.tugas_id,
        nama: namaTugas.get(t.tugas_id) ?? "",
        status_pegawai: user.get(t.user_id)?.status_pegawai ?? "",
        domisili: profil.has(t.user_id) ? teksDomisili(profil.get(t.user_id) as unknown as ProfilDomisili) : "",
      }))
      .sort((a, b) => a.nama.localeCompare(b.nama, "id"));

    return NextResponse.json({ arsip: c.arsip, pengelola: c.pengelola, items, petugas });
  } catch (e) {
    console.error("[updating GET]", e);
    return galat(500, "Gagal memuat daftar updating SLS.");
  }
}

export async function POST(req: NextRequest, ctx: Ctx) {
  try {
    const p = await periksa(ctx);
    if ("res" in p) return p.res;
    const { c } = p;
    const tolak = tolakKelola(c);
    if (tolak) return tolak;

    const body = await bacaBody(req);
    const tugasId = typeof body.tugas_id === "string" ? body.tugas_id : "";
    if (!RE_UUID.test(tugasId)) return galat(400, "Pilih petugas tujuan.");
    const ids = bacaDaftarSls(body.id_sub_sls);
    if (!ids) return galat(400, `Pilih 1 sampai ${MAKS_SLS_SEKALI} SLS.`);

    const sb = getSupabaseAdmin();
    const { data: tugas, error: eTugas } = await sb
      .from("penugasan_petugas")
      .select("tugas_id, status_tugas")
      .eq("kegiatan_id", c.id)
      .eq("tugas_id", tugasId)
      .maybeSingle();
    if (eTugas) throw new Error(eTugas.message);
    if (!tugas) return galat(400, "Petugas tujuan tidak ada di Penugasan kegiatan ini.");
    if (tugas.status_tugas !== "PENDATAAN") return galat(400, "SLS hanya dapat dibagi ke Pencacah.");

    const sah = new Set<string>();
    for (const bagian of potong(ids, 100)) {
      const { data, error } = await sb.from("master_sub_sls").select("id_sub_sls, is_aktif").in("id_sub_sls", bagian);
      if (error) throw new Error(error.message);
      for (const w of data ?? []) if (w.is_aktif !== false) sah.add(String(w.id_sub_sls));
    }
    const asing = ids.filter((x) => !sah.has(x));
    if (asing.length) {
      return galat(422, `SLS tidak ada di master Sub SLS atau nonaktif: ${asing.slice(0, 5).join(", ")}${asing.length > 5 ? ", …" : ""}.`);
    }

    const lama = new Map<string, string | null>();
    for (const bagian of potong(ids, 100)) {
      const { data, error } = await sb.from("updating_sls").select("id_sub_sls, tugas_id").eq("kegiatan_id", c.id).in("id_sub_sls", bagian);
      if (error) throw new Error(error.message);
      for (const r of data ?? []) lama.set(String(r.id_sub_sls), r.tugas_id as string | null);
    }
    // Pemilik harus masih sama dengan yang dilihat pengelola di layarnya.
    const dilihat = (body.dilihat && typeof body.dilihat === "object" ? body.dilihat : {}) as Record<string, unknown>;
    const dipegangLain = ids.filter((x) => lama.get(x) && lama.get(x) !== tugasId);
    if (dipegangLain.some((x) => lama.get(x) !== dilihat[x])) return galat(409, "Pembagian SLS baru saja berubah. Muat ulang daftar.");

    const bersampel = await slsBersampel(c.id, dipegangLain);
    const masuk = ids.filter((x) => !bersampel.has(x));
    // Kolom status tidak dikirim: baris baru memakai default BELUM, baris lama hanya berganti petugas.
    if (masuk.length) {
      const { error } = await sb
        .from("updating_sls")
        .upsert(
          masuk.map((x) => ({ kegiatan_id: c.id, id_sub_sls: x, tugas_id: tugasId })),
          { onConflict: "kegiatan_id,id_sub_sls" },
        );
      if (error) throw new Error(error.message);
      catatAudit(req, { userId: c.uid, aksi: "UPDATING_BAGI", entitas: "updating_sls", entitasId: null, kegiatanId: c.id, ringkasan: `Bagi ${masuk.length} SLS`, metadata: { tugas_id: tugasId, id_sub_sls: masuk }, maksMetadata: 20000 });
    }
    return NextResponse.json({ ok: true, dibagi: masuk.length, terkunci: bersampel.size });
  } catch (e) {
    console.error("[updating POST]", e);
    return galat(500, "Gagal membagi SLS.");
  }
}

export async function DELETE(req: NextRequest, ctx: Ctx) {
  try {
    const p = await periksa(ctx);
    if ("res" in p) return p.res;
    const { c } = p;
    const tolak = tolakKelola(c);
    if (tolak) return tolak;

    const ids = bacaDaftarSls((await bacaBody(req)).id_sub_sls);
    if (!ids) return galat(400, `Pilih 1 sampai ${MAKS_SLS_SEKALI} SLS.`);

    const sb = getSupabaseAdmin();
    const bersampel = await slsBersampel(c.id, ids);
    const terhapus: string[] = [];
    for (const bagian of potong(ids.filter((x) => !bersampel.has(x)), 100)) {
      const { data, error } = await sb
        .from("updating_sls")
        .delete()
        .eq("kegiatan_id", c.id)
        .eq("status", "BELUM")
        .in("id_sub_sls", bagian)
        .select("id_sub_sls");
      if (error) throw new Error(error.message);
      for (const r of data ?? []) terhapus.push(String(r.id_sub_sls));
    }
    const dihapus = terhapus.length;
    catatAudit(req, { userId: c.uid, aksi: "UPDATING_HAPUS", entitas: "updating_sls", entitasId: null, kegiatanId: c.id, ringkasan: `Hapus ${dihapus} SLS dari pembagian`, metadata: { id_sub_sls: terhapus }, maksMetadata: 20000 });
    return NextResponse.json({ ok: true, dihapus, dipertahankan: ids.length - dihapus, bersampel: bersampel.size });
  } catch (e) {
    console.error("[updating DELETE]", e);
    return galat(500, "Gagal membatalkan pembagian SLS.");
  }
}

export async function PATCH(req: NextRequest, ctx: Ctx) {
  try {
    const p = await periksa(ctx);
    if ("res" in p) return p.res;
    const { c } = p;
    if (c.arsip) return galat(409, "Kegiatan sudah diarsipkan.");

    const body = await bacaBody(req);
    const idSls = typeof body.id_sub_sls === "string" ? body.id_sub_sls.trim() : "";
    if (!idSls) return galat(400, "SLS tidak valid.");
    const status = body.status;
    if (!statusUpdatingSah(status)) return galat(422, "Status harus BELUM, SEDANG, atau SELESAI.");

    const sb = getSupabaseAdmin();
    const { data: baris, error: eBaca } = await sb
      .from("updating_sls")
      .select("tugas_id, status")
      .eq("kegiatan_id", c.id)
      .eq("id_sub_sls", idSls)
      .maybeSingle();
    if (eBaca) throw new Error(eBaca.message);
    if (!baris) return galat(404, "SLS belum dibagi pada kegiatan ini.");

    if (!c.pengelola) {
      const milik = (await ambilTugas(c.id)).some((t) => t.user_id === c.uid && t.tugas_id === baris.tugas_id);
      if (!milik) return galat(403, "Anda tidak berhak mengubah SLS ini.");
      // 12.4: setelah sampelnya masuk, pembatalan Selesai hanya oleh pengelola.
      if (baris.status === "SELESAI" && status !== "SELESAI") {
        const { count, error } = await sb
          .from("sampel_lapangan")
          .select("sampel_id", { count: "exact", head: true })
          .eq("kegiatan_id", c.id)
          .eq("id_sub_sls", idSls);
        if (error) throw new Error(error.message);
        if (count) return galat(409, "Sampel SLS ini sudah dimasukkan. Hubungi pengelola untuk membatalkan Selesai.");
      }
    }

    let q = sb
      .from("updating_sls")
      .update({ status, status_at: new Date().toISOString(), status_by: c.uid })
      .eq("kegiatan_id", c.id)
      .eq("id_sub_sls", idSls);
    // Anti balapan: petugas tidak boleh mengubah SLS yang baru saja dipindah ke orang lain.
    if (!c.pengelola) q = q.eq("tugas_id", String(baris.tugas_id));
    const { data, error } = await q.select("id_sub_sls");
    if (error) throw new Error(error.message);
    if (!data?.length) return galat(409, "Pembagian SLS baru saja berubah. Muat ulang daftar.");
    catatAudit(req, { userId: c.uid, aksi: "UPDATING_STATUS", entitas: "updating_sls", entitasId: null, kegiatanId: c.id, ringkasan: `SLS ${idSls}: ${baris.status} → ${status}`, metadata: { id_sub_sls: idSls, tugas_id: baris.tugas_id } });
    return NextResponse.json({ ok: true, status });
  } catch (e) {
    console.error("[updating PATCH]", e);
    return galat(500, "Gagal menyimpan status SLS.");
  }
}
