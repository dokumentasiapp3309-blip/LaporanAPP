import { NextResponse } from "next/server";
import { catatAudit } from "@/lib/audit";
import { aksesPersediaan } from "@/lib/persediaan/akses";
import { identitasKantor } from "@/lib/persediaan/ttd";
import { getSupabaseAdmin } from "@/lib/supabase";
import { ambilSemua } from "@/lib/supabase-util";

type Db = ReturnType<typeof getSupabaseAdmin>;
type Orang = { user_id: string; nama_lengkap: string | null; id_pegawai: string | null; role_global: string | null };
type Tim = { tim_id: string; nama: string };
type Anggota = { user_id: string; tim_id: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// [kolom, sebutan, panjang maksimum, wajib]
const ISIAN_KANTOR = [
  ["nama_kabupaten", "Nama kabupaten/kota", 60, true],
  ["alamat", "Alamat", 150, false],
  ["web", "Alamat web", 80, false],
  ["email", "E-mail", 80, false],
  ["kota_ttd", "Kota tanda tangan", 40, true],
  ["kode_kantor", "Kode kantor", 10, true],
] as const;

const gagal = (error: string, status = 400) => NextResponse.json({ error }, { status });

/** Hanya pengelola atau Admin. Mengembalikan akses, atau respons galat. */
async function periksa() {
  try {
    const akses = await aksesPersediaan();
    return akses?.pengelola ? akses : gagal("Khusus pengelola persediaan atau Admin.", 403);
  } catch (e) {
    console.error("[persediaan/pengaturan]", e);
    return gagal("Gagal memeriksa sesi. Muat ulang atau login lagi.", 401);
  }
}

/** Semua ASN aktif. status_pegawai kosong dihitung ASN, sama seperti aksesPersediaan(). */
async function asnAktif(sb: Db) {
  const baris = await ambilSemua<Orang>((a, b) =>
    sb.from("users").select("user_id, nama_lengkap, id_pegawai, role_global")
      .eq("is_aktif", true).or("status_pegawai.is.null,status_pegawai.neq.MITRA")
      .order("nama_lengkap").order("user_id").range(a, b),
  );
  return baris.map((u) => ({ ...u, user_id: String(u.user_id) }));
}

const ringkas = (u: Orang) => ({ user_id: u.user_id, nama: u.nama_lengkap ?? "", nip: u.id_pegawai ?? "" });

const daftarTim = (sb: Db) =>
  ambilSemua<Tim>((a, b) => sb.from("tim_persediaan").select("tim_id, nama").order("nama").order("tim_id").range(a, b));
const daftarAnggota = (sb: Db) =>
  ambilSemua<Anggota>((a, b) => sb.from("tim_ketua").select("user_id, tim_id").order("user_id").range(a, b));
const daftarPengelola = (sb: Db) =>
  ambilSemua<{ user_id: string }>((a, b) => sb.from("pengelola_persediaan").select("user_id").order("user_id").range(a, b));

export async function GET() {
  const akses = await periksa();
  if (akses instanceof NextResponse) return akses;
  try {
    const sb = getSupabaseAdmin();
    const [asn, tim, anggota, ttd, pengelola, barang, kantor] = await Promise.all([
      asnAktif(sb),
      daftarTim(sb),
      daftarAnggota(sb),
      sb.from("pengaturan_persediaan").select("pengelola_ttd_id, kasubbag_id, kepala_id").eq("id", 1).maybeSingle(),
      daftarPengelola(sb),
      ambilSemua<{ barang_id: string; nama: string; satuan: string; kode: string | null }>((a, b) =>
        sb.from("barang").select("barang_id, nama, satuan, kode").eq("aktif", true).order("nama").order("barang_id").range(a, b),
      ),
      identitasKantor(),
    ]);
    if (ttd.error) throw new Error(ttd.error.message);
    const ketua = asn.filter((u) => u.role_global === "KETUA_TIM");
    const idKetua = new Set(ketua.map((u) => u.user_id));
    const idAsn = new Set(asn.map((u) => u.user_id));
    return NextResponse.json({
      isAdmin: akses.isAdmin,
      // Ketua/pengelola yang sudah tidak memenuhi syarat disembunyikan, lalu terhapus saat disimpan.
      tim: tim.map((t) => ({ ...t, ketua: anggota.filter((k) => k.tim_id === t.tim_id && idKetua.has(k.user_id)).map((k) => k.user_id) })),
      ketuaOpsi: ketua.map(ringkas),
      asn: asn.map(ringkas),
      ttd: { pengelola_ttd_id: ttd.data?.pengelola_ttd_id ?? null, kasubbag_id: ttd.data?.kasubbag_id ?? null, kepala_id: ttd.data?.kepala_id ?? null },
      pengelola: pengelola.map((p) => p.user_id).filter((id) => idAsn.has(id)),
      barang,
      kantor,
    });
  } catch (e) {
    console.error("[persediaan/pengaturan]", e);
    return gagal("Gagal memuat pengaturan. Coba lagi.", 500);
  }
}

/** Array ID unik, atau null bila bentuknya salah. */
function daftarId(v: unknown): string[] | null {
  if (!Array.isArray(v) || v.length > 200 || v.some((x) => typeof x !== "string" || !x)) return null;
  return [...new Set(v as string[])];
}

export async function PUT(req: Request) {
  const akses = await periksa();
  if (akses instanceof NextResponse) return akses;

  const body: Record<string, unknown> | null = await req.json().catch(() => null);
  if (!body || typeof body !== "object") return gagal("Data tidak terbaca. Muat ulang halaman lalu coba lagi.");

  const sukses = (aksi: string, entitas: string, entitasId: string | null, ringkasan: string, metadata?: unknown) => {
    catatAudit(req, { userId: akses.userId, aksi, entitas, entitasId, ringkasan, metadata });
    return NextResponse.json({ ok: true, ...(entitasId ? { id: entitasId } : {}) });
  };

  try {
    const sb = getSupabaseAdmin();

    switch (body.aksi) {
      case "TIM_SIMPAN": {
        const nama = typeof body.nama === "string" ? body.nama.trim() : "";
        const ketua = daftarId(body.ketua);
        const idLama = body.tim_id ?? null;
        if (!nama || nama.length > 100) return gagal("Isi nama tim, paling panjang 100 huruf.");
        if (!ketua) return gagal("Daftar Ketua Tim tidak sah. Pilih ulang.");
        if (idLama !== null && (typeof idLama !== "string" || !UUID.test(idLama))) return gagal("Tim tidak dikenal. Muat ulang halaman.");

        const [asn, tim, anggota] = await Promise.all([asnAktif(sb), daftarTim(sb), daftarAnggota(sb)]);
        if (idLama && !tim.some((t) => t.tim_id === idLama)) return gagal("Tim sudah dihapus. Muat ulang halaman.", 404);
        if (tim.some((t) => t.tim_id !== idLama && t.nama.toLowerCase() === nama.toLowerCase()))
          return gagal("Nama tim sudah dipakai. Gunakan nama lain.", 409);
        for (const id of ketua) {
          const u = asn.find((x) => x.user_id === id);
          if (u?.role_global !== "KETUA_TIM") return gagal("Ada pilihan yang bukan Ketua Tim aktif. Muat ulang lalu pilih lagi.");
          const lain = anggota.find((k) => k.user_id === id && k.tim_id !== idLama);
          if (lain) {
            const namaTim = tim.find((t) => t.tim_id === lain.tim_id)?.nama ?? "lain";
            return gagal(`${u.nama_lengkap} sudah di tim ${namaTim}. Keluarkan dulu dari tim itu.`, 409);
          }
        }

        let timId = idLama as string | null;
        const simpan = timId
          ? await sb.from("tim_persediaan").update({ nama }).eq("tim_id", timId).select("tim_id").single()
          : await sb.from("tim_persediaan").insert({ nama }).select("tim_id").single();
        if (simpan.error?.code === "23505") return gagal("Nama tim sudah dipakai. Gunakan nama lain.", 409);
        if (simpan.error) throw new Error(simpan.error.message);
        timId = String(simpan.data.tim_id);

        // Tambah dulu baru buang, agar kegagalan tidak mengosongkan tim.
        const lama = anggota.filter((k) => k.tim_id === timId).map((k) => k.user_id);
        const baru = ketua.filter((id) => !lama.includes(id));
        const buang = lama.filter((id) => !ketua.includes(id));
        if (baru.length) {
          const { error } = await sb.from("tim_ketua").insert(baru.map((user_id) => ({ user_id, tim_id: timId })));
          if (error) {
            if (!idLama) await sb.from("tim_persediaan").delete().eq("tim_id", timId);
            if (error.code === "23505") return gagal("Ketua Tim baru saja dimasukkan ke tim lain. Muat ulang halaman.", 409);
            throw new Error(error.message);
          }
        }
        if (buang.length) {
          const { error } = await sb.from("tim_ketua").delete().eq("tim_id", timId).in("user_id", buang);
          if (error) throw new Error(error.message);
        }
        return sukses("PERSEDIAAN_TIM_SIMPAN", "tim_persediaan", timId, `${idLama ? "Ubah" : "Tambah"} tim ${nama}`, { ketua });
      }

      case "TIM_HAPUS": {
        const timId = body.tim_id;
        if (typeof timId !== "string" || !UUID.test(timId)) return gagal("Tim tidak dikenal. Muat ulang halaman.");
        const { data, error } = await sb.from("tim_persediaan").delete().eq("tim_id", timId).select("nama");
        if (error) throw new Error(error.message);
        if (!data?.length) return gagal("Tim sudah dihapus. Muat ulang halaman.", 404);
        return sukses("PERSEDIAAN_TIM_HAPUS", "tim_persediaan", timId, `Hapus tim ${data[0].nama}`);
      }

      case "TTD": {
        const nilai = { pengelola_ttd_id: body.pengelola_ttd_id || null, kasubbag_id: body.kasubbag_id || null, kepala_id: body.kepala_id || null };
        const [asn, kini] = await Promise.all([
          asnAktif(sb),
          sb.from("pengaturan_persediaan").select("pengelola_ttd_id, kasubbag_id, kepala_id").eq("id", 1).maybeSingle(),
        ]);
        if (kini.error) throw new Error(kini.error.message);
        for (const k of ["pengelola_ttd_id", "kasubbag_id", "kepala_id"] as const) {
          // Nilai yang tidak diganti dibiarkan, supaya tidak menghalangi penggantian yang lain.
          if (nilai[k] && nilai[k] !== kini.data?.[k] && !asn.some((u) => u.user_id === nilai[k]))
            return gagal("Penanda tangan harus ASN yang masih aktif. Pilih ulang.");
        }
        const { error } = await sb.from("pengaturan_persediaan").upsert({ id: 1, ...nilai });
        if (error) throw new Error(error.message);
        return sukses("PERSEDIAAN_TTD", "pengaturan_persediaan", null, "Ubah penanda tangan formulir persediaan", nilai);
      }

      case "KANTOR": {
        const nilai: Record<string, string> = {};
        for (const [k, label, maks, wajib] of ISIAN_KANTOR) {
          const v = typeof body[k] === "string" ? (body[k] as string).trim().replace(/\s+/g, " ") : "";
          if (wajib && !v) return gagal(`Isi ${label}.`);
          if (v.length > maks) return gagal(`${label} paling panjang ${maks} karakter.`);
          nilai[k] = v;
        }
        // Kode masuk ke nomor pengajuan, jadi tidak boleh mengandung spasi atau garis miring.
        if (!/^[A-Za-z0-9.-]+$/.test(nilai.kode_kantor)) return gagal("Kode kantor hanya boleh huruf, angka, titik, dan tanda hubung.");
        const { error } = await sb.from("pengaturan_persediaan").update(nilai).eq("id", 1);
        if (error) throw new Error(error.message);
        return sukses("PERSEDIAAN_KANTOR", "pengaturan_persediaan", null, "Ubah identitas kantor", nilai);
      }

      case "KODE_BANYAK": {
        const mentah: unknown = body.items;
        if (!Array.isArray(mentah) || !mentah.length || mentah.length > 1000)
          return gagal("Daftar kode tidak sah. Muat ulang halaman.");
        // Periksa semua dulu, agar isian yang salah tidak menyebabkan tersimpan sebagian.
        const items = new Map<string, string | null>();
        for (const x of mentah as { barang_id?: unknown; kode?: unknown }[]) {
          const id = x?.barang_id;
          if (typeof id !== "string" || !UUID.test(id)) return gagal("Barang tidak dikenal. Muat ulang halaman.");
          if (typeof x.kode !== "string" && x.kode !== null) return gagal("Kode barang tidak sah. Ketik ulang.");
          const kode = x.kode?.trim() || null;
          if (kode && kode.length > 50) return gagal("Kode barang paling panjang 50 karakter.");
          items.set(id, kode);
        }

        const tersimpan: string[] = [];
        const tidak: string[] = [];
        const rincian: { barang_id: string; nama: string; kode: string | null }[] = [];
        const daftar = [...items];
        for (let i = 0; i < daftar.length; i += 10) {
          await Promise.all(daftar.slice(i, i + 10).map(async ([id, kode]) => {
            const { data, error } = await sb.from("barang").update({ kode }).eq("barang_id", id).eq("aktif", true).select("nama");
            if (error) console.error("[persediaan/pengaturan]", error.message);
            if (error || !data?.length) return void tidak.push(id);
            tersimpan.push(id);
            rincian.push({ barang_id: id, nama: data[0].nama, kode });
          }));
        }
        if (rincian.length)
          catatAudit(req, { userId: akses.userId, aksi: "PERSEDIAAN_KODE_BARANG", entitas: "barang", entitasId: null, ringkasan: `Ubah kode ${rincian.length} barang`, metadata: { barang: rincian } });
        return NextResponse.json({ ok: true, tersimpan, gagal: tidak });
      }

      case "PENGELOLA": {
        if (!akses.isAdmin) return gagal("Hanya Admin yang menunjuk pengelola.", 403);
        const ids = daftarId(body.user_id);
        if (!ids) return gagal("Daftar pengelola tidak sah. Pilih ulang.");
        const [asn, kini] = await Promise.all([asnAktif(sb), daftarPengelola(sb)]);
        const lama = kini.map((p) => p.user_id);
        const baru = ids.filter((id) => !lama.includes(id));
        const buang = lama.filter((id) => !ids.includes(id));
        if (baru.some((id) => !asn.some((u) => u.user_id === id)))
          return gagal("Pengelola harus ASN yang masih aktif. Pilih ulang.");
        if (baru.length) {
          const { error } = await sb.from("pengelola_persediaan").insert(baru.map((user_id) => ({ user_id })));
          if (error) throw new Error(error.message);
        }
        if (buang.length) {
          const { error } = await sb.from("pengelola_persediaan").delete().in("user_id", buang);
          if (error) throw new Error(error.message);
        }
        return sukses("PERSEDIAAN_PENGELOLA", "pengelola_persediaan", null, `Ubah pengelola persediaan (${ids.length} orang)`, { baru, buang });
      }

      default:
        return gagal("Aksi tidak dikenal. Muat ulang halaman.");
    }
  } catch (e) {
    console.error("[persediaan/pengaturan]", e);
    return gagal("Gagal menyimpan. Muat ulang halaman, periksa datanya, lalu coba lagi.", 500);
  }
}
