import { NextResponse } from "next/server";

export const galat = (error: string, status = 400) => NextResponse.json({ ok: false, error }, { status });
export const galatStatus = (status: number, error: string) => galat(error, status);
