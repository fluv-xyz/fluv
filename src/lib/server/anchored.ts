import "server-only";
import { decodeFunctionResult, encodeFunctionData, type Hex } from "viem";
import { CONTRACTS, ledgerLive } from "@/config/contracts";
import { LEDGER_ABI } from "@/lib/abi";
import { rpc } from "@/lib/feeds/rpc";
import { looksLikeReport, matchAnchored, type SealMatch } from "@/lib/report/anchorMatch";
import type { TokenReport } from "@/lib/report/types";
import { readLedger } from "@/lib/server/ledger";
import { getStore } from "@/lib/server/store";

/*
 * Anchored reports, openable by anyone.
 *
 * A report cannot be rebuilt later with the same digest: every line carries the second its source was read, and the market
 * APIs only answer with today's values. So the site keeps the JSON it served: every fresh report is stored by digest for
 * DIGEST_TTL ("byDigest:<digest>"); when a ledger record with that digest is opened (or listed), the JSON is checked
 * against the record (digest and sources root recomputed from its lines) and only then kept without expiry
 * ("anchored:<id>"). The match shown to a visitor is always recomputed live against getReport(id), never cached.
 */

export const DIGEST_TTL = 30 * 86400;
const digestKey = (digest: string) => `byDigest:${digest.toLowerCase()}`;
const anchoredKey = (id: number) => `anchored:${id}`;
const replacer = (_: string, v: unknown) => (typeof v === "bigint" ? v.toString() : v);

/** Called for every freshly built report (store configured). */
export async function keepByDigest(report: TokenReport) {
  const store = getStore();
  if (!store) return;
  await store.setEx(digestKey(report.digest), JSON.stringify(report, replacer), DIGEST_TTL);
}

export type LedgerRecord = {
  id: number;
  token: string;
  author: string;
  dataBlock: number;
  anchoredAt: number;
  version: number;
  schema: number;
  retracted: boolean;
  digest: string;
  sourcesRoot: string;
  previous: number;
  supersededBy: number;
  /** From the ReportAnchored event, when the event scan has it. */
  tx: string | null;
  block: number | null;
};

const RECORD_TTL = 15_000;
let countCache: { at: number; value: number } | null = null;
let countFlying: Promise<number> | null = null;
const recordCache = new Map<number, { at: number; value: LedgerRecord }>();
const recordFlying = new Map<number, Promise<LedgerRecord | null>>();

/** reportCount() on the ledger, cached 15 s with one call in flight: ids above it are refused without any further RPC. */
export async function reportCount(): Promise<number> {
  if (countCache && Date.now() - countCache.at < RECORD_TTL) return countCache.value;
  countFlying ??= rpc<string>("eth_call", [{ to: CONTRACTS.ledger, data: encodeFunctionData({ abi: LEDGER_ABI, functionName: "reportCount" }) }, "latest"])
    .then((raw) => {
      const value = Number(decodeFunctionResult({ abi: LEDGER_ABI, functionName: "reportCount", data: raw as Hex }) as bigint);
      countCache = { at: Date.now(), value };
      return value;
    })
    .finally(() => {
      countFlying = null;
    });
  return countFlying;
}

/** getReport(id) on FluvReportLedger, cached 15 s per id (one call in flight per id). null = no such id. */
export async function readRecord(id: number): Promise<LedgerRecord | null> {
  if (!ledgerLive() || !Number.isSafeInteger(id) || id < 1) return null;
  if (id > (await reportCount())) return null;
  const hit = recordCache.get(id);
  if (hit && Date.now() - hit.at < RECORD_TTL) return hit.value;
  let p = recordFlying.get(id);
  if (!p) {
    p = fetchRecord(id).finally(() => recordFlying.delete(id));
    recordFlying.set(id, p);
  }
  const value = await p;
  if (value) {
    if (recordCache.size > 500) recordCache.clear();
    recordCache.set(id, { at: Date.now(), value });
  }
  return value;
}

async function fetchRecord(id: number): Promise<LedgerRecord | null> {
  const data = encodeFunctionData({ abi: LEDGER_ABI, functionName: "getReport", args: [BigInt(id)] });
  let raw: string;
  try {
    raw = await rpc<string>("eth_call", [{ to: CONTRACTS.ledger, data }, "latest"]);
  } catch (e) {
    if ((e as { revert?: boolean }).revert) return null;
    throw e;
  }
  const r = decodeFunctionResult({ abi: LEDGER_ABI, functionName: "getReport", data: raw as Hex }) as unknown as {
    token: string;
    author: string;
    dataBlock: bigint;
    anchoredAt: number | bigint;
    version: number | bigint;
    schema: number | bigint;
    retracted: boolean;
    digest: string;
    sourcesRoot: string;
    previous: bigint;
    supersededBy: bigint;
  };
  const ev = await readLedger()
    .then((v) => v.reports.find((a) => a.id === id) ?? null)
    .catch(() => null);
  return {
    id,
    token: r.token.toLowerCase(),
    author: r.author.toLowerCase(),
    dataBlock: Number(r.dataBlock),
    anchoredAt: Number(r.anchoredAt),
    version: Number(r.version),
    schema: Number(r.schema),
    retracted: r.retracted,
    digest: r.digest,
    sourcesRoot: r.sourcesRoot,
    previous: Number(r.previous),
    supersededBy: Number(r.supersededBy),
    tx: ev?.tx ?? null,
    block: ev?.block ?? null,
  };
}

export type AnchoredView = {
  id: number;
  record: LedgerRecord;
  /** The report JSON whose lines were anchored, or null when this site does not hold it. */
  report: TokenReport | null;
  /** Recomputed now from report.lines against the record above. */
  match: SealMatch | null;
  /** Why there is no report, in plain words. */
  missing: string | null;
  storeConfigured: boolean;
};

const parse = (s: string | null) => {
  if (!s) return null;
  try {
    const v = JSON.parse(s) as unknown;
    return looksLikeReport(v) ? v : null;
  } catch {
    return null;
  }
};

/** One anchored report with its JSON (when held) and a live digest check. null = no such id. */
export async function loadAnchored(id: number): Promise<AnchoredView | null> {
  const record = await readRecord(id);
  if (!record) return null;
  const store = getStore();
  if (!store) return { id, record, report: null, match: null, missing: "This server has no store configured, so it keeps no report JSON.", storeConfigured: false };
  let report = parse(await store.get(anchoredKey(id)).catch(() => null));
  if (!report) {
    const byDigest = parse(await store.get(digestKey(record.digest)).catch(() => null));
    if (byDigest && matchAnchored(byDigest, record).all) {
      report = byDigest;
      await store.set(anchoredKey(id), JSON.stringify(byDigest, replacer)).catch(() => undefined);
    }
  }
  if (!report)
    return {
      id,
      record,
      report: null,
      match: null,
      missing:
        "This site does not hold the JSON of this report. It keeps the JSON of every report it builds for 30 days and pins it once the anchor is opened; this one was anchored before that started (or the JSON expired). A report cannot be rebuilt later with the same digest, because every line carries the second its source was read.",
      storeConfigured: true,
    };
  return { id, record, report, match: matchAnchored(report, record), missing: null, storeConfigured: true };
}

const mismatchKey = (id: number) => `mismatch:${id}`;

/**
 * For the ledger list: which ids have their JSON on this site. No RPC here: a JSON still held by digest is compared with the
 * record the event scan already returned (digest, sources root, token, data block) and pinned when it matches. A failed
 * match is remembered for a day ("mismatch:<id>"), so it is not rechecked on every request.
 */
export async function heldIds(reports: { id: number; token: string; dataBlock: number; digest: string; sourcesRoot: string }[]): Promise<Set<number>> {
  const store = getStore();
  const held = new Set<number>();
  if (!store || !reports.length) return held;
  const list = reports.slice(0, 100);
  const pinned = await store.mget(list.map((r) => anchoredKey(r.id))).catch(() => list.map(() => null));
  const rest = list.filter((r, i) => {
    if (pinned[i]) held.add(r.id);
    return !pinned[i];
  });
  if (!rest.length) return held;
  const bad = await store.mget(rest.map((r) => mismatchKey(r.id))).catch(() => rest.map(() => "1"));
  const open = rest.filter((_, i) => !bad[i]);
  if (!open.length) return held;
  const loose = await store.mget(open.map((r) => digestKey(r.digest))).catch(() => open.map(() => null));
  await Promise.all(
    open.map(async (r, i) => {
      const report = parse(loose[i]);
      if (!report) return;
      if (matchAnchored(report, r).all) {
        await store.set(anchoredKey(r.id), JSON.stringify(report, replacer)).catch(() => undefined);
        held.add(r.id);
      } else await store.setEx(mismatchKey(r.id), "1", 86400).catch(() => undefined);
    }),
  );
  return held;
}
