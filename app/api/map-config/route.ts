import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET() {
  const key = process.env.TOMTOM_API_KEY;
  if (!key) return NextResponse.json({ error: "TomTom map key is not configured." }, { status: 503 });
  return NextResponse.json({ key }, {
    headers: { "Cache-Control": "private, no-store, max-age=0" }
  });
}
