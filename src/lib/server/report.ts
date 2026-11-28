import "server-only";
import { decodeFunctionResult, encodeFunctionData, hexToString, type Hex } from "viem";
import { CHAIN } from "@/config/brand";
import { CONTRACTS, LENS_SCRATCH, lensLive } from "@/config/contracts";
import { ETH_USD_FEED, STOCK_PROOF, V4_POOL_MANAGER } from "@/config/dex";
import stockList from "@/data/stock-tokens.json";
import { FEED_ABI, LENS_ABI } from "@/lib/abi";
import artifacts from "@/lib/contracts/artifacts.json";
import { rpc, rpcBatchAnswers } from "@/lib/feeds/rpc";
import { assemble, buildLines, DEAD, isAddr20, marketPools, ruleSummary, type Holding, type LensFacts, type Probe, type Raw } from "@/lib/report/rules";
import type { FeedEntry, ReadLog, TokenReport } from "@/lib/report/types";
import { readExplorer, readGecko, readMarket } from "@/lib/server/sources";
import { cleanTokenText } from "@/lib/report/summaryGuard";
import { getStore } from "@/lib/server/store";
import { keepByDigest } from "@/lib/server/anchored";
import { modelSummary } from "@/lib/server/summary";

/*
 * Builds one evidence report. Chain reads are pinned to ONE block: the code, the three EIP-1967 slots, Chainlink ETH/USD
 * and the FluvLens call (deployed lens, or the same code in a state-override eth_call until the owner deploys it).
 * Market and explorer answers carry their own read time. Cached 60 s per token, one build at a time per token.
 */

const IMPL_SLOT = "0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc";
const ADMIN_SLOT = "0xb53127684a568b3173ae13b9f8a6016e243e63b6e8ee1178d6a717850b5d6103";
const now = () => Math.floor(Date.now() / 1000);
const VETTED = new Map((stockList as { tokens: { a: string; s: string; proven: boolean }[] }).tokens.filter((t) => t.proven).map((t) => [t.a.toLowerCase(), t.s]));

function str(p: Probe): string | null {
  if (!p.ok || p.data.length < 66) return null;
  try {
    if (p.data.length === 66) {
      const s = hexToString(p.data as Hex, { size: 32 }).replace(/\0+$/, "");
      return s && /^[\x20-\x7e]+$/.test(s) ? cleanTokenText(s, 64) : null;
    }
    // One output: viem returns the value itself, not a one-element array.
    const v = decodeFunctionResult({ abi: [{ type: "function", name: "f", inputs: [], outputs: [{ type: "string" }] }], functionName: "f", data: p.data as Hex }) as unknown as string;
    // Written by the token's deployer: cleaned and capped before it reaches the page or the optional model.
    return cleanTokenText(String(v), 64);
  } catch {
    return null;
  }
}
const word = (p: Probe) => (p.ok && p.data.length >= 66 ? BigInt(`0x${p.data.slice(2, 66)}`) : null);

type LensOut = { facts: LensFacts; holdings: { holder: string; ok: boolean; balance: bigint; codeSize: bigint }[] };

async function callLens(token: string, holders: string[], blockHex: string): Promise<{ out: LensOut | null; mode: TokenReport["lensMode"]; note?: string }> {
  const data = encodeFunctionData({ abi: LENS_ABI, functionName: "inspect", args: [token, holders] });
  const deployed = lensLive();
  const to = deployed ? CONTRACTS.lens : LENS_SCRATCH;
  const params: unknown[] = [{ to, data, gas: "0x1c9c380" }, blockHex];
  if (!deployed) params.push({ [LENS_SCRATCH]: { code: artifacts.contracts.FluvLens.runtime } });
  try {
    const raw = await rpc<string>("eth_call", params);
    const [f, h] = decodeFunctionResult({ abi: LENS_ABI, functionName: "inspect", data: raw as Hex }) as unknown as [
      {
        codeSize: bigint;
        codeHash: string;
        blockNumber: bigint;
        name: Probe;
        symbol: Probe;
        decimals: Probe;
        totalSupply: Probe;
        owner: Probe;
        getOwner: Probe;
        admin: Probe;
        paused: Probe;
        implementation: Probe;
        ownerBalance: bigint;
        ownerCodeSize: bigint;
      },
      { holder: string; ok: boolean; balance: bigint; codeSize: bigint }[],
    ];
    const dec = word(f.decimals);
    const facts: LensFacts = {
      codeSize: Number(f.codeSize),
      codeHash: f.codeHash,
      name: str(f.name),
      symbol: str(f.symbol),
      decimals: dec !== null && dec <= 77n ? Number(dec) : null,
      totalSupply: word(f.totalSupply),
      owner: f.owner,
      getOwner: f.getOwner,
      admin: f.admin,
      paused: f.paused,
      implementation: f.implementation,
      ownerBalance: f.ownerBalance,
      ownerCodeSize: Number(f.ownerCodeSize),
      blockNumber: Number(f.blockNumber),
    };
    return { out: { facts, holdings: h }, mode: deployed ? "deployed" : "override" };
  } catch (e) {
    return { out: null, mode: "unavailable", note: (e as Error).message?.slice(0, 160) };
  }
}

async function timed<T>(log: ReadLog[], source: string, what: string, fn: () => Promise<T>, ok: (v: T) => boolean, note?: (v: T) => string | undefined): Promise<T> {
  const t0 = Date.now();
  const v = await fn();
  log.push({ source, what, ms: Date.now() - t0, ok: ok(v), note: note?.(v) });
  return v;
}

export async function buildReport(tokenIn: string): Promise<TokenReport> {
  const token = tokenIn.toLowerCase();
  const log: ReadLog[] = [];
  const blockHex = await timed(log, "Robinhood Chain RPC", "eth_blockNumber (pin every chain read to this block)", () => rpc<string>("eth_blockNumber", []), () => true);
  const block = Number(BigInt(blockHex));

  const [market, gecko, explorer, base] = await Promise.all([
    timed(log, "DexScreener API", "pools where the token is the base side", () => readMarket(token), (v) => v.ok, (v) => v.error),
    timed(log, "GeckoTerminal API", "pools (second market source)", () => readGecko(token), (v) => v.ok, (v) => v.error),
    timed(log, "Blockscout API", "holders, verified source, creator", () => readExplorer(token), (v) => v.ok, (v) => v.reason),
    timed(
      log,
      "Robinhood Chain RPC",
      "code, EIP-1967 slots, block time, Chainlink ETH/USD",
      () =>
        rpcBatchAnswers([
          { method: "eth_getCode", params: [token, blockHex] },
          { method: "eth_getStorageAt", params: [token, IMPL_SLOT, blockHex] },
          { method: "eth_getStorageAt", params: [token, ADMIN_SLOT, blockHex] },
          { method: "eth_getStorageAt", params: [token, STOCK_PROOF.beaconSlot, blockHex] },
          { method: "eth_getBlockByNumber", params: [blockHex, false] },
          { method: "eth_call", params: [{ to: ETH_USD_FEED, data: encodeFunctionData({ abi: FEED_ABI, functionName: "latestRoundData" }) }, blockHex] },
        ]),
      (v) => v.every((a) => a.kind === "ok"),
    ),
  ]);
  const val = (i: number) => (base[i].kind === "ok" ? ((base[i] as { result: unknown }).result as string) : null);
  const code = val(0);
  const slots = { impl: val(1), admin: val(2), beacon: val(3) };
  const blk = base[4].kind === "ok" ? ((base[4] as { result: { timestamp?: string } }).result ?? null) : null;
  let ethUsd: Raw["ethUsd"] = null;
  try {
    const r = val(5);
    if (r && r.length > 2) {
      const [, answer, , updatedAt] = decodeFunctionResult({ abi: FEED_ABI, functionName: "latestRoundData", data: r as Hex }) as unknown as [bigint, bigint, bigint, bigint];
      if (answer > 0n) ethUsd = { price: Number(answer) / 1e8, updatedAt: Number(updatedAt), feed: ETH_USD_FEED };
    }
  } catch {
    ethUsd = null;
  }

  // Holders asked in the lens call: the token itself, the burn address, the creator, the 20-byte pools and Pons launchpad curves
  // from both market lists, and the Uniswap v4 PoolManager when the token has a v4 pool (32-byte pool id).
  const named: { holder: string; label: string }[] = [
    { holder: token, label: "self" },
    { holder: DEAD, label: "dead" },
  ];
  if (explorer.creator) named.push({ holder: explorer.creator, label: "creator" });
  const mk = marketPools({ market, gecko });
  mk.pairs
    .filter((p) => isAddr20(p.pairAddress))
    .slice(0, 20)
    .forEach((p, i) => named.push({ holder: p.pairAddress, label: p.venue === "curve" ? `curve${i}` : `pool${i}` }));
  if (mk.pairs.some((p) => /^0x[0-9a-f]{64}$/.test(p.pairAddress))) named.push({ holder: V4_POOL_MANAGER, label: "v4pm" });
  const hasCode = Boolean(code && code !== "0x");
  const lens = hasCode
    ? await timed(log, "Robinhood Chain RPC", lensLive() ? "FluvLens.inspect (deployed lens)" : "FluvLens.inspect (lens code in a state-override eth_call)", () => callLens(token, named.map((n) => n.holder), blockHex), (v) => v.out !== null, (v) => v.note)
    : { out: null, mode: "unavailable" as const };
  const holdings: Holding[] = lens.out
    ? lens.out.holdings.map((h, i) => ({ holder: h.holder.toLowerCase(), label: named[i]?.label ?? `h${i}`, ok: h.ok, balance: h.balance, codeSize: Number(h.codeSize) }))
    : [];

  let implAddr = slots.impl && BigInt(slots.impl) !== 0n ? `0x${slots.impl.slice(-40)}` : null;
  // A beacon proxy keeps its logic address in the beacon: ask the beacon's implementation() at the same block.
  if (!implAddr && slots.beacon && BigInt(slots.beacon) !== 0n) {
    const b = await rpc<string>("eth_call", [{ to: `0x${slots.beacon.slice(-40)}`, data: "0x5c60da1b" }, blockHex]).catch(() => null);
    if (b && b.length >= 66 && /^0x0{24}/.test(b)) implAddr = `0x${b.slice(26, 66)}`;
  }
  const implCode = implAddr ? await timed(log, "Robinhood Chain RPC", "eth_getCode of the implementation", () => rpc<string>("eth_getCode", [implAddr, blockHex]).catch(() => null), (v) => Boolean(v)) : null;

  const raw: Raw = {
    token,
    chainId: CHAIN.id,
    block,
    blockTime: blk?.timestamp ? Number(BigInt(blk.timestamp)) : now(),
    rpcAt: now(),
    lensMode: lens.mode,
    lens: lens.out?.facts ?? null,
    holdings,
    slots,
    code,
    implCode,
    stock: {
      vetted: VETTED.has(token),
      listedSymbol: VETTED.get(token) ?? null,
      codehashMatch: lens.out?.facts.codeHash.toLowerCase() === STOCK_PROOF.proxyCodehash,
      beaconMatch: Boolean(slots.beacon && slots.beacon.toLowerCase().endsWith(STOCK_PROOF.beacon.slice(2))),
    },
    ethUsd,
    market,
    gecko,
    explorer,
    readLog: log,
  };
  const lines = buildLines(raw);
  const rules = ruleSummary(raw.lens?.name ?? null, raw.lens?.symbol ?? null, lines);
  const summary = await timed(log, "Summary", "wording of the summary", () => modelSummary(lines, rules), () => true, (s) => (s.by === "rules" ? s.fallbackReason ?? "rule-based (no model configured)" : `written by ${s.by}`));
  return assemble(raw, lines, summary);
}

// ------------------------------------------------------------------ cache, single flight, feed

const cache = new Map<string, { at: number; report: TokenReport }>();
const flying = new Map<string, Promise<TokenReport>>();
const TTL = 60_000;

export async function getReport(token: string): Promise<{ report: TokenReport; cached: boolean }> {
  const key = token.toLowerCase();
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL) return { report: hit.report, cached: true };
  let p = flying.get(key);
  if (!p) {
    p = buildReport(key).finally(() => flying.delete(key));
    flying.set(key, p);
  }
  const report = await p;
  // Never cache a report whose chain reads failed: the next visitor gets a fresh try.
  if (report.lensMode !== "unavailable" || !report.isContract) {
    if (cache.size > 300) cache.clear();
    cache.set(key, { at: Date.now(), report });
    await remember(report).catch(() => undefined);
  }
  return { report, cached: false };
}

const FEED_KEY = "feed:v1";
const memFeed: FeedEntry[] = [];

async function remember(r: TokenReport) {
  if (!r.isContract) return;
  const e: FeedEntry = { token: r.token, name: r.name, symbol: r.symbol, block: r.block, checkedAt: r.checkedAt, flags: r.counts.flag, notes: r.counts.note, na: r.counts.na, digest: r.digest };
  const store = getStore();
  if (store) {
    await store.pushCapped(FEED_KEY, JSON.stringify(e), 200);
    await store.setEx(`report:${r.token}`, JSON.stringify(r, (_, v) => (typeof v === "bigint" ? v.toString() : v)), 7 * 86400);
    // Kept by digest, so an anchor of exactly this report can be opened and proven later (see anchored.ts).
    await keepByDigest(r);
  } else {
    memFeed.unshift(e);
    memFeed.length = Math.min(memFeed.length, 200);
  }
}

/** Recent checks, newest first, one entry per token. `shared` says whether the list survives restarts (a store is set). */
export async function recentFeed(limit = 40): Promise<{ entries: FeedEntry[]; shared: boolean }> {
  const store = getStore();
  let list: FeedEntry[] = memFeed;
  if (store) {
    try {
      list = (await store.range(FEED_KEY, 200)).map((s) => JSON.parse(s) as FeedEntry);
    } catch {
      list = memFeed;
    }
  }
  const seen = new Set<string>();
  const out: FeedEntry[] = [];
  for (const e of list) {
    if (seen.has(e.token)) continue;
    seen.add(e.token);
    out.push(e);
    if (out.length >= limit) break;
  }
  return { entries: out, shared: Boolean(store) };
}
