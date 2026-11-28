import { NextResponse } from "next/server";
import { allowPublic, tooMany } from "@/lib/guard";
import { readLedger } from "@/lib/server/ledger";
import { getStore } from "@/lib/server/store";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/* GET /api/ledger[?token=0x…] -> anchored reports from FluvReportLedger events (all, or for one token), with scan gaps. */
export async function GET(request: Request) {
  if (!(await allowPublic(getStore(), request, "ledger", 30, 900))) return tooMany();
  const token = new URL(request.url).searchParams.get("token")?.toLowerCase() ?? "";
  try {
    const v = await readLedger();
    const reports = /^0x[0-9a-f]{40}$/.test(token) ? v.reports.filter((r) => r.token === token) : v.reports;
    return NextResponse.json({ ...v, reports }, { headers: { "cache-control": "public, max-age=0, s-maxage=10, stale-while-revalidate=30" } });
  } catch {
    return NextResponse.json({ error: "The chain could not be reached." }, { status: 503, headers: { "cache-control": "no-store" } });
  }
}
