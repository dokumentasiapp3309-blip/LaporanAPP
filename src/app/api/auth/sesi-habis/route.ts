import { NextResponse } from "next/server";
import { SESSION_COOKIE_NAME, verifySession } from "@/lib/auth";

/** B3: buang cookie sesi yang sudah dicabut, lalu ke /login (mencegah putaran /login <-> /dashboard). */
export async function GET(req: Request) {
  if (await verifySession()) return NextResponse.redirect(new URL("/dashboard", req.url));
  const res = NextResponse.redirect(new URL("/login", req.url));
  res.cookies.delete(SESSION_COOKIE_NAME);
  return res;
}
