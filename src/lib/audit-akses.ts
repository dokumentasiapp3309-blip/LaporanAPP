import "server-only";
import { NextResponse } from "next/server";

/** Galat bersama untuk API log (khusus Admin). */
export function galatAudit(e: unknown): NextResponse {
  const m = e instanceof Error ? e.message : "";
  if (m === "UNAUTHORIZED") return NextResponse.json({ error: "Sesi berakhir. Silakan login ulang." }, { status: 401 });
  if (m === "MUST_CHANGE_PASSWORD") return NextResponse.json({ error: "Ganti password terlebih dahulu." }, { status: 403 });
  if (m === "FORBIDDEN") return NextResponse.json({ error: "Hanya Admin yang dapat mengakses." }, { status: 403 });
  console.error("[admin/audit]", e);
  return NextResponse.json({ error: "Terjadi kesalahan server. Pastikan migrasi p8-12-audit-log.sql sudah dijalankan." }, { status: 500 });
}
