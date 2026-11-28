import { type Hex } from "viem";
import { CHAIN, explorerAddress, explorerToken } from "@/config/brand";
import { PONS_CURVE_DEX, PONS_MIGRATED_DEX, V4_POOL_MANAGER } from "@/config/dex";
import { foundSelectors, type Capability } from "./selectors";
import { leafOf, merkleRoot, textHash } from "./merkle";
import { REPORT_SCHEMA, type Line, type LineStatus, type ReadLog, type SectionId, type Summary, type TokenReport } from "./types";

/*
 * Pure part of the report: raw reads in, report lines out. No network here, so every rule is unit tested
 * (rules.test.ts). Thresholds are plain constants, shown on /method.
 */

export const THRESHOLDS = {
  /** Total pool liquidity under this (USD, DexScreener's figure) fires R6 "thin liquidity". */
  thinLiquidityUsd: 10_000,
  /** Oldest pool younger than this fires R7 "new market". */
  newPoolHours: 72,
  /** Owner wallet holding more than this share of supply fires R8. */
  ownerShare: 0.05,
  /** Top-10 explorer holders (pools, launchpad curves, the v4 PoolManager and burn address excluded) above this share fires R9. */
  topTenShare: 0.5,
  /** Chainlink ETH/USD older than this is shown as stale. */
  feedStaleSec: 6 * 3600,
} as const;

export const DEAD = "0x000000000000000000000000000000000000dead";
const ZERO = "0x0000000000000000000000000000000000000000";

export type Probe = { ok: boolean; data: string };
export type LensFacts = {
  codeSize: number;
  codeHash: string;
  name: string | null;
  symbol: string | null;
  decimals: number | null;
  totalSupply: bigint | null;
  owner: Probe;
  getOwner: Probe;
  admin: Probe;
  paused: Probe;
  implementation: Probe;
  ownerBalance: bigint;
  ownerCodeSize: number;
  blockNumber: number;
};
export type Holding = { holder: string; label: string; ok: boolean; balance: bigint; codeSize: number };

export type Pair = {
  pairAddress: string;
  dexId: string;
  labels: string[];
  url: string;
  quoteSymbol: string;
  priceUsd: number | null;
  liquidityUsd: number | null;
  volume24: number | null;
  buys24: number | null;
  sells24: number | null;
  createdAt: number | null; // ms
  fdv: number | null;
  /** Which API listed this pool (DexScreener first; GeckoTerminal adds the pools DexScreener does not list). */
  source?: "dexscreener" | "geckoterminal";
  /** "curve" = the Pons launchpad bonding curve (before migration), "pool" = a DEX pool. */
  venue?: "pool" | "curve";
};

/** One GeckoTerminal pool row (address is 20 bytes for v2/v3/curves, 32 bytes for a v4 pool id). */
export type GeckoPool = {
  address: string;
  dexId: string;
  name: string;
  baseIsToken: boolean;
  reserveUsd: number | null;
  priceUsd: number | null;
  volume24: number | null;
  buys24: number | null;
  sells24: number | null;
  createdAt: number | null; // ms
  fdv: number | null;
};

export type Raw = {
  token: string;
  chainId: number;
  block: number;
  blockTime: number;
  /** Unix seconds when the chain reads finished. */
  rpcAt: number;
  lensMode: TokenReport["lensMode"];
  lens: LensFacts | null;
  holdings: Holding[];
  slots: { impl: string | null; admin: string | null; beacon: string | null };
  code: string | null;
  implCode: string | null;
  stock: { vetted: boolean; codehashMatch: boolean; beaconMatch: boolean; listedSymbol: string | null };
  ethUsd: { price: number; updatedAt: number; feed: string } | null;
  market: { ok: boolean; readAt: number; apiUrl: string; error?: string; pairs: Pair[]; quotePairs: number };
  gecko: { ok: boolean; readAt: number; url: string; error?: string; pools: number | null; topReserveUsd: number | null; list: GeckoPool[] };
  explorer: {
    ok: boolean;
    readAt: number;
    reason?: string;
    label: string;
    holdersCount: number | null;
    top: { address: string; value: bigint; isContract: boolean }[];
    verified: boolean | null;
    creator: string | null;
    creationTx: string | null;
  };
  readLog: ReadLog[];
};

const SRC = {
  rpc: (method: string) => ({ label: "Robinhood Chain RPC", url: `rpc:${method}` }),
  lens: (mode: TokenReport["lensMode"]) => ({ label: mode === "deployed" ? "FluvLens (eth_call)" : "FluvLens code (eth_call override)", url: "rpc:eth_call:FluvLens.inspect" }),
};

export function addrOf(p: Probe): string | null {
  if (!p.ok || p.data.length < 66) return null;
  const w = p.data.slice(2, 66);
  if (!/^0{24}/.test(w)) return null;
  return `0x${w.slice(24)}`.toLowerCase();
}
export function boolOf(p: Probe): boolean | null {
  if (!p.ok || p.data.length < 66) return null;
  const v = BigInt(`0x${p.data.slice(2, 66)}`);
  return v === 0n ? false : v === 1n ? true : null;
}
const slotAddr = (s: string | null) => (s && /^0x[0-9a-f]{64}$/i.test(s) && BigInt(s) !== 0n ? `0x${s.slice(-40)}`.toLowerCase() : null);

export function units(raw: bigint, decimals: number | null, digits = 2): string {
  if (decimals == null) return raw.toString();
  const base = 10n ** BigInt(decimals);
  const whole = raw / base;
  const frac = raw % base;
  const fracStr = digits > 0 ? (frac * 10n ** BigInt(digits) / base).toString().padStart(digits, "0").replace(/0+$/, "") : "";
  return `${whole.toLocaleString("en-US")}${fracStr ? `.${fracStr}` : ""}`;
}
const ageText = (hours: number) => (hours < 48 ? `${hours.toFixed(1)} hours old` : `${(hours / 24).toFixed(1)} days old`);
const pct = (x: number) => `${(x * 100).toFixed(x < 0.001 ? 4 : 2)}%`;
const usd = (n: number) => `$${n.toLocaleString("en-US", { maximumFractionDigits: n < 1 ? 6 : 2 })}`;
export function share(part: bigint, total: bigint | null): number | null {
  if (!total || total === 0n) return null;
  return Number((part * 1_000_000n) / total) / 1_000_000;
}

const CAP_TEXT: Record<Capability, string> = {
  mint: "mint",
  burn: "burn from an address",
  pause: "pause",
  blocklist: "block addresses",
  fees: "set fees",
  limits: "set transfer limits",
  "trading-switch": "switch trading on/off",
  ownership: "transfer/renounce ownership",
  upgrade: "upgrade code",
  roles: "grant roles",
};

/** Reason text of an indicator that did not fire: its firing condition, labelled as such. */
export function clearReason(condition: string) {
  const c = /^[A-Z][a-z]/.test(condition) ? condition[0].toLowerCase() + condition.slice(1) : condition;
  return `Fires when: ${c}`;
}

/** Reason text of an indicator that could not be checked: why not, then its firing condition, so the condition is not read as a finding. */
export function notCheckedReason(why: string, condition: string, detail?: string) {
  const w = why.trim().replace(/[.:]+$/, "");
  const lead = /^[A-Z][a-z]/.test(w) ? w[0].toLowerCase() + w.slice(1) : w;
  const d = detail?.trim() ? ` ${detail.trim().replace(/([^.])$/, "$1.")}` : "";
  return `Not checked: ${lead}.${d} ${clearReason(condition)}`;
}

const quoteOf = (name: string) => name.split(" / ")[1]?.trim().split(" ")[0] || "?";
export const isAddr20 = (a: string) => /^0x[0-9a-f]{40}$/.test(a);

/**
 * The token's own (base-side) pools from both market sources: every DexScreener pair, plus the GeckoTerminal pools DexScreener
 * does not list (a Pons launchpad curve before migration is one). Same address = same pool, DexScreener's row is kept.
 * `usable` is false only when neither source answered.
 */
export function marketPools(r: Pick<Raw, "market" | "gecko">): { pairs: Pair[]; geckoOnly: number; usable: boolean; migrated: boolean } {
  const gt = r.gecko.ok ? r.gecko.list.filter((g) => g.baseIsToken) : [];
  const venueOf = (addr: string) => (gt.some((g) => g.address === addr && g.dexId === PONS_CURVE_DEX) ? "curve" : "pool");
  const ds: Pair[] = r.market.ok ? r.market.pairs.map((p) => ({ ...p, source: "dexscreener", venue: venueOf(p.pairAddress) })) : [];
  const seen = new Set(ds.map((p) => p.pairAddress));
  const extra: Pair[] = gt
    .filter((g) => !seen.has(g.address))
    .map((g) => ({
      pairAddress: g.address,
      dexId: g.dexId,
      labels: [],
      url: `https://www.geckoterminal.com/robinhood/pools/${g.address}`,
      quoteSymbol: quoteOf(g.name),
      priceUsd: g.priceUsd,
      liquidityUsd: g.reserveUsd,
      volume24: g.volume24,
      buys24: g.buys24,
      sells24: g.sells24,
      createdAt: g.createdAt,
      fdv: g.fdv,
      source: "geckoterminal",
      venue: g.dexId === PONS_CURVE_DEX ? "curve" : "pool",
    }));
  return { pairs: [...ds, ...extra], geckoOnly: extra.length, usable: r.market.ok || r.gecko.ok, migrated: gt.some((g) => g.dexId === PONS_MIGRATED_DEX) };
}

/** Plain name of a pool's venue for the report. */
export function venueName(p: Pair): string {
  if (p.venue === "curve") return "Pons launchpad curve";
  if (p.dexId === PONS_MIGRATED_DEX) return "Pons pool (Uniswap v4)";
  return `${p.source === "geckoterminal" ? p.dexId.replace(/-robinhood$/, "") : p.dexId}${p.labels.length ? ` ${p.labels.join("/")}` : ""}`;
}

export function buildLines(r: Raw): Line[] {
  const L: Line[] = [];
  const t = r.rpcAt;
  const push = (section: SectionId, id: string, label: string, value: string, status: LineStatus, source: Line["source"], checkedAt: number, extra: Partial<Line> = {}) =>
    L.push({ id, section, label, value, status, source, checkedAt, ...extra });
  const f = r.lens;
  const dec = f?.decimals ?? null;
  const supply = f?.totalSupply ?? null;

  // ---------------------------------------------------------------- identity / contract
  const isContract = (f?.codeSize ?? (r.code && r.code !== "0x" ? (r.code.length - 2) / 2 : 0)) > 0;
  push(2, "contract.code", "Contract code", isContract ? `${f?.codeSize ?? (r.code!.length - 2) / 2} bytes` : "No code at this address", isContract ? "ok" : "flag", SRC.rpc("eth_getCode"), t, {
    href: explorerAddress(r.token),
    reason: isContract ? undefined : "An address without code is a wallet, not a token contract. Nothing else can be checked.",
  });
  if (!isContract) {
    push(4, "risk.R0", "Is it a token contract?", "No code", "flag", SRC.rpc("eth_getCode"), t, { reason: "There is no contract at this address on Robinhood Chain." });
    return L;
  }
  if (!f) {
    push(2, "contract.lens", "Token reads", "Not available", "na", SRC.lens(r.lensMode), t, { reason: "The lens call failed (RPC busy or the node refused the call). Try again in a minute." });
  } else {
    push(5, "identity.name", "Name", f.name ?? "No name()", f.name ? "ok" : "na", SRC.lens(r.lensMode), t);
    push(5, "identity.symbol", "Symbol", f.symbol ?? "No symbol()", f.symbol ? "ok" : "na", SRC.lens(r.lensMode), t);
    push(5, "identity.decimals", "Decimals", dec == null ? "No decimals()" : String(dec), dec == null ? "na" : "ok", SRC.lens(r.lensMode), t);
    push(5, "identity.totalSupply", "Total supply", supply == null ? "No totalSupply()" : units(supply, dec, 2), supply == null ? "na" : "ok", SRC.lens(r.lensMode), t);
    push(2, "contract.codeHash", "Code hash", f.codeHash, "ok", SRC.lens(r.lensMode), t);
  }

  // Stock-token identity (Robinhood Chain): vetted list + proxy code hash + official beacon slot.
  if (r.stock.vetted || r.stock.codehashMatch || r.stock.beaconMatch) {
    const all = r.stock.vetted && r.stock.codehashMatch && r.stock.beaconMatch;
    push(5, "identity.stockToken", "Robinhood stock token", all ? `Yes: ${r.stock.listedSymbol ?? "listed"} (vetted list + proxy code + beacon)` : `Partial match (list ${r.stock.vetted ? "yes" : "no"}, proxy code ${r.stock.codehashMatch ? "yes" : "no"}, beacon ${r.stock.beaconMatch ? "yes" : "no"})`, all ? "ok" : "note", SRC.rpc("eth_getStorageAt"), t, {
      reason: all
        ? "Its address is on the list of stock tokens proven on chain, its proxy code and beacon slot match the official ones."
        : "Some stock-token signs match but not all: anyone can deploy a proxy that points at the official beacon under any name.",
    });
  }

  // Proxy slots
  const impl = slotAddr(r.slots.impl);
  const admin = slotAddr(r.slots.admin);
  const beacon = slotAddr(r.slots.beacon);
  push(2, "contract.proxy", "Upgradeable proxy (EIP-1967)", impl ? `Implementation ${impl}` : beacon ? `Beacon ${beacon}` : "No implementation or beacon slot set", impl || beacon ? "note" : "ok", SRC.rpc("eth_getStorageAt"), t, {
    href: impl ? explorerAddress(impl) : beacon ? explorerAddress(beacon) : undefined,
    reason: impl || beacon ? "The code that runs can be replaced by whoever controls the proxy admin or the beacon." : undefined,
  });
  if (admin) push(2, "contract.proxyAdmin", "Proxy admin slot", admin, "note", SRC.rpc("eth_getStorageAt"), t, { href: explorerAddress(admin) });

  // Owner probes
  const owner = f ? addrOf(f.owner) ?? addrOf(f.getOwner) : null;
  const adminFn = f ? addrOf(f.admin) : null;
  const ownerFnExists = Boolean(f && (f.owner.ok || f.getOwner.ok));
  if (f) {
    push(2, "contract.owner", "owner()", !ownerFnExists ? "No owner() or getOwner()" : owner === null ? "Answer is not an address" : owner === ZERO ? `${ZERO} (none)` : owner, ownerFnExists ? (owner && owner !== ZERO ? "note" : "ok") : "ok", SRC.lens(r.lensMode), t, {
      href: owner && owner !== ZERO ? explorerAddress(owner) : undefined,
      reason: owner && owner !== ZERO ? `Owner is a ${f.ownerCodeSize > 0 ? "contract (e.g. a multisig or timelock; not inspected further)" : "plain wallet"}.` : undefined,
    });
    if (adminFn) push(2, "contract.adminFn", "admin()", adminFn, "note", SRC.lens(r.lensMode), t, { href: explorerAddress(adminFn) });
    const paused = boolOf(f.paused);
    push(2, "contract.paused", "paused()", paused === null ? "No paused()" : paused ? "true" : "false", paused ? "flag" : "ok", SRC.lens(r.lensMode), t);
  }

  // Selector scan (token code, and the implementation's when it is a proxy)
  const sels = [...foundSelectors(r.code), ...foundSelectors(r.implCode)];
  const caps = [...new Set(sels.map((s) => s.cap))];
  push(2, "contract.functions", "Functions found in bytecode", caps.length ? caps.map((c) => CAP_TEXT[c]).join(", ") : "None of the listed admin functions", caps.length ? "note" : "ok", SRC.rpc("eth_getCode"), t, {
    reason: `Heuristic PUSH4 scan of the runtime code${r.implCode ? " and the implementation" : ""}: ${sels.length ? sels.map((s) => s.sig).join(", ") : "no match"}. A match means the function is very likely present; it does not prove who may call it.`,
  });

  // Explorer
  if (r.explorer.ok) {
    push(2, "contract.verified", "Source verified on explorer", r.explorer.verified == null ? "Unknown" : r.explorer.verified ? "Yes" : "No", r.explorer.verified === false ? "note" : r.explorer.verified ? "ok" : "na", { label: r.explorer.label, url: explorerAddress(r.token) }, r.explorer.readAt);
    push(2, "contract.creator", "Creator", r.explorer.creator ?? "Not reported", r.explorer.creator ? "ok" : "na", { label: r.explorer.label, url: explorerAddress(r.token) }, r.explorer.readAt, { href: r.explorer.creator ? explorerAddress(r.explorer.creator) : undefined });
  } else {
    push(2, "contract.verified", "Source verified on explorer", "Not available", "na", { label: r.explorer.label, url: explorerAddress(r.token) }, r.explorer.readAt, { reason: r.explorer.reason });
  }

  // ---------------------------------------------------------------- market
  // Pools come from DexScreener and GeckoTerminal together (marketPools). Each line names the source(s) its pools came from.
  const mk = marketPools(r);
  const pairs = mk.pairs;
  const dsSrc = { label: "DexScreener API", url: r.market.apiUrl };
  const gtSrc = { label: "GeckoTerminal API", url: r.gecko.url };
  const fromDs = pairs.some((p) => p.source === "dexscreener") || (!pairs.length && r.market.ok);
  const fromGt = pairs.some((p) => p.source === "geckoterminal") || (!pairs.length && !r.market.ok && r.gecko.ok);
  const mSrc = fromDs && fromGt ? { label: "DexScreener API + GeckoTerminal API", url: r.market.apiUrl } : fromGt ? gtSrc : dsSrc;
  const mAt = fromDs && fromGt ? Math.max(r.market.readAt, r.gecko.readAt) : fromGt ? r.gecko.readAt : r.market.readAt;
  const pairSrc = (p: Pair) => ({ label: p.source === "geckoterminal" ? "GeckoTerminal API" : "DexScreener API", url: p.url });
  const pairAt = (p: Pair) => (p.source === "geckoterminal" ? r.gecko.readAt : r.market.readAt);
  const curves = pairs.filter((p) => p.venue === "curve");
  const onlyCurves = pairs.length > 0 && curves.length === pairs.length;
  if (!mk.usable) {
    push(1, "market.pools", "Pools", "Not available", "na", dsSrc, r.market.readAt, { reason: [r.market.error, r.gecko.error].filter(Boolean).join(" ") || "The market APIs did not answer." });
  } else {
    const notes = [
      r.market.ok ? `${r.market.quotePairs} more pool(s) use it as the quote side; their prices are of other tokens and are not used here.` : `DexScreener did not answer (${r.market.error ?? "no answer"}); GeckoTerminal's list is used alone.`,
      mk.geckoOnly ? `${mk.geckoOnly} of them listed by GeckoTerminal only (DexScreener does not list ${mk.geckoOnly === 1 ? "it" : "them"}).` : "",
    ];
    push(1, "market.pools", "Pools with this token as base", String(pairs.length), pairs.length || r.market.quotePairs ? "ok" : "flag", mSrc, mAt, { reason: notes.filter(Boolean).join(" ") });
    if (curves.length) {
      const c = curves[0];
      const reserve = curves.reduce((s, p) => s + (p.liquidityUsd ?? 0), 0);
      push(1, "market.launchpad", "Pons launchpad", mk.migrated ? "Migrated from the Pons launchpad curve to a DEX pool" : `Pons launchpad curve, not yet migrated to a DEX pool · reserve ${usd(reserve)}`, mk.migrated ? "ok" : "note", pairSrc(c), pairAt(c), {
        href: isAddr20(c.pairAddress) ? explorerAddress(c.pairAddress) : undefined,
        reason: mk.migrated
          ? `GeckoTerminal lists the curve ${c.pairAddress} and a Pons pool after migration.`
          : `Trades go through the launchpad's bonding curve ${c.pairAddress}, which holds the unsold supply. The token moves to a DEX pool when the curve reaches its target.`,
      });
    } else if (mk.migrated) {
      const m = pairs.find((p) => p.dexId === PONS_MIGRATED_DEX);
      push(1, "market.launchpad", "Pons launchpad", "Migrated from the Pons launchpad curve to a DEX pool", "ok", gtSrc, r.gecko.readAt, {
        reason: `GeckoTerminal lists a Pons pool after migration${m ? ` (${m.pairAddress})` : ""}; the curve itself is not in its first page of pools.`,
      });
    }
    if (pairs.length) {
      const top = [...pairs].sort((a, b) => (b.liquidityUsd ?? 0) - (a.liquidityUsd ?? 0))[0];
      const liq = pairs.reduce((s, p) => s + (p.liquidityUsd ?? 0), 0);
      const vol = pairs.reduce((s, p) => s + (p.volume24 ?? 0), 0);
      const buys = pairs.reduce((s, p) => s + (p.buys24 ?? 0), 0);
      const sells = pairs.reduce((s, p) => s + (p.sells24 ?? 0), 0);
      const oldest = pairs.map((p) => p.createdAt).filter((x): x is number => x != null).sort((a, b) => a - b)[0] ?? null;
      const liqWhy = fromDs && fromGt ? "Each pool's figure from the source that listed it (DexScreener liquidity, GeckoTerminal reserve): both sides of the pool in USD." : fromGt ? "GeckoTerminal's reserve figure: both sides of each pool in USD." : "DexScreener's figure: both sides of each pool in USD.";
      push(1, "market.priceUsd", "Price (largest pool)", top.priceUsd != null ? usd(top.priceUsd) : "Not reported", top.priceUsd != null ? "ok" : "na", pairSrc(top), pairAt(top), { href: top.url });
      push(1, "market.liquidityUsd", onlyCurves ? "Reserve in the launchpad curve" : "Liquidity, all base pools", usd(liq), "ok", mSrc, mAt, { reason: liqWhy });
      push(1, "market.volume24", "Volume, 24 h", usd(vol), "ok", mSrc, mAt);
      push(1, "market.txns24", "Trades, 24 h", `${buys.toLocaleString("en-US")} buys / ${sells.toLocaleString("en-US")} sells`, "ok", mSrc, mAt);
      push(1, "market.topPool", "Largest pool", `${venueName(top)} · ${r.lens?.symbol ?? "token"}/${top.quoteSymbol}`, "ok", pairSrc(top), pairAt(top), { href: top.url });
      if (top.fdv != null) push(1, "market.fdv", "Fully diluted value (reported)", usd(top.fdv), "ok", pairSrc(top), pairAt(top));
      if (oldest) {
        const hours = (mAt * 1000 - oldest) / 3_600_000;
        push(1, "market.age", "Oldest pool created", new Date(oldest).toISOString().slice(0, 16).replace("T", " ") + " UTC", "ok", mSrc, mAt, { reason: `${hours < 48 ? `${hours.toFixed(1)} hours` : `${(hours / 24).toFixed(1)} days`} before this check.` });
      }
    }
  }
  const gSrc = gtSrc;
  if (r.gecko.ok) push(1, "market.secondSource", "Second source: pools that include it", `${r.gecko.pools ?? 0}${r.gecko.topReserveUsd != null ? ` · largest reserve ${usd(r.gecko.topReserveUsd)}` : ""}`, "ok", gSrc, r.gecko.readAt);
  else push(1, "market.secondSource", "Second source", "Not available", "na", gSrc, r.gecko.readAt, { reason: r.gecko.error ?? "No answer." });
  if (r.ethUsd) {
    const age = r.rpcAt - r.ethUsd.updatedAt;
    push(1, "market.ethUsd", "ETH/USD reference (Chainlink)", `${usd(r.ethUsd.price)} · round ${age < 120 ? "fresh" : `${Math.round(age / 60)} min old`}`, age > THRESHOLDS.feedStaleSec ? "note" : "ok", { label: "Chainlink on Robinhood Chain", url: explorerAddress(r.ethUsd.feed) }, t);
  }

  // ---------------------------------------------------------------- holders (on-chain balances of known addresses)
  // Labels from report.ts: pool<i> = a v2/v3-style pool, curve<i> = the Pons launchpad curve, v4pm = the Uniswap v4 PoolManager.
  const isPoolLike = (label: string) => label.startsWith("pool") || label.startsWith("curve") || label === "v4pm";
  const pools = r.holdings.filter((h) => h.label.startsWith("pool"));
  const poolHeld = pools.reduce((s, h) => s + (h.ok ? h.balance : 0n), 0n);
  if (pools.length) {
    const s = share(poolHeld, supply);
    push(3, "holders.pools", "Held by v2/v3 pool contracts", `${units(poolHeld, dec, 2)}${s != null ? ` (${pct(s)} of supply)` : ""}`, "ok", SRC.lens(r.lensMode), t, { reason: `balanceOf for ${pools.length} pool address(es) from the market lists, read at block ${r.block}. Uniswap v4 pools are counted in the PoolManager line when the token has any.` });
  }
  for (const h of r.holdings.filter((x) => x.label.startsWith("curve") || x.label === "v4pm")) {
    const s = share(h.balance, supply);
    const curve = h.label.startsWith("curve");
    push(3, curve ? `holders.${h.label}` : "holders.v4PoolManager", curve ? "Held by the Pons launchpad curve" : "Held by the Uniswap v4 PoolManager (all v4 pools)", h.ok ? `${units(h.balance, dec, 2)}${s != null ? ` (${pct(s)})` : ""}` : "balanceOf failed", h.ok ? "ok" : "na", SRC.lens(r.lensMode), t, {
      href: explorerAddress(h.holder),
      reason: curve ? "The launchpad contract that sells the token on its bonding curve: unsold supply, not a wallet." : "One shared contract holds the tokens of every Uniswap v4 pool (Pons pools after migration too): pool liquidity, not a wallet.",
    });
  }
  for (const h of r.holdings.filter((x) => !isPoolLike(x.label))) {
    const s = share(h.balance, supply);
    push(3, `holders.${h.label}`, h.label === "self" ? "Held by the token contract itself" : h.label === "dead" ? "Sent to 0x…dEaD" : h.label === "creator" ? "Held by the creator" : h.label, h.ok ? `${units(h.balance, dec, 2)}${s != null ? ` (${pct(s)})` : ""}` : "balanceOf failed", h.ok ? "ok" : "na", SRC.lens(r.lensMode), t, { href: explorerAddress(h.holder) });
  }
  let ownerShare: number | null = null;
  if (f && owner && owner !== ZERO) {
    ownerShare = share(f.ownerBalance, supply);
    push(3, "holders.owner", "Held by owner()", `${units(f.ownerBalance, dec, 2)}${ownerShare != null ? ` (${pct(ownerShare)})` : ""}`, "ok", SRC.lens(r.lensMode), t, { href: explorerAddress(owner) });
  }
  let topShare: number | null = null;
  if (r.explorer.ok) {
    push(3, "holders.count", "Holder count", r.explorer.holdersCount != null ? r.explorer.holdersCount.toLocaleString("en-US") : "Not reported", r.explorer.holdersCount != null ? "ok" : "na", { label: r.explorer.label, url: explorerToken(r.token) }, r.explorer.readAt);
    // Excluded: every pool, launchpad curve and the v4 PoolManager named in the lens call, plus 20-byte pool addresses from the market lists.
    const poolSet = new Set([...r.holdings.filter((h) => isPoolLike(h.label)).map((h) => h.holder.toLowerCase()), ...pairs.map((p) => p.pairAddress).filter(isAddr20), V4_POOL_MANAGER]);
    const burn = (a: string) => a === DEAD || a === ZERO;
    const top = r.explorer.top.filter((h) => !poolSet.has(h.address) && !burn(h.address)).slice(0, 10);
    const rawTop = r.explorer.top.filter((h) => !burn(h.address)).slice(0, 10);
    const sum = top.reduce((s, h) => s + h.value, 0n);
    topShare = share(sum, supply);
    const rawShare = share(rawTop.reduce((s, h) => s + h.value, 0n), supply);
    const dropped = r.explorer.top.filter((h) => poolSet.has(h.address));
    const named = dropped.map((h) => {
      const hl = r.holdings.find((x) => x.holder.toLowerCase() === h.address);
      const what = hl?.label.startsWith("curve") || pairs.some((p) => p.venue === "curve" && p.pairAddress === h.address) ? "Pons launchpad curve" : hl?.label === "v4pm" || h.address === V4_POOL_MANAGER ? "Uniswap v4 PoolManager" : "pool";
      return `${what} ${h.address}`;
    });
    push(3, "holders.top10", "Top 10 holders (pools, launchpad curve and burn excluded)", topShare != null ? pct(topShare) : "Not computable", topShare != null ? "ok" : "na", { label: r.explorer.label, url: explorerToken(r.token) }, r.explorer.readAt, {
      reason: [
        "The explorer's current list, not pinned to the report block; contracts in it may be lockers, bridges or exchanges.",
        named.length ? `Excluded from the list: ${named.join(", ")}.` : "",
        named.length && rawShare != null ? `Without excluding them the top 10 hold ${pct(rawShare)}.` : "",
      ].filter(Boolean).join(" "),
    });
  } else {
    push(3, "holders.top10", "Top holders and holder count", "Not available", "na", { label: r.explorer.label, url: explorerToken(r.token) }, r.explorer.readAt, { reason: r.explorer.reason });
  }

  // ---------------------------------------------------------------- risk indicators
  // `reason` states when the indicator fires. A clear row shows it as "Fires when: …", so the condition is not read as a finding.
  // A row that could not be checked (fired === null) says why (`naWhy`) before its condition: "Not checked: … Fires when: …".
  const R = (id: string, label: string, fired: boolean | null, value: string, reason: string, source: Line["source"], at: number, weak = false, naWhy = "the data this indicator needs was not available", naDetail?: string) =>
    push(4, `risk.${id}`, label, fired === null ? "Not checked" : value, fired === null ? "na" : fired ? (weak ? "note" : "flag") : "clear", source, at, {
      reason: fired === null ? notCheckedReason(naWhy, reason, naDetail) : fired === false ? clearReason(reason) : reason,
    });
  const md = f ? true : null;
  R("R1", "An owner or admin address is set", md && Boolean((owner && owner !== ZERO) || adminFn), owner && owner !== ZERO ? `Owner ${owner}` : adminFn ? `Admin ${adminFn}` : "None found", "owner()/getOwner()/admin() answered with a non-zero address. That address may hold the powers listed below.", SRC.lens(r.lensMode), t, true, "the token reads did not answer");
  R("R2", "Code can be upgraded", Boolean(impl || beacon), impl ? "EIP-1967 implementation set" : beacon ? "EIP-1967 beacon set" : "No proxy slot", "A proxy slot is set, so the logic can change after this report without the address changing.", SRC.rpc("eth_getStorageAt"), t);
  R("R3", "Mint function present", caps.includes("mint"), caps.includes("mint") ? "Yes (bytecode)" : "Not found", "A mint function is present: someone could create new supply. The scan does not show who may call it.", SRC.rpc("eth_getCode"), t);
  R("R4", "Transfers can be paused or blocked", f ? caps.includes("pause") || caps.includes("blocklist") || boolOf(f.paused) !== null : null, [caps.includes("pause") || (f && boolOf(f.paused) !== null) ? "pause" : null, caps.includes("blocklist") ? "blocklist" : null].filter(Boolean).join(" + ") || "Not found", "Pause or blocklist functions (or a paused() read) are present: a privileged address could stop transfers for everyone or for chosen addresses.", SRC.rpc("eth_getCode"), t, true, "the token reads did not answer");
  R("R5", "Fees or limits can be changed", caps.includes("fees") || caps.includes("limits") || caps.includes("trading-switch"), caps.filter((c) => c === "fees" || c === "limits" || c === "trading-switch").map((c) => CAP_TEXT[c]).join(", ") || "Not found", "Functions that set taxes, max transaction/wallet sizes or a trading switch were found.", SRC.rpc("eth_getCode"), t);
  const r6When = `No pool at all, or less than ${usd(THRESHOLDS.thinLiquidityUsd)} across its pools: a small trade moves the price a lot.`;
  const r7When = `The oldest pool is younger than ${THRESHOLDS.newPoolHours} hours: there is little history to look at.`;
  if (mk.usable) {
    const liq = pairs.reduce((s, p) => s + (p.liquidityUsd ?? 0), 0);
    const quotePairs = r.market.ok ? r.market.quotePairs : 0;
    if (pairs.length === 0 && quotePairs > 0)
      R("R6", "Thin or no liquidity", true, `Only quote-side pools (${quotePairs})`, "It appears only as the quote side of other tokens' pools (as a stablecoin or ETH usually does), so its own liquidity is not measured here.", mSrc, mAt, true);
    else R("R6", "Thin or no liquidity", pairs.length === 0 || liq < THRESHOLDS.thinLiquidityUsd, pairs.length === 0 ? "No pool found" : `${usd(liq)}${onlyCurves ? " (Pons launchpad curve only)" : ""}`, r6When, mSrc, mAt);
    const oldest = pairs.map((p) => p.createdAt).filter((x): x is number => x != null).sort((a, b) => a - b)[0] ?? null;
    R("R7", "New market", oldest ? (mAt * 1000 - oldest) / 3_600_000 < THRESHOLDS.newPoolHours : null, oldest ? `${ageText((mAt * 1000 - oldest) / 3_600_000)}${onlyCurves ? " (launchpad curve)" : ""}` : "—", r7When, mSrc, mAt, true, pairs.length === 0 ? "neither market source lists a pool with this token as its base side, so there is no pool age to read" : "the market sources gave no creation time for its pools");
  } else {
    const why = "neither market source answered";
    const detail = [r.market.error, r.gecko.error].filter(Boolean).join(" ");
    R("R6", "Thin or no liquidity", null, "", r6When, dsSrc, r.market.readAt, false, why, detail);
    R("R7", "New market", null, "", r7When, dsSrc, r.market.readAt, true, why, detail);
  }
  R("R8", "Owner holds a large share", ownerShare === null ? (owner && owner !== ZERO ? null : false) : ownerShare > THRESHOLDS.ownerShare, ownerShare != null ? pct(ownerShare) : "No owner wallet", `The owner() address holds more than ${pct(THRESHOLDS.ownerShare)} of supply.`, SRC.lens(r.lensMode), t, false, "the owner's balance or the total supply could not be read");
  R("R9", "Supply concentrated in a few wallets", r.explorer.ok ? (topShare === null ? null : topShare > THRESHOLDS.topTenShare) : null, topShare != null ? pct(topShare) : "", `The top 10 holders (pools, launchpad curve and burn excluded) hold more than ${pct(THRESHOLDS.topTenShare)}.`, { label: r.explorer.label, url: explorerToken(r.token) }, r.explorer.readAt, false, r.explorer.ok ? "the share of the top holders could not be computed" : "the explorer did not answer", r.explorer.ok ? undefined : r.explorer.reason);
  R("R10", "Token reads missing or odd", f ? !f.symbol || f.decimals == null || supply == null || supply === 0n : null, f ? [!f.symbol && "no symbol", f.decimals == null && "no decimals", supply == null && "no totalSupply", supply === 0n && "zero supply"].filter(Boolean).join(", ") || "All present" : "", "Standard ERC-20 reads failed or the supply is zero: wallets and pools may not handle it.", SRC.lens(r.lensMode), t, false, "the token reads did not answer");
  R("R11", "Source code not verified", r.explorer.ok ? r.explorer.verified === false : null, r.explorer.verified === false ? "Not verified" : "Verified", "The explorer reports the source as not verified: nobody can read what the code does without decompiling it.", { label: r.explorer.label, url: explorerAddress(r.token) }, r.explorer.readAt, true, "the explorer did not answer", r.explorer.reason);
  if (r.stock.vetted && r.stock.codehashMatch && r.stock.beaconMatch)
    push(4, "risk.R12", "Issuer controls (stock token design)", "Issuer can block, burn and pause", "note", SRC.rpc("eth_getCode"), t, { reason: "Robinhood stock tokens are built so the issuer can block or burn any address and pause transfers. That is their design, not a sign of fraud." });
  return L;
}

export function countLines(lines: Line[]) {
  const c = { flag: 0, note: 0, clear: 0, na: 0, ok: 0 };
  for (const l of lines) c[l.status]++;
  return c;
}

/** Digest over the facts that matter (no summary text, no read log), and the Merkle root over the lines. */
export function sealReport(base: { token: string; chainId: number; block: number }, lines: Line[]) {
  const leaves = lines.map((l) => leafOf(l.section, l.id, l.value, l.source.url, l.checkedAt));
  const sourcesRoot = merkleRoot(leaves) as `0x${string}`;
  const canonical = JSON.stringify({
    schema: REPORT_SCHEMA,
    token: base.token.toLowerCase(),
    chainId: base.chainId,
    block: base.block,
    lines: lines.map((l) => [l.section, l.id, l.value, l.status, l.source.url, l.checkedAt]),
  });
  const digest = textHash(canonical) as `0x${string}`;
  return { digest, sourcesRoot, leaves: leaves as Hex[] };
}

/** Rule-based summary: what fired, what was checked, what was not. Never a verdict. */
export function ruleSummary(name: string | null, symbol: string | null, lines: Line[]): Summary {
  const risk = lines.filter((l) => l.section === 4);
  const flags = risk.filter((l) => l.status === "flag");
  const notes = risk.filter((l) => l.status === "note");
  const na = lines.filter((l) => l.status === "na");
  const who = symbol ? `${name ?? symbol} (${symbol})` : "This address";
  if (lines.some((l) => l.id === "risk.R0")) return { text: `${who} holds no contract code on ${CHAIN.name}, so it is not a token contract. Nothing else was checked.`, by: "rules" };
  const parts = [
    `${who}: ${risk.length} risk indicators checked, ${flags.length} fired${flags.length ? ` (${flags.map((l) => l.label.toLowerCase()).join("; ")})` : ""}.`,
    notes.length ? `${notes.length} worth knowing: ${notes.map((l) => l.label.toLowerCase()).join("; ")}.` : "",
    na.length ? `${na.length} line(s) could not be checked and are marked not available.` : "Every listed source answered.",
    "An indicator that did not fire is not a promise about the token.",
  ];
  return { text: parts.filter(Boolean).join(" "), by: "rules" };
}

export function assemble(r: Raw, lines: Line[], summary: Summary): TokenReport {
  const seal = sealReport({ token: r.token, chainId: r.chainId, block: r.block }, lines);
  return {
    schema: REPORT_SCHEMA,
    token: r.token.toLowerCase(),
    chainId: r.chainId,
    block: r.block,
    blockTime: r.blockTime,
    checkedAt: r.rpcAt,
    name: r.lens?.name ?? null,
    symbol: r.lens?.symbol ?? null,
    decimals: r.lens?.decimals ?? null,
    isContract: !lines.some((l) => l.id === "risk.R0"),
    lines,
    readLog: r.readLog,
    summary,
    counts: countLines(lines),
    digest: seal.digest,
    sourcesRoot: seal.sourcesRoot,
    lensMode: r.lensMode,
  };
}
