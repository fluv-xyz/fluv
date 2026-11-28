import { NextResponse } from "next/server";
import { allowPublic, tooMany } from "@/lib/guard";
import { loadAnchored } from "@/lib/server/anchored";
import { bad, fail, ok } from "@/lib/server/respond";
import { getStore } from "@/lib/server/store";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/*
 * GET /api/ledger/<id> -> the record getReport(id) on FluvReportLedger, the report JSON whose lines were anchored (when this
 * site holds it), and `match`: digest and sources root recomputed from those lines now and compared with the record.
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id: raw } = await params;
  if (!/^[1-9][0-9]{0,8}$/.test(raw)) return bad("Give a report id: a whole number from 1.");
  if (!(await allowPublic(getStore(), request, "ledger-id", 30, 900))) return tooMany();
  try {
    const v = await loadAnchored(Number(raw));
    if (!v) return NextResponse.json({ error: `There is no report #${raw} on the ledger.` }, { status: 404, headers: { "cache-control": "public, max-age=0, s-maxage=10" } });
    return ok(v, 10);
  } catch (e) {
    return fail(e);
  }
}
