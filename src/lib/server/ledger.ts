import "server-only";
import { decodeEventLog, encodeEventTopics, type Hex } from "viem";
import { CONTRACTS, ledgerLive } from "@/config/contracts";
import { LEDGER_ABI } from "@/lib/abi";
import { headBlock, logReader, type RawLog } from "@/lib/server/chainread";
import { scanBack, blocksMissing } from "@/lib/logscan";

/*
 * FluvReportLedger events read from the chain: every anchored report (with versions) and every retraction since the
 * deployment block. Cached 15 s, one scan at a time. Gaps the node refused are reported, never hidden.
 */

export type Anchored = {
  id: number;
  token: string;
  author: string;
  digest: string;
  sourcesRoot: string;
  dataBlock: number;
  version: number;
  schema: number;
  previous: number;
  block: number;
  tx: string;
  supersededBy: number;
  retracted: boolean;
  /** Set by /api/ledger: this site holds the anchored JSON (open /ledger/<id> to prove its lines). */
  held?: boolean;
};

export type LedgerView = {
  live: boolean;
  address: string | null;
  fromBlock: number;
  toBlock: number;
  reports: Anchored[];
  retractions: number;
  gaps: [number, number][];
  missingBlocks: number;
  readAt: number;
};

const ANCHORED = encodeEventTopics({ abi: LEDGER_ABI, eventName: "ReportAnchored" })[0] as string;
const RETRACTED = encodeEventTopics({ abi: LEDGER_ABI, eventName: "ReportRetracted" })[0] as string;

let cache: { at: number; value: LedgerView } | null = null;
let flying: Promise<LedgerView> | null = null;

export async function readLedger(): Promise<LedgerView> {
  if (!ledgerLive()) return { live: false, address: null, fromBlock: 0, toBlock: 0, reports: [], retractions: 0, gaps: [], missingBlocks: 0, readAt: Date.now() };
  if (cache && Date.now() - cache.at < 15_000) return cache.value;
  flying ??= scan()
    .then((v) => {
      cache = { at: Date.now(), value: v };
      return v;
    })
    .finally(() => {
      flying = null;
    });
  return flying;
}

async function scan(): Promise<LedgerView> {
  const to = await headBlock();
  const from = CONTRACTS.ledgerBlock || Math.max(0, to - 2_000_000);
  const res = await scanBack<RawLog>(logReader({ address: CONTRACTS.ledger, topics: [[ANCHORED, RETRACTED]] }), from, to, { maxCalls: 40 });
  const byId = new Map<number, Anchored>();
  let retractions = 0;
  const logs = [...res.logs].sort((a, b) => Number(BigInt(a.blockNumber) - BigInt(b.blockNumber)) || Number(BigInt(a.logIndex) - BigInt(b.logIndex)));
  for (const l of logs) {
    try {
      const ev = decodeEventLog({ abi: LEDGER_ABI, data: l.data as Hex, topics: l.topics as [Hex, ...Hex[]] }) as unknown as { eventName: string; args: Record<string, unknown> };
      if (ev.eventName === "ReportAnchored") {
        const a = ev.args;
        const id = Number(a.id as bigint);
        const prev = Number(a.previous as bigint);
        byId.set(id, {
          id,
          token: String(a.token).toLowerCase(),
          author: String(a.author).toLowerCase(),
          digest: String(a.digest),
          sourcesRoot: String(a.sourcesRoot),
          dataBlock: Number(a.dataBlock as bigint),
          version: Number(a.version),
          schema: Number(a.schema),
          previous: prev,
          block: Number(BigInt(l.blockNumber)),
          tx: l.transactionHash,
          supersededBy: 0,
          retracted: false,
        });
        const p = byId.get(prev);
        if (p) p.supersededBy = id;
      } else if (ev.eventName === "ReportRetracted") {
        retractions++;
        const r = byId.get(Number(ev.args.id as bigint));
        if (r) r.retracted = true;
      }
    } catch {
      // not ours
    }
  }
  return {
    live: true,
    address: CONTRACTS.ledger,
    fromBlock: from,
    toBlock: to,
    reports: [...byId.values()].sort((a, b) => b.id - a.id),
    retractions,
    gaps: res.gaps,
    missingBlocks: blocksMissing(res.gaps),
    readAt: Date.now(),
  };
}
