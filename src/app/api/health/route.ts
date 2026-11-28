import { NextResponse } from "next/server";
import { CHAIN } from "@/config/brand";
import { rpcBatchAnswers } from "@/lib/feeds/rpc";
import { allowPublic, tooMany } from "@/lib/guard";
import { getStore } from "@/lib/server/store";

export const dynamic = "force-dynamic";
export const maxDuration = 15;

/*
 * GET /api/health -> a short liveness answer: the chain id read live and the deployed commit. The full picture
 * (contracts, event counts, artifact hashes) is at /api/proof.
 */
export async function GET(request: Request) {
  if (!(await allowPublic(getStore(), request, "health", 30, 600))) return tooMany();
  const r = await rpcBatchAnswers([{ method: "eth_chainId", params: [] }]);
  const id = r[0]?.kind === "ok" ? String((r[0] as { result: unknown }).result) : null;
  const chainId = id ? Number(BigInt(id)) : null;
  return NextResponse.json(
    {
      ok: true,
      chainId,
      expectedChainId: CHAIN.id,
      chainReachable: chainId === CHAIN.id,
      commit: process.env.VERCEL_GIT_COMMIT_SHA || process.env.NEXT_PUBLIC_COMMIT_SHA || null,
      details: "/api/proof",
    },
    { headers: { "cache-control": "public, max-age=0, s-maxage=15, stale-while-revalidate=30" } },
  );
}
