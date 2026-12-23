/**
 * FD.3 — Periksa isi Google Docs satu template (khusus Admin). Dokumen hanya dibaca;
 * `daftar_placeholder` (catatan di tabel template) disamakan dengan isi dokumen.
 * POST ?template_id= -> { jumlah, daftar[], temuan[{tingkat, teks, pesan}], tersimpan }
 */
import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { bacaParagraf } from "@/lib/docgen";
import { periksaTemplate } from "@/lib/periksa-template";
import { getSupabaseAdmin } from "@/lib/supabase";
import { RE_UUID } from "@/lib/validators";

export async function POST(req: NextRequest) {
  try {
    await requireAdmin();
  } catch (e) {
    const m = e instanceof Error ? e.message : "";
    if (m === "MUST_CHANGE_PASSWORD") return NextResponse.json({ error: "Ganti password terlebih dahulu." }, { status: 403 });
    if (m === "FORBIDDEN") return NextResponse.json({ error: "Hanya Admin yang dapat mengakses." }, { status: 403 });
    return NextResponse.json({ error: "Sesi berakhir. Silakan login ulang." }, { status: 401 });
  }

  const id = req.nextUrl.searchParams.get("template_id") ?? "";
  if (!RE_UUID.test(id)) return NextResponse.json({ error: "Template tidak ditemukan." }, { status: 404 });

  const { data, error } = await getSupabaseAdmin().from("master_template_doc").select("kode_template, google_doc_id").eq("template_id", id).maybeSingle();
  if (error) {
    console.error("[admin/template/periksa]", error);
    return NextResponse.json({ error: "Terjadi kesalahan pada server." }, { status: 500 });
  }
  const t = data as { kode_template: string; google_doc_id: string | null } | null;
  if (!t?.google_doc_id) return NextResponse.json({ error: "Template tidak ditemukan." }, { status: 404 });

  let hasil;
  try {
    hasil = periksaTemplate(t.kode_template, await bacaParagraf(t.google_doc_id));
  } catch (e) {
    console.error("[admin/template/periksa] docs", e);
    return NextResponse.json({ error: "Gagal membaca dokumen. Pastikan dokumen berupa Google Docs dan dapat diakses akun Google aplikasi." }, { status: 502 });
  }

  // Kode di luar standar tidak diperiksa, jadi catatannya dibiarkan.
  let tersimpan = false;
  if (hasil.daftar.length > 0) {
    const { error: galatSimpan } = await getSupabaseAdmin().from("master_template_doc").update({ daftar_placeholder: hasil.daftar }).eq("template_id", id);
    if (galatSimpan) console.error("[admin/template/periksa] simpan", galatSimpan);
    else tersimpan = true;
  }
  return NextResponse.json({ ...hasil, tersimpan });
}
