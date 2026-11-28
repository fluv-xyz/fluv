import { NextResponse } from "next/server";
import { CHAIN, isAddress } from "@/config/brand";
import { CONTRACTS, LEDGER_NAME, LENS_NAME, ledgerLive, lensLive } from "@/config/contracts";
import { allowPublic, tooMany } from "@/lib/guard";
import artifacts from "@/lib/contracts/artifacts.json";
import { rpcBatchAnswers } from "@/lib/feeds/rpc";
import { readLedger } from "@/lib/server/ledger";
import { getStore } from "@/lib/server/store";
import { keccak256 } from "viem";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/*
 * GET /api/proof -> what anyone can check about this deployment: chain id and head block read live, Fluv's contract
 * addresses with whether their runtime code on chain equals this build's artifacts, ledger event counts, and the commit.
 */
export async function GET(request: Request) {
  if (!(await allowPublic(getStore(), request, "proof", 20, 600))) return tooMany();
  const calls = [
    { method: "eth_chainId", params: [] },
    { method: "eth_blockNumber", params: [] },
    ...(lensLive() ? [{ method: "eth_getCode", params: [CONTRACTS.lens, "latest"] }] : []),
    ...(ledgerLive() ? [{ method: "eth_getCode", params: [CONTRACTS.ledger, "latest"] }] : []),
  ];
  const r = await rpcBatchAnswers(calls);
  const v = (i: number) => (r[i]?.kind === "ok" ? String((r[i] as { result: unknown }).result) : null);
  const codeMatch = (code: string | null, name: "FluvLens" | "FluvReportLedger") =>
    code && code !== "0x" ? keccak256(code as `0x${string}`) === keccak256(artifacts.contracts[name].runtime as `0x${string}`) : false;
  let i = 2;
  const lensCode = lensLive() ? v(i++) : null;
  const ledgerCode = ledgerLive() ? v(i++) : null;
  const ledger = ledgerLive() ? await readLedger().catch(() => null) : null;
  const sha = process.env.VERCEL_GIT_COMMIT_SHA || process.env.NEXT_PUBLIC_COMMIT_SHA || null;
  return NextResponse.json(
    {
      chainId: v(0) ? Number(BigInt(v(0)!)) : null,
      expectedChainId: CHAIN.id,
      latestBlock: v(1) ? Number(BigInt(v(1)!)) : null,
      readAt: new Date().toISOString(),
      contracts: {
        [LENS_NAME]: lensLive()
          ? { address: CONTRACTS.lens, deployBlock: CONTRACTS.lensBlock, hasCode: Boolean(lensCode && lensCode !== "0x"), runtimeMatchesBuild: codeMatch(lensCode, "FluvLens") }
          : { address: null, note: "Not deployed yet: reports run the same lens code inside eth_call with a state override." },
        [LEDGER_NAME]: ledgerLive()
          ? { address: CONTRACTS.ledger, deployBlock: CONTRACTS.ledgerBlock, hasCode: Boolean(ledgerCode && ledgerCode !== "0x"), runtimeMatchesBuild: codeMatch(ledgerCode, "FluvReportLedger") }
          : { address: null, note: "Not deployed yet." },
      },
      events: ledger
        ? { ReportAnchored: ledger.reports.length, ReportSuperseded: ledger.reports.filter((x) => x.previous > 0).length, ReportRetracted: ledger.retractions, scannedFrom: ledger.fromBlock, scannedTo: ledger.toBlock, missingBlocks: ledger.missingBlocks }
        : null,
      build: { commit: sha, artifactsSha256: { FluvLens: artifacts.contracts.FluvLens.sha256, FluvReportLedger: artifacts.contracts.FluvReportLedger.sha256 } },
      explorer: CHAIN.explorer,
      validAddresses: [CONTRACTS.lens, CONTRACTS.ledger].filter((a) => isAddress(a)),
    },
    { headers: { "cache-control": "public, max-age=0, s-maxage=15, stale-while-revalidate=30" } },
  );
}
