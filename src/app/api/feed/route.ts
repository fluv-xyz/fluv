import { NextResponse } from "next/server";
import { allowPublic, tooMany } from "@/lib/guard";
import { readLedger } from "@/lib/server/ledger";
import { recentFeed } from "@/lib/server/report";
import { getStore } from "@/lib/server/store";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/* GET /api/feed -> tokens checked recently on this site + reports anchored on chain (FluvReportLedger events). */
export async function GET(request: Request) {
  if (!(await allowPublic(getStore(), request, "feed", 30, 900))) return tooMany();
  const [recent, ledger] = await Promise.all([recentFeed(40), readLedger().catch(() => null)]);
  return NextResponse.json(
    { recent: recent.entries, recentShared: recent.shared, ledger },
    { headers: { "cache-control": "public, max-age=0, s-maxage=10, stale-while-revalidate=30" } },
  );
}
