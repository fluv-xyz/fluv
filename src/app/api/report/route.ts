import { NextResponse } from "next/server";
import { isAddress } from "@/config/brand";
import { allowPublic, tooMany } from "@/lib/guard";
import { getReport } from "@/lib/server/report";
import { getStore } from "@/lib/server/store";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

const replacer = (_: string, v: unknown) => (typeof v === "bigint" ? v.toString() : v);

/* GET /api/report?address=0x… -> one evidence report (JSON). 10 per minute per network; a token is rebuilt at most once a minute. */
export async function GET(request: Request) {
  const address = new URL(request.url).searchParams.get("address")?.trim() ?? "";
  if (!isAddress(address)) return NextResponse.json({ error: "Give a token contract address: 0x followed by 40 hex characters." }, { status: 400 });
  if (!(await allowPublic(getStore(), request, "report", 10, 300))) return tooMany();
  try {
    const { report, cached } = await getReport(address);
    return new NextResponse(JSON.stringify({ ...report, cached }, replacer), {
      headers: { "content-type": "application/json", "cache-control": "public, max-age=0, s-maxage=30, stale-while-revalidate=30" },
    });
  } catch (e) {
    const m = e instanceof Error ? e.message : "";
    return NextResponse.json({ error: /429|busy/i.test(m) ? "The chain's RPC is busy. Try again in a minute." : "The chain could not be reached. Try again shortly." }, { status: 503, headers: { "cache-control": "no-store" } });
  }
}
